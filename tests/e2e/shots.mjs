// Screenshots of intro, listening, out and finale at five sizes -> docs/shots/.
// Run like e2e.mjs (PLAYWRIGHT_MODULE, APP_URL). Uses fake-microphone WAV files.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const URL_ = process.env.APP_URL ?? 'http://localhost:5173/'
const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, '../../docs/shots')
fs.mkdirSync(out, { recursive: true })
const wavDir = fs.mkdtempSync(path.join(os.tmpdir(), 'candle-wav-'))
execFileSync('node', [path.join(here, 'make-wavs.mjs'), wavDir], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const SIZES = [[390, 844], [390, 667], [1440, 900], [1920, 1080], [1280, 720]]
const flags = ['--use-fake-device-for-media-stream', '--disable-features=AudioServiceOutOfProcess', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream']
const waitState = async (page, want, ms) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if ((await page.evaluate(() => document.querySelector('.frame').dataset.state)) === want) return true
    await sleep(25)
  }
  return false
}

for (const [w, h] of SIZES) {
  const tag = `${w}x${h}`
  // intro + listening (tone never extinguishes)
  {
    const b = await chromium.launch({ args: [...flags, `--use-file-for-fake-audio-capture=${wavDir}/tone.wav`] })
    const ctx = await b.newContext({ viewport: { width: w, height: h }, permissions: ['microphone'] })
    const page = await ctx.newPage()
    await page.goto(URL_, { waitUntil: 'networkidle' })
    await sleep(800)
    await page.screenshot({ path: `${out}/${tag}-intro.png` })
    await page.click('.tap')
    await waitState(page, 'listening', 3000)
    await sleep(1500)
    await page.screenshot({ path: `${out}/${tag}-listening.png` })
    await b.close()
  }
  // out (t ~ 1 s) and finale (t ~ 3 s)
  {
    const b = await chromium.launch({ args: [...flags, `--use-file-for-fake-audio-capture=${wavDir}/blow.wav`] })
    const ctx = await b.newContext({ viewport: { width: w, height: h }, permissions: ['microphone'] })
    const page = await ctx.newPage()
    await page.goto(URL_, { waitUntil: 'networkidle' })
    await page.click('.tap')
    await waitState(page, 'out', 6000)
    await sleep(1000)
    await page.screenshot({ path: `${out}/${tag}-out.png` })
    await sleep(2200)
    await page.screenshot({ path: `${out}/${tag}-finale.png` })
    await b.close()
  }
  console.log('done', tag)
}
