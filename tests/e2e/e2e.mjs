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
const finale = (page) => page.evaluate(() => document.querySelector('.frame').dataset.finale === 'true')
const dust = (page) => page.evaluate(() => document.querySelector('.stage').dataset.dust === 'on')
const op = (page, sel) => page.evaluate((q) => Number(getComputedStyle(document.querySelector(q)).opacity), sel)
const FINALE_TEXT = 'all your wishes will come true, don’t stop dreaming and fighting'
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
  await page.addInitScript(() => {
    window.__cls = 0
    new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (window.__cls += e.value))).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto(URL_, { waitUntil: 'networkidle' })
  return { ctx, page, errors, urls }
}


const MIC_DENIED = () => {
  navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
}
const capText = (page) => page.textContent('.cap')
const bad = (urls) => urls.filter((u) => !/^(http:\/\/localhost:5173\/|https:\/\/fonts\.(googleapis|gstatic)\.com\/|data:)/.test(u))

// ---- 1. full cycle with blow noise + finale timeline
{
  const b = await chromium.launch({ args: [...common, '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wavDir}/blow.wav`] })
  const { ctx, page, errors, urls } = await open(b, ['microphone'])
  check('intro at load', (await state(page)) === 'intro')
  check('intro caption', (await capText(page)) === 'tap anywhere to turn on the microphone')
  check('intro heading accessible name', (await page.getByRole('heading', { name: 'my fav boy, wish i were here', exact: true }).count()) === 1)
  check('one h1', (await page.locator('h1').count()) === 1)
  check('mic not open in intro', (await released(page)).tracks.length === 0)
  await page.click('.tap')
  check('tap -> listening', (await waitState(page, 'listening', 3000)) >= 0)
  check('listening caption', (await capText(page)) === 'listening… blow on the candle')
  check('listening aria-label', (await page.getAttribute('.tap', 'aria-label')) === 'Listening')
  await sleep(300)
  check('listening button is filled', (await page.evaluate(() => getComputedStyle(document.querySelector('.btn')).backgroundColor)) === 'rgb(138, 91, 67)')
  const msOut = await waitState(page, 'out', 6000)
  check('blow noise extinguishes', msOut >= 0, `${msOut} ms after listening`)
  const t0 = Date.now() // t = 0: the 'out' state
  check('out caption', (await capText(page)) === 'tap anywhere to relight the candle')
  check('out aria-label', (await page.getAttribute('.tap', 'aria-label')) === 'Relight the candle')
  await sleep(100)
  check('out aria-live "Candle blown out"', (await page.textContent('.sr-only')) === 'Candle blown out')
  const r1 = await released(page)
  check('mic released in out', r1.tracks.length > 0 && r1.tracks.every((t) => t === 'ended') && r1.ctxs.every((c) => c === 'closed'), JSON.stringify(r1))
  await sleep(1000 - (Date.now() - t0))
  check('h1 unchanged at 1000 ms', !(await finale(page)) && (await op(page, '.hl--intro')) > 0.99)
  check('no dust yet at 1000 ms', !(await dust(page)))
  await sleep(1900 - (Date.now() - t0))
  check('finale starts by 1900 ms', await finale(page))
  check('finale: aria-live carries the finale text', (await page.textContent('.sr-only')) === FINALE_TEXT, await page.textContent('.sr-only'))
  check('finale heading accessible name', (await page.getByRole('heading', { name: FINALE_TEXT, exact: true }).count()) === 1)
  check('no dust at 1900 ms', !(await dust(page)))
  await sleep(2400 - (Date.now() - t0))
  check('dust on at 2400 ms', await dust(page))
  check('finale fully visible, intro hidden', (await op(page, '.hl--finale')) > 0.99 && (await op(page, '.hl--intro')) < 0.01)
  check('finale caption is the old out caption', (await capText(page)) === 'tap anywhere to relight the candle')
  await page.click('.tap')
  check('tap in finale -> listening', (await waitState(page, 'listening', 3000)) >= 0)
  check('finale flag off at once', !(await finale(page)) && !(await dust(page)))
  await sleep(600)
  check('intro headline is back', (await op(page, '.hl--intro')) > 0.99 && (await op(page, '.hl--finale')) < 0.01)
  check('second cycle extinguishes', (await waitState(page, 'out', 6000)) >= 0)
  const r2 = await released(page)
  check('second mic released', r2.tracks.length > r1.tracks.length && r2.tracks.every((t) => t === 'ended') && r2.ctxs.every((c) => c === 'closed'), JSON.stringify(r2))
  check('focus on the tap button', await page.evaluate(() => document.activeElement?.classList.contains('tap')))
  check('CLS 0 through the whole cycle', (await page.evaluate(() => window.__cls)) === 0, String(await page.evaluate(() => window.__cls)))
  check('no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  check('no console errors (cycle)', errors.length === 0, errors.join(' | '))
  check('no unexpected network requests', bad(urls).length === 0, bad(urls).join(' '))

  // ---- reload after the finale starts from the intro
  await sleep(2600)
  check('finale reached again', await finale(page))
  await page.reload({ waitUntil: 'networkidle' })
  check('reload -> intro, lit candle, no finale', (await state(page)) === 'intro' && !(await finale(page)) && (await page.evaluate(() => document.querySelector('.stage').dataset.lit)) === 'true')
  check('reload: mic closed', (await released(page)).tracks.length === 0)
  const store = await page.evaluate(() => ({ ls: localStorage.length, ss: sessionStorage.length, ck: document.cookie, hash: location.hash, hs: history.state }))
  check('no persisted state (localStorage, sessionStorage, cookies, hash, history.state)', store.ls === 0 && store.ss === 0 && store.ck === '' && store.hash === '' && store.hs === null, JSON.stringify(store))

  // ---- bfcache restore (simulated pageshow with persisted=true) resets everything
  await page.click('.tap')
  await waitState(page, 'listening', 3000)
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await page.waitForLoadState('networkidle')
  await sleep(300)
  check('pageshow persisted -> reload to intro, mic closed', (await state(page)) === 'intro' && (await released(page)).tracks.length === 0)
  await ctx.close()
  await b.close()
}

// ---- 2. tone never extinguishes; hide while listening -> intro
{
  const b = await chromium.launch({ args: [...common, '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wavDir}/tone.wav`] })
  const { ctx, page } = await open(b, ['microphone'])
  await page.click('.tap')
  await waitState(page, 'listening', 3000)
  await sleep(7000)
  check('harmonic tone never extinguishes', (await state(page)) === 'listening')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  check('hidden while listening -> intro', (await waitState(page, 'intro', 1000)) >= 0)
  const r = await released(page)
  check('hidden releases the mic', r.tracks.every((t) => t === 'ended') && r.ctxs.every((c) => c === 'closed'), JSON.stringify(r))
  await sleep(500)
  check('no auto-restart after hidden', (await state(page)) === 'intro' && (await released(page)).tracks.length === r.tracks.length)
  await ctx.close()
  await b.close()
}

// ---- 3. permission denied (SIMULATED, see SOURCES): captions, fallback, finale via tap, timer cancel, hide in out
{
  const b = await chromium.launch({ args: common })
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.addInitScript(MIC_DENIED)
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await page.click('.tap')
  check('denied state', (await waitState(page, 'denied', 4000)) >= 0, await state(page))
  check('denied caption', (await capText(page)) === 'microphone is blocked: allow it in the browser settings, or tap to blow the candle out')
  check('denied aria-label', (await page.getAttribute('.tap', 'aria-label')) === 'Blow the candle out')
  check('denied caption announced once', (await page.textContent('.sr-only')).startsWith('microphone is blocked'))
  await page.click('.tap')
  check('denied tap -> out', (await waitState(page, 'out', 1000)) >= 0)
  const t0 = Date.now()
  await sleep(1000)
  check('fallback: h1 unchanged at 1000 ms', !(await finale(page)))
  // simulate hide in 'out': nothing may happen, finale still arrives
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await sleep(1900 - (Date.now() - t0))
  check('hide in out keeps state and finale still comes', (await state(page)) === 'out' && (await finale(page)))
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.click('.tap')
  check('out tap returns to denied (no mic)', (await waitState(page, 'denied', 1000)) >= 0)
  check('finale off after relight', !(await finale(page)) && !(await dust(page)))
  // tap during the first 1800 ms cancels the finale timers
  await page.click('.tap')
  await waitState(page, 'out', 1000)
  await sleep(600)
  await page.click('.tap') // relight at ~600 ms
  check('quick relight -> denied again', (await waitState(page, 'denied', 1000)) >= 0)
  await sleep(2600) // longer than both pending timers (1800 / 2200 ms from the extinguish)
  check('pending finale timer was cancelled (no finale, no dust)', !(await finale(page)) && !(await dust(page)))
  check('no console errors (denied)', errors.length === 0, errors.join(' | '))
  await ctx.close()
  await b.close()
}

// ---- 4. unsupported (+ in-app hint)
{
  const b = await chromium.launch({ args: common })
  for (const [ua, want] of [
    ['Mozilla/5.0 Safari', 'microphone isn’t available here: tap to blow the candle out'],
    ['Mozilla/5.0 (iPhone) Instagram 300.0', 'microphone isn’t available here: tap to blow the candle out · open this link in Safari or Chrome'],
  ]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: ua })
    const page = await ctx.newPage()
    await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }))
    await page.goto(URL_, { waitUntil: 'networkidle' })
    await page.click('.tap')
    check(`unsupported caption (${ua.slice(-11)})`, (await waitState(page, 'unsupported', 2000)) >= 0 && (await capText(page)) === want, await capText(page))
    await ctx.close()
  }
  await b.close()
}

// ---- 5. reduced motion: no sparkles, no pulse rings, only an opacity cross-fade
{
  const b = await chromium.launch({ args: common })
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.addInitScript(MIC_DENIED)
  await page.goto(URL_, { waitUntil: 'networkidle' })
  const disp = (q) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).display, q)
  check('reduced motion: no sparkles', (await disp('.spark')) === 'none')
  check('reduced motion: no pulse rings', (await disp('.pulse')) === 'none')
  await page.click('.tap') // denied
  await waitState(page, 'denied', 3000)
  await page.click('.tap') // out
  await sleep(1900)
  check('reduced motion: finale still appears', await finale(page))
  const tr = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('.hl--finale'))
    return { transform: cs.transform, dur: cs.transitionDuration, prop: cs.transitionProperty }
  })
  check('reduced motion: 250 ms opacity only, no movement', tr.transform === 'none' && tr.dur === '0.25s' && tr.prop === 'opacity', JSON.stringify(tr))
  check('reduced motion: no dust', (await disp('.spark')) === 'none')
  await ctx.close()
  await b.close()
}

// ---- 6. layout: no overlaps at the five sizes, in every state's text (finale is the tallest)
{
  const b = await chromium.launch({ args: common })
  for (const [w, h] of [[390, 844], [390, 667], [1440, 900], [1920, 1080], [1280, 720]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } })
    const page = await ctx.newPage()
    await page.goto(URL_, { waitUntil: 'networkidle' })
    const geo = await page.evaluate(() => {
      document.querySelector('.frame').dataset.finale = 'true' // show the taller layer
      const r = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right } }
      const lines = [...document.querySelectorAll('.hl--finale .ln')].map((e) => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom } })
      const caps = {}
      const cap = document.querySelector('.cap')
      const texts = ['tap anywhere to turn on the microphone', 'listening… blow on the candle', 'tap anywhere to relight the candle', 'microphone is blocked: allow it in the browser settings, or tap to blow the candle out', 'microphone isn’t available here: tap to blow the candle out · open this link in Safari or Chrome']
      for (const t of texts) { cap.textContent = t; const b = cap.getBoundingClientRect(); caps[t.slice(0, 14)] = { t: b.top, b: b.bottom } }
      return { lines, btn: r('.btn'), caps, vh: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth }
    })
    const lastLine = geo.lines[geo.lines.length - 1].b
    const okBtn = lastLine <= geo.btn.t
    const okCap = Object.values(geo.caps).every((c) => c.t >= geo.btn.b && c.b <= geo.vh)
    check(`layout ${w}x${h}: headline above button (gap ${(geo.btn.t - lastLine).toFixed(1)} px)`, okBtn)
    check(`layout ${w}x${h}: captions below button and inside the window`, okCap, JSON.stringify(Object.values(geo.caps).map((c) => [Math.round(c.t), Math.round(c.b)])))
    check(`layout ${w}x${h}: no horizontal scroll`, geo.sw <= geo.iw)
    await ctx.close()
  }
  await b.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
