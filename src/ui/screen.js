import { getState, subscribe } from '../state.js'

// The only visible text is the constant h1. The status line appears only in
// denied / unsupported and is plain text, not a control.
const TITLE = 'my fav boy, wish i were here'

const STATUS = {
  denied: 'Нет доступа к микрофону. Разреши его в настройках браузера или задуй кнопкой.',
  unsupported: 'Микрофон недоступен в этом браузере.',
}

// aria-label of the invisible full-frame button, by state.
const LABEL = {
  intro: 'Дунуть на свечу',
  listening: 'Дунуть на свечу',
  out: 'Зажечь свечу снова',
  denied: 'Задуть свечу', // tap extinguishes without the microphone
  unsupported: 'Задуть свечу',
}

const MARKUP = `
<main class="frame">
  <img class="photo photo--out" src="/img/cake-out.jpg" alt="" />
  <img class="photo photo--lit" src="/img/cake-lit.jpg"
       alt="Две руки держат на тарелке кремовый торт с шоколадной глазурью и свечой" />
  <div class="text">
    <h1></h1>
    <p class="status"></p>
  </div>
  <button class="tap" type="button"></button>
</main>`

// Design content ends at about 632px (h1 on two lines). 660 leaves some air.
// On shorter viewports shrink the whole frame uniformly.
const DESIGN_H = 660
function updateScale() {
  const s = Math.min(1, window.innerHeight / DESIGN_H)
  document.documentElement.style.setProperty('--s', String(s))
}

// onTap(state) is called for every tap on the invisible button.
export function mountScreen(root, { onTap } = {}) {
  root.innerHTML = MARKUP
  const frame = root.querySelector('.frame')
  const status = frame.querySelector('.status')
  const tap = frame.querySelector('.tap')
  frame.querySelector('h1').textContent = TITLE

  function render(state) {
    frame.dataset.state = state
    status.textContent = STATUS[state] ?? ''
    tap.setAttribute('aria-label', LABEL[state])
    if (state === 'listening') tap.setAttribute('aria-disabled', 'true')
    else tap.removeAttribute('aria-disabled')
  }
  render(getState())
  const unsubscribe = subscribe(render)

  const onClick = () => onTap?.(getState())
  tap.addEventListener('click', onClick)

  updateScale()
  window.addEventListener('resize', updateScale)

  return {
    frame,
    tap,
    destroy() {
      unsubscribe()
      tap.removeEventListener('click', onClick)
      window.removeEventListener('resize', updateScale)
    },
  }
}
