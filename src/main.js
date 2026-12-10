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
    if (next === 'out') screen.announce('Свеча погасла')
    screen.focusTap()
  }
}

function relight() {
  candle.relight()
  screen.announce('Свеча зажжена')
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
function hide() {
  if (!session && store.getState() !== 'listening') return
  teardown()
  candle.setBlow(0)
  setState('intro')
}

const screen = mountScreen(document.querySelector('#app'), {
  hint: inApp ? 'Открой ссылку в Safari или Chrome.' : '',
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
const candle = createCandle(screen.frame, { flame: params.get('flame') === 'photo' ? 'photo' : 'live' })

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
  })
}
