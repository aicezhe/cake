// Contrast (measured on rendered pixels) and dropped frames under 4x CPU throttle.
// Run like e2e.mjs. Playwright is not a project dependency.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const URL_ = process.env.APP_URL ?? 'http://localhost:5173/'
const here = path.dirname(fileURLToPath(import.meta.url))
const wavDir = fs.mkdtempSync(path.join(os.tmpdir(), 'candle-wav-'))
execFileSync('node', [path.join(here, 'make-wavs.mjs'), wavDir], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const flags = ['--use-fake-device-for-media-stream', '--disable-features=AudioServiceOutOfProcess', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream']

// ---- contrast: WCAG relative luminance on the rendered background behind each text box
async function contrast(w, h) {
  const b = await chromium.launch()
  const page = await (await b.newContext({ viewport: { width: w, height: h } })).newPage()
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await page.evaluate(() => (document.querySelector('.frame').dataset.finale = 'true'))
  await sleep(900)
  const res = {}
  for (const [name, sel, fg] of [['caption', '.cap', [95, 90, 110]], ['headline line 2 (intro)', '.hl--intro .ln--2', [138, 91, 67]], ['headline line 2 (finale)', '.hl--finale .ln--2', [138, 91, 67]], ['headline line 1 (finale)', '.hl--finale .ln--1', [46, 42, 56]]]) {
    const box = await page.evaluate((s) => {
      const r = document.querySelector(s).getBoundingClientRect()
      return { x: r.left, y: r.top, width: r.width, height: r.height }
    }, sel)
    // hide all text, screenshot only the background behind the box
    const tag = await page.addStyleTag({ content: 'h1,.cap{visibility:hidden!important}' })
    const png = await page.screenshot({ clip: box })
    const worst = await page.evaluate(async ([b64, fg]) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + b64
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const g = c.getContext('2d')
      g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height).data
      const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      const L = (r, g2, b2) => 0.2126 * lin(r) + 0.7152 * lin(g2) + 0.0722 * lin(b2)
      const Lf = L(...fg)
      let min = 99
      for (let i = 0; i < d.length; i += 4) {
        const Lb = L(d[i], d[i + 1], d[i + 2])
        const cr = (Math.max(Lb, Lf) + 0.05) / (Math.min(Lb, Lf) + 0.05)
        if (cr < min) min = cr
      }
      return min
    }, [png.toString('base64'), fg])
    res[name] = worst.toFixed(2)
    await tag.evaluate((n) => n.remove())
  }
  await b.close()
  return res
}
for (const [w, h] of [[390, 844], [390, 667], [1440, 900], [1920, 1080]]) console.log(`contrast ${w}x${h} (worst pixel):`, JSON.stringify(await contrast(w, h)))

// ---- dropped frames: 4x CPU throttle, listening (flame + glow + sparkles + pulse + grain)
async function frames(w, h, { noGrain = false, label }) {
  const b = await chromium.launch({ args: [...flags, `--use-file-for-fake-audio-capture=${wavDir}/tone.wav`] })
  const ctx = await b.newContext({ viewport: { width: w, height: h }, permissions: ['microphone'] })
  const page = await ctx.newPage()
  await page.goto(URL_, { waitUntil: 'networkidle' })
  if (noGrain) await page.evaluate(() => document.querySelector('.grain').remove())
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.click('.tap')
  await sleep(1500)
  const r = await page.evaluate(
    () =>
      new Promise((res) => {
        const d = []
        let last = 0
        const t0 = performance.now()
        function f(now) {
          if (last) d.push(now - last)
          last = now
          if (now - t0 < 6000) requestAnimationFrame(f)
          else res(d)
        }
        requestAnimationFrame(f)
      }),
  )
  const slow = r.filter((x) => x > 25).length
  console.log(`${label} ${w}x${h}: ${r.length} frames, ${slow} over 25 ms (${((100 * slow) / r.length).toFixed(1)}%), max ${Math.max(...r).toFixed(1)} ms`)
  await b.close()
}
for (const [w, h] of [[390, 844], [1440, 900]]) {
  await frames(w, h, { label: 'with grain   ' })
  await frames(w, h, { label: 'without grain', noGrain: true })
}
