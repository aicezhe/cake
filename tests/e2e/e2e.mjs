// End-to-end checks with a fake microphone.
// Not part of `npm test`: Playwright is NOT a project dependency (see CLAUDE.md rule 2).
// Run:  PLAYWRIGHT_MODULE=/path/to/node_modules/playwright  APP_URL=http://localhost:5173/  node tests/e2e/e2e.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const URL_ = process.env.APP_URL ?? 'http://localhost:5173/'
const here = path.dirname(fileURLToPath(import.meta.url))
const wavDir = fs.mkdtempSync(path.join(os.tmpdir(), 'candle-wav-'))
execFileSync('node', [path.join(here, 'make-wavs.mjs'), wavDir], { stdio: 'inherit' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}

// Remember every stream and AudioContext the page creates, so tests can verify release.
const SPY = () => {
  window.__streams = []
  window.__ctxs = []
  const gum = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices)
  if (gum) {
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await gum(c)
      window.__streams.push(s)
      return s
    }
  }
  const AC = window.AudioContext
  window.AudioContext = class extends AC {
    constructor(...a) {
      super(...a)
      window.__ctxs.push(this)
    }
  }
}
const released = (page) =>
  page.evaluate(() => ({
    tracks: window.__streams.flatMap((s) => s.getTracks().map((t) => t.readyState)),
    ctxs: window.__ctxs.map((c) => c.state),
  }))
const state = (page) => page.evaluate(() => document.querySelector('.frame').dataset.state)
async function waitState(page, want, ms) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if ((await state(page)) === want) return Date.now() - t0
    await sleep(25)
  }
  return -1
}

// --disable-features=AudioServiceOutOfProcess: without it the fake microphone never resolves in
// this Chromium build (empirical, see docs/SOURCES.md).
const common = ['--use-fake-device-for-media-stream', '--disable-features=AudioServiceOutOfProcess', '--autoplay-policy=no-user-gesture-required']

async function open(browser, perms) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: perms })
  const page = await ctx.newPage()
  const errors = []
  const urls = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (r) => urls.push(r.url()))
  await page.addInitScript(SPY)
  await page.goto(URL_, { waitUntil: 'networkidle' })
  return { ctx, page, errors, urls }
}

// ---- 1. blow-like noise: full cycle intro -> listening -> out -> listening -> out
{
  const b = await chromium.launch({ args: [...common, '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wavDir}/blow.wav`] })
  const { ctx, page, errors, urls } = await open(b, ['microphone'])
  check('intro at load', (await state(page)) === 'intro')
  check('mic not open in intro', (await released(page)).tracks.length === 0)
  await page.click('.tap')
  check('tap -> listening', (await waitState(page, 'listening', 3000)) >= 0)
  const msOut = await waitState(page, 'out', 6000)
  check('blow noise extinguishes', msOut >= 0, `${msOut} ms after listening`)
  const r1 = await released(page)
  check('mic released in out (tracks ended, ctx closed)', r1.tracks.length > 0 && r1.tracks.every((t) => t === 'ended') && r1.ctxs.every((c) => c === 'closed'), JSON.stringify(r1))
  check('aria-live says "Свеча погасла"', (await page.textContent('.sr-only')) === 'Свеча погасла')
  check('aria-label in out', (await page.getAttribute('.tap', 'aria-label')) === 'Зажечь свечу снова')
  check('focus on the tap button', await page.evaluate(() => document.activeElement?.classList.contains('tap')))
  await page.click('.tap')
  check('out -> listening again', (await waitState(page, 'listening', 3000)) >= 0)
  check('second cycle extinguishes', (await waitState(page, 'out', 6000)) >= 0)
  const r2 = await released(page)
  check('second mic released', r2.tracks.length > r1.tracks.length && r2.tracks.every((t) => t === 'ended') && r2.ctxs.every((c) => c === 'closed'), JSON.stringify(r2))
  check('no console errors (cycle)', errors.length === 0, errors.join(' | '))
  const bad = urls.filter((u) => !/^(http:\/\/localhost:5173\/|https:\/\/fonts\.(googleapis|gstatic)\.com\/|data:)/.test(u))
  check('no unexpected network requests', bad.length === 0, bad.join(' '))
  await ctx.close()
  await b.close()
}

// ---- 2. speech-like tone: must never extinguish
{
  const b = await chromium.launch({ args: [...common, '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wavDir}/tone.wav`] })
  const { ctx, page } = await open(b, ['microphone'])
  await page.click('.tap')
  await waitState(page, 'listening', 3000)
  await sleep(7000) // the file loops (4 s), so this covers the tone about twice
  check('harmonic tone never extinguishes', (await state(page)) === 'listening')
  // 3. visibility change while listening -> intro, mic released
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  check('hidden -> intro', (await waitState(page, 'intro', 1000)) >= 0)
  const r = await released(page)
  check('hidden releases the mic', r.tracks.every((t) => t === 'ended') && r.ctxs.every((c) => c === 'closed'), JSON.stringify(r))
  await sleep(500)
  check('no auto-restart after hidden', (await state(page)) === 'intro' && (await released(page)).tracks.length === r.tracks.length)
  await ctx.close()
  await b.close()
}

// ---- 4. permission denied. SIMULATED: headless Chromium answers NotSupportedError (not
// NotAllowedError) when the permission is missing, so getUserMedia is stubbed to reject the way
// a real "Block" click does. The real prompt must be checked on a phone.
{
  const b = await chromium.launch({ args: common })
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
  })
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await page.click('.tap')
  check('denied state', (await waitState(page, 'denied', 4000)) >= 0, await state(page))
  check('denied copy', (await page.textContent('.status')).startsWith('Нет доступа к микрофону'))
  check('denied aria-label', (await page.getAttribute('.tap', 'aria-label')) === 'Задуть свечу')
  await page.click('.tap')
  check('denied tap extinguishes -> out', (await waitState(page, 'out', 1000)) >= 0)
  await page.click('.tap')
  check('out tap returns to denied (no mic)', (await waitState(page, 'denied', 1000)) >= 0)
  check('no console errors (denied)', errors.length === 0, errors.join(' | '))
  await ctx.close()
  await b.close()
}

// ---- 5. unsupported: no mediaDevices
{
  const b = await chromium.launch({ args: common })
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }))
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await page.click('.tap')
  check('unsupported state', (await waitState(page, 'unsupported', 2000)) >= 0)
  check('unsupported copy', (await page.textContent('.status')) === 'Микрофон недоступен в этом браузере.')
  await ctx.close()
  await b.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
