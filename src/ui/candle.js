// Candle: flame, ember, smoke. No audio here; callers push strength 0..1.
// Two flame modes: 'live' (default, procedural canvas flame, src/ui/flame.js) and
// 'photo' (the original cake-lit.jpg fading in and out, kept as a fallback: ?flame=photo).
//
// Layers inside the frame (bottom to top):
//   .photo--out  cake without flame, always visible
//   .photo--lit  photo mode only: cake with flame; its opacity is the "flame brightness"
//   .flame       live mode only: canvas with the procedural flame
//   .ember       small glowing dot at the wick tip
//   .smoke       canvas for smoke particles
//   .wisp        static SVG smoke, used only with prefers-reduced-motion

import { FLAME, createFlame } from './flame.js'

// ---- Photo-mode flicker (visual choices, ours) ----
const FLICKER_BASE = 0.04 // opacity dip at strength 0: barely visible
const FLICKER_GAIN = 0.22 // extra dip at strength 1 (total up to 0.26)
const EMA_ALPHA = 0.25 // per-frame smoothing of the blow strength

// ---- Timings in ms (ours, from the brief) ----
const EXTINGUISH_MS = 250
const RELIGHT_MS = 450
const EMBER_MS = 1200
const WISP_MS = 1000
const COOL_FROM = 0.45 // flame turns blue only after it has shrunk by this fraction (by eye)
const OVERSHOOT = 1.4 // easeOutBack strength for the live flame growing back (short overshoot, by eye)

// ---- Ember ----
const EMBER_ALPHA = 1 // full brightness at the moment of extinguishing

// ---- Smoke (ours, from the brief) ----
const SMOKE_W = 160
const SMOKE_H = 200
const SMOKE_MAX = 28 // pool size = hard cap on live particles
const SMOKE_RATE = 24 // spawns per second
const SMOKE_SPAWN_MS = 900 // spawning window after extinguish
const LIFE_MIN = 1.6 // s
const LIFE_MAX = 2.4
const RISE_MIN = 28 // px/s
const RISE_MAX = 44
const DRIFT_SPEED = 10 // px/s, amplitude of sideways speed
const DRIFT_FREQ = 1.7 // rad/s
const R_START = 2.5 // px
const R_END = 14
const SMOKE_ALPHA = 0.28
const SMOKE_RGB = '143,133,124'
const WISP_ALPHA = 0.3 // reduced-motion wisp start opacity
const DPR_CAP = 2 // canvas pixel ratio cap: sharper than 2x costs fill-rate for no visible gain
const MAX_DT = 0.05 // s; clamp frame time so a long stall does not teleport particles

// Smooth noise 0..1 from 3 sines with unrelated frequencies (sum never repeats visibly).
// Each sine is -1..1, sum is -3..3, /6 gives -0.5..0.5, +0.5 gives 0..1.
function noise(t) {
  return (Math.sin(t * 9.1) + Math.sin(t * 13.7 + 1.3) + Math.sin(t * 21.3 + 2.1)) / 6 + 0.5
}
const easeOut = (u) => 1 - (1 - u) * (1 - u)
const easeInOut = (u) => (u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) * (-2 * u + 2)) / 2)
const linear = (u) => u
const easeOutBack = (u) => 1 + (OVERSHOOT + 1) * (u - 1) ** 3 + OVERSHOOT * (u - 1) ** 2
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)

// Tiny tween record, reused (no allocation per frame).
function makeTween(v) {
  return { on: false, v, a: v, b: v, t0: 0, d: 1, ease: linear }
}
function startTween(tw, from, to, d, ease) {
  tw.on = true
  tw.a = from
  tw.b = to
  tw.d = d
  tw.ease = ease
  tw.t0 = performance.now()
  tw.v = from
}
function stepTween(tw, now) {
  if (!tw.on) return tw.v
  const u = Math.max(0, Math.min(1, (now - tw.t0) / tw.d))
  tw.v = tw.a + (tw.b - tw.a) * tw.ease(u)
  if (u >= 1) tw.on = false
  return tw.v
}

function makeSprite() {
  // One soft radial gradient, drawn once and scaled per particle (cheaper than a gradient per particle per frame).
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, `rgba(${SMOKE_RGB},1)`)
  grad.addColorStop(1, `rgba(${SMOKE_RGB},0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return c
}

// Sparkles (CSS animation, see style.css): number of dots. From the design.
const SPARKLE_COUNT = 8
const GLOW_BLOW_DIM = 0.5 // glow opacity is multiplied by (1 - 0.5 * strength); from the design

// frameEl: the scaled frame (photos live there). stageEl: 460x460 box in photo space that carries the
// flame, ember, smoke and sparkles, so they follow the photo scale on desktop.
export function createCandle(frameEl, { flame: flameMode = 'live', stage: stageEl = frameEl } = {}) {
  const live = flameMode !== 'photo'
  const litEl = frameEl.querySelector('.photo--lit')

  // Warm light under the photos (the photos use mix-blend-mode: multiply, so it shows through them).
  const glow = document.createElement('div')
  glow.className = 'glow'
  glow.setAttribute('aria-hidden', 'true')
  const halo = document.createElement('div')
  halo.className = 'glow-out'
  halo.setAttribute('aria-hidden', 'true')
  frameEl.querySelector('.photo--out').before(glow, halo)

  for (let i = 0; i < SPARKLE_COUNT; i++) {
    const sp = document.createElement('i')
    sp.className = 'spark'
    sp.setAttribute('aria-hidden', 'true')
    stageEl.append(sp)
  }
  stageEl.dataset.lit = 'true'

  let flameCanvas = null
  let flameR = null
  if (live) {
    litEl.style.opacity = '0' // the photo flame is replaced by the canvas flame
    flameCanvas = document.createElement('canvas')
    flameCanvas.className = 'flame'
    flameCanvas.setAttribute('aria-hidden', 'true')
    flameCanvas.style.left = `calc(var(--tip-x) - ${FLAME.W / 2}px)`
    flameCanvas.style.top = `calc(var(--tip-y) + ${FLAME.BASE_DY - (FLAME.H - FLAME.BELOW)}px)`
    flameR = createFlame(flameCanvas)
    stageEl.append(flameCanvas)
  }

  const ember = document.createElement('div')
  ember.className = 'ember'
  ember.setAttribute('aria-hidden', 'true')

  const canvas = document.createElement('canvas')
  canvas.className = 'smoke'
  canvas.setAttribute('aria-hidden', 'true')
  const ctx = canvas.getContext('2d')
  // Backing-store size of the smoke and flame canvases. `scale` = on-screen size of one design px
  // (frame scale times photo scale). Called on every layout change.
  function setRenderScale(scale) {
    const dpr = Math.min((window.devicePixelRatio || 1) * scale, DPR_CAP)
    canvas.width = Math.round(SMOKE_W * dpr)
    canvas.height = Math.round(SMOKE_H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    flameR?.setDpr(dpr)
    dirty = true
    ensureLoop()
  }
  const sprite = makeSprite()

  const wisp = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  wisp.setAttribute('class', 'wisp')
  wisp.setAttribute('viewBox', '0 0 40 90')
  wisp.setAttribute('aria-hidden', 'true')
  wisp.innerHTML =
    '<path d="M20 90C6 72 34 56 18 36S30 10 22 0" fill="none" stroke="rgb(143,133,124)" stroke-width="2.4" stroke-linecap="round"/>'

  stageEl.append(ember, canvas, wisp)

  const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)')

  // ---- state ----
  let lit = true
  let raw = 0 // last strength from the caller
  let smooth = 0 // EMA of raw
  const litTw = makeTween(1)
  const emberTw = makeTween(0)
  const wispTw = makeTween(0)
  let raf = 0
  let last = 0
  let spawning = false
  let smokeStart = 0
  let spawnAcc = 0
  let alive = 0
  let phase = 0 // flame flicker clock in seconds; runs faster with strength, never jumps
  const fp = { s: 0, phase: 0, k: 1, cool: 0, alpha: 1, still: false } // flame draw params
  let dirty = true // something changed that needs one more drawn frame (initial draw, reduced-motion toggle)
  let pendingSmoke = false // live mode: ember and smoke start when the flame has shrunk away

  // particle pool, allocated once
  const pool = Array.from({ length: SMOKE_MAX }, () => ({ on: false, x: 0, y: 0, phase: 0, age: 0, life: 1, rise: 0 }))

  function spawn() {
    for (let i = 0; i < SMOKE_MAX; i++) {
      const p = pool[i]
      if (!p.on) {
        p.on = true
        p.x = SMOKE_W / 2 + (Math.random() - 0.5) * 6
        p.y = SMOKE_H
        p.phase = Math.random() * Math.PI * 2
        p.age = 0
        p.life = LIFE_MIN + Math.random() * (LIFE_MAX - LIFE_MIN)
        p.rise = RISE_MIN + Math.random() * (RISE_MAX - RISE_MIN)
        alive++
        return
      }
    }
  }

  function clearEffects() {
    emberTw.on = false
    emberTw.v = 0
    ember.style.opacity = '0'
    wispTw.on = false
    wispTw.v = 0
    wisp.style.opacity = '0'
    spawning = false
    pendingSmoke = false
    for (let i = 0; i < SMOKE_MAX; i++) pool[i].on = false
    alive = 0
    ctx.clearRect(0, 0, SMOKE_W, SMOKE_H)
  }

  function needsFrame() {
    return dirty || litTw.on || emberTw.on || wispTw.on || spawning || alive > 0 || (lit && !reducedMq.matches)
  }

  function ensureLoop() {
    if (raf || document.hidden || !needsFrame()) return
    last = 0
    raf = requestAnimationFrame(tick)
  }

  function tick(now) {
    raf = 0
    dirty = false
    const dt = last ? Math.min((now - last) / 1000, MAX_DT) : 1 / 60
    last = now
    const t = now / 1000

    smooth += EMA_ALPHA * (raw - smooth)

    const reduced = reducedMq.matches
    const base = stepTween(litTw, now)
    // Warm light follows the flame: full when lit, dimmed up to half while blowing, fades with the flame.
    // `base` can overshoot 1 while relighting, so clamp. Reduced motion ignores the blow strength.
    const lvl = base < 0 ? 0 : base > 1 ? 1 : base
    glow.style.opacity = (lvl * (1 - (reduced ? 0 : GLOW_BLOW_DIM * smooth))).toFixed(3)
    halo.style.opacity = (1 - lvl).toFixed(3)
    if (live) {
      // litTw.v is the flame size k: 1 = rest, 0 = gone, a little above 1 while relighting
      phase += dt * (1 + (reduced ? 0 : FLAME.SPEED_GAIN * smooth))
      // one params object reused every frame (no allocation)
      fp.s = reduced ? 0 : smooth
      fp.phase = phase
      fp.k = reduced ? 1 : base
      // blue-ish tip only once the flame has mostly shrunk away
      fp.cool = lit || reduced ? 0 : Math.max(0, Math.min(1, (1 - base - COOL_FROM) / (1 - COOL_FROM)))
      fp.alpha = reduced ? Math.min(1, base) : lit ? 1 : Math.min(1, base * 4) // reduced: plain cross-fade
      fp.still = reduced
      flameR.draw(fp)
      if (pendingSmoke && !litTw.on) {
        pendingSmoke = false
        startTween(emberTw, EMBER_ALPHA, 0, EMBER_MS, easeOut)
        ember.style.opacity = String(EMBER_ALPHA)
        spawning = true
        smokeStart = now
        spawnAcc = 0
      }
    } else {
      // photo mode: brightness of the photographed flame
      const f = lit && !reduced ? 1 - (FLICKER_BASE + FLICKER_GAIN * smooth) * noise(t) : 1
      litEl.style.opacity = String(base * f)
    }

    // ember and static wisp
    if (emberTw.on) {
      ember.style.opacity = String(stepTween(emberTw, now))
    } else if (emberTw.v !== 0) {
      emberTw.v = 0
      ember.style.opacity = '0'
    }
    if (wispTw.on) {
      wisp.style.opacity = String(stepTween(wispTw, now))
    } else if (wispTw.v !== 0) {
      wispTw.v = 0
      wisp.style.opacity = '0'
    }

    // smoke
    if (spawning) {
      if (now - smokeStart >= SMOKE_SPAWN_MS) {
        spawning = false
      } else {
        spawnAcc += dt * SMOKE_RATE
        while (spawnAcc >= 1) {
          spawnAcc -= 1
          spawn()
        }
      }
    }
    if (alive > 0 || spawning) {
      ctx.clearRect(0, 0, SMOKE_W, SMOKE_H)
      for (let i = 0; i < SMOKE_MAX; i++) {
        const p = pool[i]
        if (!p.on) continue
        p.age += dt
        const u = p.age / p.life
        if (u >= 1) {
          p.on = false
          alive--
          continue
        }
        p.x += Math.sin(p.phase + t * DRIFT_FREQ) * DRIFT_SPEED * dt
        p.y -= p.rise * dt
        const r = R_START + (R_END - R_START) * u
        ctx.globalAlpha = SMOKE_ALPHA * (1 - easeOut(u))
        ctx.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2)
      }
      ctx.globalAlpha = 1
      if (alive === 0) ctx.clearRect(0, 0, SMOKE_W, SMOKE_H)
    }

    if (needsFrame()) raf = requestAnimationFrame(tick)
  }

  function onVisibility() {
    stageEl.dataset.hidden = document.hidden ? 'true' : 'false' // pauses the CSS sparkles
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    } else {
      ensureLoop()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)
  const onReducedChange = () => {
    dirty = true
    ensureLoop()
  }
  reducedMq.addEventListener('change', onReducedChange)
  ensureLoop() // draw the first frame (also needed when reduced motion keeps the loop idle)

  return {
    setRenderScale,
    // Slow golden dust in the finale (sparkles while the candle is out). CSS does the animation.
    setDust(on) {
      stageEl.dataset.dust = on ? 'on' : 'off'
    },
    setBlow(strength) {
      raw = clamp01(Number(strength) || 0)
      ensureLoop()
    },
    extinguish() {
      if (!lit) return
      lit = false
      stageEl.dataset.lit = 'false'
      startTween(litTw, litTw.v, 0, EXTINGUISH_MS, easeOut)
      if (reducedMq.matches) {
        startTween(wispTw, WISP_ALPHA, 0, WISP_MS, linear)
        wisp.style.opacity = String(WISP_ALPHA)
      } else if (live) {
        pendingSmoke = true // ember and smoke start when the flame is gone (see tick)
      } else {
        startTween(emberTw, EMBER_ALPHA, 0, EMBER_MS, easeOut)
        ember.style.opacity = String(EMBER_ALPHA)
        spawning = true
        smokeStart = performance.now()
        spawnAcc = 0
      }
      ensureLoop()
    },
    relight() {
      if (lit) return
      lit = true
      stageEl.dataset.lit = 'true'
      clearEffects()
      // live flame grows from the wick with a short overshoot; reduced motion just fades in
      startTween(litTw, litTw.v, 1, RELIGHT_MS, live && !reducedMq.matches ? easeOutBack : easeInOut)
      ensureLoop()
    },
    destroy() {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      document.removeEventListener('visibilitychange', onVisibility)
      reducedMq.removeEventListener('change', onReducedChange)
      ember.remove()
      glow.remove()
      halo.remove()
      stageEl.querySelectorAll('.spark').forEach((e) => e.remove())
      canvas.remove()
      wisp.remove()
      if (flameCanvas) flameCanvas.remove()
      litEl.style.opacity = ''
    },
  }
}
