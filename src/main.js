import './style.css'
import * as store from './state.js'
import { mountScreen } from './ui/screen.js'
import { createCandle } from './ui/candle.js'

const params = new URLSearchParams(location.search)
const debug = params.get('debug') === '1'

// After a button-only fallback, tapping "relight" returns to the same state.
let fallbackFrom = null

const screen = mountScreen(document.querySelector('#app'), {
  // Interim wiring; P5 replaces the TODO lines with the real microphone flow.
  onTap(state) {
    if (state === 'intro') {
      // TODO(P5): startMic() inside this click, then listening.
      store.setState('listening')
    } else if (state === 'out') {
      candle.relight()
      // TODO(P5): startMic() again unless we are in a fallback state.
      store.setState(fallbackFrom ?? 'listening')
    } else if (state === 'denied' || state === 'unsupported') {
      fallbackFrom = state
      candle.extinguish()
      store.setState('out')
    }
    // 'listening': ignored (aria-disabled)
  },
})
// ?flame=photo keeps the old photographed flame; default is the live canvas flame
const candle = createCandle(screen.frame, { flame: params.get('flame') === 'photo' ? 'photo' : 'live' })

if (import.meta.env.DEV) {
  console.log('[state] initial:', store.getState())
  store.subscribe((next, prev) => console.log(`[state] ${prev} -> ${next}`))
  // Handles for manual checks in the console.
  window.__state = store
  window.__candle = candle
}

if (debug) {
  import('./ui/candleDev.js').then((m) => m.mountCandleDev(candle))
  // Standalone mic + detector runner with live panel (P5 will feed it from the real flow).
  import('./audio/debug.js').then((m) => {
    const d = m.mountDebug({ standalone: true })
    if (import.meta.env.DEV) window.__debug = d
  })
}
