import { getState, setState, subscribe } from '../state.js'

// Copy by state (Russian UI text). denied/unsupported reuse the intro copy until P5.
const COPY = {
  intro: { title: 'Загадай желание', hint: 'молочный шоколад · задуй свечу', action: 'Дунь на экран' },
  out: { title: 'Желание загадано', hint: 'Свеча погасла', action: 'Зажечь снова' },
}
COPY.listening = COPY.intro
COPY.denied = COPY.intro
COPY.unsupported = COPY.intro

const MARKUP = `
<main class="frame">
  <img class="photo photo--out" src="/img/cake-out.jpg" alt="" />
  <img class="photo photo--lit" src="/img/cake-lit.jpg"
       alt="Две руки держат на тарелке кремовый торт с шоколадной глазурью и свечой" />
  <div class="text">
    <h1></h1>
    <p></p>
  </div>
  <div class="action">
    <button class="pill" type="button">
      <svg class="pill__icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
      <span class="pill__label"></span>
    </button>
  </div>
</main>`

// Design content is 700px tall. On shorter viewports shrink the whole frame uniformly.
const DESIGN_H = 700
function updateScale() {
  const s = Math.min(1, window.innerHeight / DESIGN_H)
  document.documentElement.style.setProperty('--s', String(s))
}

export function mountScreen(root) {
  root.innerHTML = MARKUP
  const frame = root.querySelector('.frame')
  const h1 = frame.querySelector('h1')
  const p = frame.querySelector('p')
  const label = frame.querySelector('.pill__label')

  function render(state) {
    const c = COPY[state]
    frame.dataset.state = state
    h1.textContent = c.title
    p.textContent = c.hint
    label.textContent = c.action
  }
  render(getState())
  const unsubscribe = subscribe(render)

  updateScale()
  window.addEventListener('resize', updateScale)

  return {
    frame,
    destroy() {
      unsubscribe()
      window.removeEventListener('resize', updateScale)
    },
  }
}

// Temporary dev-only row to switch states by hand (remove in P5).
export function mountDevStates() {
  const row = document.createElement('div')
  row.className = 'dev-states'
  for (const s of ['intro', 'listening', 'out', 'denied', 'unsupported']) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = s
    b.addEventListener('click', () => setState(s))
    row.append(b)
  }
  document.body.append(row)
}
