import './style.css'
import * as store from './state.js'
import { mountScreen, mountDevStates } from './ui/screen.js'

mountScreen(document.querySelector('#app'))

if (import.meta.env.DEV) {
  console.log('[state] initial:', store.getState())
  store.subscribe((next, prev) => console.log(`[state] ${prev} -> ${next}`))
  // Dev-only handle for manual checks in the console: __state.setState('listening').
  window.__state = store
  mountDevStates()
}
