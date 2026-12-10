import './style.css'
import * as store from './state.js'
import { mountScreen } from './ui/screen.js'
import { createCandle } from './ui/candle.js'
import { CFG } from './audio/config.js'
import { startMic } from './audio/mic.js'
import { startLoop } from './audio/loop.js'
import { createBlowDetector } from './audio/blowDetector.js'

const params = new URLSearchParams(location.search)
const debugOn = params.get('debug') === '1'

// HEURISTIC, not a guarantee: in-app browsers (webviews) often hide the microphone.
// We only look for well-known markers in the user agent; unknown apps will not match.
const IN_APP_UA = /Telegram|Instagram|FBAN|FBAV|Line\/|MicroMessenger/i
const inApp = IN_APP_UA.test(navigator.userAgent)

// ---- session: everything that must be released when the microphone is not needed ----
let session = null // { mic, loop, wake }
let starting = false // true while getUserMedia is pending (permission prompt); taps are ignored
let fallbackFrom = null // 'denied' | 'unsupported' after a button-only extinguish; "relight" returns there
let debug = null // debug panel API, loaded lazily with ?debug=1

// ---- finale timeline, t = 0 at the extinguish call (see setState('out')) ----
const FINALE_MS = 1800 // headline crossfades to the finale text (from the design brief)
const DUST_MS = 2200 // golden dust starts 400 ms after the finale text begins (from the design brief)
let finaleTimer = 0
let dustTimer = 0
function cancelFinale() {
  clearTimeout(finaleTimer)
  clearTimeout(dustTimer)
  finaleTimer = dustTimer = 0
}
function startFinale() {
  cancelFinale()
  finaleTimer = setTimeout(() => screen.setFinale(true), FINALE_MS)
  dustTimer = setTimeout(() => candle.setDust(true), DUST_MS)
}

async function requestWakeLock() {
  // Optional. Throws NotAllowedError when the page is hidden or power is low.
  if (!('wakeLock' in navigator)) return null
  try {
    return await navigator.wakeLock.request('screen')
  } catch {
    return null
  }
}

// Idempotent. Order matters: stop the frame loop first (no more reads from the analyser),
// then release the microphone (tracks + AudioContext), then the wake lock.
async function teardown() {
  const s = session
  session = null
  if (!s) return
  s.loop.stop()
  await s.mic.stop()
  s.wake?.release().catch(() => {})
}

// Detector says "blown": candle out, microphone released immediately.
function blown() {
  if (!session) return
  candle.extinguish()
  teardown()
  navigator.vibrate?.(30)
  setState('out')
}

function setState(next) {
  if (store.setState(next)) {
    if (next === 'out') {
      screen.announce('Candle blown out')
      startFinale()
    }
    screen.focusTap()
  }
}

// Every way back to a lit candle goes through here, so the pending finale timers die with it.
function relight() {
  cancelFinale()
  screen.setFinale(false)
  candle.setDust(false)
  candle.relight()
  screen.announce('Candle lit')
}

// Must run synchronously from a click so that startMic() keeps the user gesture.
async function beginListening() {
  if (starting || session) return
  starting = true
  try {
    const mic = await startMic()
    // The page may have been hidden while the permission prompt was open: do not keep the mic.
    if (document.hidden) {
      await mic.stop()
      relight()
      setState('intro')
      return
    }
    const detector = createBlowDetector(CFG)
    debug?.showSettings(mic.trackSettings)
    const loop = startLoop({
      analyser: mic.analyser,
      sampleRate: mic.sampleRate,
      cfg: CFG,
      detector,
      onFrame(frame, result) {
        candle.setBlow(result.strength)
        debug?.onFrame(frame, result)
        if (result.state === 'blown') blown()
      },
      // The loop already stopped itself; release the rest and wait for a new tap.
      onHidden: hide,
    })
    session = { mic, loop, wake: null }
    fallbackFrom = null
    setState('listening')
    requestWakeLock().then((w) => {
      if (!w) return
      if (session) session.wake = w
      else w.release().catch(() => {}) // session ended while the request was pending
    })
  } catch (e) {
    relight()
    // 'error' (e.g. microphone busy) is shown as unsupported: simplest honest copy we have.
    setState(e.kind === 'denied' ? 'denied' : 'unsupported')
  } finally {
    starting = false
  }
}

// Page hidden: release everything, back to 'intro' with the candle lit. No auto-restart.
// Only while the microphone is open ('listening'); in 'out' (finale) nothing happens on hide.
function hide() {
  if (!session && store.getState() !== 'listening') return
  cancelFinale()
  teardown()
  candle.setBlow(0)
  setState('intro')
}

const screen = mountScreen(document.querySelector('#app'), {
  inApp,
  onTap(state) {
    if (starting) return
    if (state === 'intro') {
      beginListening()
    } else if (state === 'out') {
      relight()
      if (fallbackFrom) setState(fallbackFrom) // no microphone in fallback mode
      else beginListening()
    } else if (state === 'denied' || state === 'unsupported') {
      fallbackFrom = state
      candle.extinguish()
      setState('out')
    }
    // 'listening': ignored (aria-disabled)
  },
})
// ?flame=photo keeps the old photographed flame; default is the live canvas flame
const candle = createCandle(screen.frame, {
  flame: params.get('flame') === 'photo' ? 'photo' : 'live',
  stage: screen.stage,
})
screen.onScale(candle.setRenderScale) // canvas sharpness follows the on-screen scale

// bfcache: a restored page keeps its old JS state; start over instead. State lives in memory only.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    cancelFinale()
    teardown()
    location.reload()
  }
})

// visibilitychange also covers the case "listening" before the loop got its own handler.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hide()
})

if (import.meta.env.DEV) {
  console.log('[state] initial:', store.getState())
  store.subscribe((next, prev) => console.log(`[state] ${prev} -> ${next}`))
  // Handles for manual checks in the console.
  window.__state = store
  window.__candle = candle
}

if (debugOn) {
  import('./audio/debug.js').then((m) => {
    debug = m.mountDebug({ standalone: false })
    // Collapsible, collapsed by default so it never covers the control.
    const panel = document.querySelector('.dbg')
    panel.hidden = true
    const toggle = document.createElement('button')
    toggle.className = 'dbg-toggle'
    toggle.textContent = 'debug'
    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden
    })
    document.body.append(toggle)
  })
}
