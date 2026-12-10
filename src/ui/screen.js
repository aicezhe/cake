import { getState, subscribe } from '../state.js'

// Screen = static markup + everything that depends only on the state (captions, labels, scale).
// All distances live in src/style.css as variables; this file only reads them.
//
// Z-order inside .frame (bottom to top):
//   .bg, .rings (desktop), glow (made by candle.js), photos, .stage (flame, smoke, sparkles),
//   .grain, .headline, .tap (the whole-frame button with the visual round button and caption), live region.

// Captions (Inter 400). Typographic apostrophe on purpose.
const CAPTION = {
  intro: 'tap anywhere to turn on the microphone',
  listening: 'listening… blow on the candle',
  out: 'tap anywhere to relight the candle',
  denied: 'microphone is blocked: allow it in the browser settings, or tap to blow the candle out',
  unsupported: 'microphone isn’t available here: tap to blow the candle out',
}
const FONT_WAIT_MS = 1500 // give up waiting for Google Fonts after this long (our choice)
const IN_APP_HINT = 'open this link in Safari or Chrome'

// aria-label of the real button, by state.
const LABEL = {
  intro: 'Turn on the microphone',
  listening: 'Listening',
  out: 'Relight the candle',
  denied: 'Blow the candle out',
  unsupported: 'Blow the candle out',
}

const MIC = `<svg class="ico ico--mic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`
const RELIGHT = `<svg class="ico ico--relight" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v4.5h-4.5"/></svg>`

// Film grain: one SVG turbulence filter. Presentation attributes only (no style="", CSP friendly).
const GRAIN = `<svg class="grain" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#grain)"/></svg>`

// The h1 holds two stacked layers (grid, same cell) so the block is always as tall as the larger one.
// The inactive layer is aria-hidden, so the heading still reads as one text.
const MARKUP = `
<main class="frame" data-finale="false">
  <div class="bg"></div>
  <div class="rings" aria-hidden="true"><i></i><i></i><i></i></div>
  <img class="photo photo--out" src="/img/cake-out.jpg" alt="" width="920" height="920" />
  <img class="photo photo--lit" src="/img/cake-lit.jpg" width="920" height="920" fetchpriority="high"
       alt="Two hands hold a chocolate-drizzled cream cake with one candle" />
  <div class="stage"></div>
  ${GRAIN}
  <div class="headline">
    <span class="rule" aria-hidden="true"></span>
    <h1>
      <span class="hl hl--intro"><span class="ln ln--1">my fav boy,</span> <span class="ln ln--2">wish i were here</span></span>
      <span class="hl hl--finale" aria-hidden="true"><span class="ln ln--1">all your wishes<br class="mbr"> will come true,</span> <span class="ln ln--2">don’t stop dreaming<br class="mbr"> and fighting</span></span>
    </h1>
  </div>
  <button class="tap" type="button">
    <span class="pulse pulse--a" aria-hidden="true"></span>
    <span class="pulse pulse--b" aria-hidden="true"></span>
    <span class="btn" aria-hidden="true">${MIC}${RELIGHT}</span>
    <span class="cap" aria-hidden="true"></span>
  </button>
  <p class="sr-only" role="status" aria-live="polite"></p>
</main>`

// Reads a numeric CSS variable (plain number or px) from the frame.
const cssNum = (el, name) => parseFloat(getComputedStyle(el).getPropertyValue(name))

// onTap(state) is called for every tap on the button.
// inApp: add the "open in Safari or Chrome" hint to the unsupported caption.
export function mountScreen(root, { onTap, inApp = false } = {}) {
  root.innerHTML = MARKUP
  const frame = root.querySelector('.frame')
  const stage = frame.querySelector('.stage')
  const tap = frame.querySelector('.tap')
  const cap = frame.querySelector('.cap')
  const live = frame.querySelector('.sr-only')
  const finaleLayer = frame.querySelector('.hl--finale')
  const introLayer = frame.querySelector('.hl--intro')

  // Screen-reader announcement. Cleared first so a repeated message is read again.
  function announce(text) {
    live.textContent = ''
    requestAnimationFrame(() => {
      live.textContent = text
    })
  }

  function captionFor(state) {
    const base = CAPTION[state]
    return state === 'unsupported' && inApp ? `${base} · ${IN_APP_HINT}` : base
  }

  function render(state) {
    frame.dataset.state = state
    cap.textContent = captionFor(state)
    tap.setAttribute('aria-label', LABEL[state])
    if (state === 'listening') tap.setAttribute('aria-disabled', 'true')
    else tap.removeAttribute('aria-disabled')
    // The caption is aria-hidden; the explanatory ones are announced once through the live region.
    if (state === 'denied' || state === 'unsupported') announce(captionFor(state))
  }
  render(getState())
  const unsubscribe = subscribe(render)

  const onClick = () => onTap?.(getState())
  tap.addEventListener('click', onClick)

  // ---- fonts: keep the text invisible until the web fonts are in (or 1.5 s passed), so the swap from
  // the fallback font cannot move visible text (CLS 0). The boxes themselves have fixed sizes.
  frame.dataset.fonts = 'wait'
  const showText = () => {
    frame.dataset.fonts = 'ready'
  }
  Promise.race([
    Promise.all([document.fonts.load('italic 500 46px "Cormorant Garamond"'), document.fonts.load('400 13px Inter')]),
    new Promise((r) => setTimeout(r, FONT_WAIT_MS)),
  ]).then(showText, showText)

  // ---- scale: one uniform factor for the whole frame ----
  // Frame size (--frame-w/--frame-h) and photo scale (--k) come from CSS per breakpoint.
  // Mobile: never above 1. Desktop: fills the window (min of the two ratios).
  const desktopMq = window.matchMedia('(min-width: 700px)')
  let scaleListener = null
  const PHOTO_DESIGN = 460 // photo width in design px (design)
  const PHOTO_MAX = 506 // widest we allow, 1.1x, so the hands stay above the headline (our choice)
  const PHOTO_BLEED = 2 // extra design px past each screen edge, hides rounding (our choice)
  function updateScale() {
    const root = document.documentElement.style
    const w = cssNum(frame, '--frame-w')
    const h = cssNum(frame, '--frame-h')
    let s = Math.min(window.innerWidth / w, window.innerHeight / h)
    if (!desktopMq.matches) {
      s = Math.min(1, s)
      // Short viewports shrink the frame; widen the photo so the sleeves still reach both screen edges.
      const photoW = Math.min(PHOTO_MAX, Math.max(PHOTO_DESIGN, window.innerWidth / s + 2 * PHOTO_BLEED))
      root.setProperty('--k', String(photoW / PHOTO_DESIGN))
      root.setProperty('--photo-left', `${(w - photoW) / 2}px`)
    } else {
      root.removeProperty('--k')
      root.removeProperty('--photo-left')
    }
    const k = cssNum(frame, '--k') // read only after the properties above are set
    root.setProperty('--s', String(s))
    scaleListener?.(s * k)
  }
  updateScale()
  window.addEventListener('resize', updateScale)
  desktopMq.addEventListener('change', updateScale)

  return {
    frame,
    stage,
    tap,
    announce,
    // fn(effectiveScale) is called now and on every layout change; effectiveScale = frame scale * photo scale.
    onScale(fn) {
      scaleListener = fn
      updateScale()
    },
    focusTap() {
      tap.focus({ preventScroll: true })
    },
    // Switch the headline between intro text and finale text. CSS does the crossfade.
    setFinale(on) {
      if (frame.dataset.finale === String(on)) return
      frame.dataset.finale = String(on)
      finaleLayer.setAttribute('aria-hidden', String(!on))
      if (on) introLayer.setAttribute('aria-hidden', 'true')
      else introLayer.removeAttribute('aria-hidden')
      if (on) announce(finaleLayer.textContent.replace(/\s+/g, ' ').trim())
    },
    destroy() {
      unsubscribe()
      tap.removeEventListener('click', onClick)
      window.removeEventListener('resize', updateScale)
      desktopMq.removeEventListener('change', updateScale)
    },
  }
}
