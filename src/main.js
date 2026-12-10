import './style.css'
import * as store from './state.js'

if (import.meta.env.DEV) {
  console.log('[state] initial:', store.getState())
  store.subscribe((next, prev) => console.log(`[state] ${prev} -> ${next}`))
  // Dev-only handle for manual checks in the console: __state.setState('listening').
  window.__state = store
}
