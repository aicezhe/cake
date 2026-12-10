import './style.css'
import * as store from './state.js'
import { mountScreen, mountDevStates } from './ui/screen.js'
import { createCandle } from './ui/candle.js'
import { mountCandleDev } from './ui/candleDev.js'

const screen = mountScreen(document.querySelector('#app'))
const candle = createCandle(screen.frame)

// Temporary wiring so the dev state row drives the candle (P5 replaces this with the real flow).
store.subscribe((next) => (next === 'out' ? candle.extinguish() : candle.relight()))

if (import.meta.env.DEV) {
  console.log('[state] initial:', store.getState())
  store.subscribe((next, prev) => console.log(`[state] ${prev} -> ${next}`))
  // Dev-only handle for manual checks in the console: __state.setState('listening').
  window.__state = store
  mountDevStates()
  mountCandleDev(candle)
  window.__candle = candle
}
