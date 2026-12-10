// Procedural candle flame drawn on a canvas. Pure drawing: candle.js owns time and state.
//
// Geometry and colours were MEASURED from the photo (pixel difference of cake-lit.jpg and
// cake-out.jpg, 920px image shown at 460px), see docs/FLAME.md. Motion numbers are chosen by eye.
//
// Local coordinates: origin = centre of the flame base, y grows downwards, units = CSS px.
// All gradients are created once in unit space and reused under a canvas transform
// (a gradient is evaluated in the coordinate system active when it is painted), so
// draw() allocates nothing per frame.

export const FLAME = {
  // ---- canvas box (our choice: big enough for the halo and a 65 degree lean) ----
  W: 128,
  H: 124,
  BELOW: 22, // canvas extends this far below the flame base
  BASE_DY: 1, // flame base vs wick tip (positive = below). Fitted so every edge of the rest flame is within 2.5px of the photo

  // ---- rest shape (measured) ----
  HEIGHT: 40, // visible white body ~ y 190 .. 270 at 920px; the soft tip reaches y=184 (88/2 = 44 incl. glow)
  WIDTH: 14, // white core + peach edge, ~24px at 920px (the wider th24 mask is the halo, drawn separately)
  // white-hot core: CORE_LAYERS nested copies of the body shape, from the edge colour (scale 1)
  // to white (scale CORE_SX, CORE_SY). Many small steps = a soft gradient (chosen by eye).
  CORE_LAYERS: 6,
  CORE_SX: 0.5,
  CORE_SY: 0.86,
  // soft warm skin: GLOW_N copies of the body shape, each a bit larger and very faint, so the
  // edge fades out in small steps instead of ending on one hard contour (fitted)
  GLOW_N: 10,
  GLOW_SX: 0.1,
  GLOW_SY: 0.03,
  GLOW_ALPHA: 0.06,
  WIDEST_AT: 0.32, // widest part, fraction of height above the base (measured profile)

  // ---- halo (measured radius ~60px at 920px = 30px) ----
  HALO_RX: 22, // halo is an ellipse, wider than tall is not needed: the flame is tall
  HALO_RY: 30,
  HALO_CY: 0.6, // halo centre, fraction of height above the base (chosen by eye)
  HALO_ALPHA: 0.22, // peak alpha at the centre (chosen by eye, matches photo tint ~ +13 per channel at r=40)

  // ---- motion (chosen by eye) ----
  H_FLICKER: 0.08, // +-8% height at rest (from the brief)
  H_FLICKER_GAIN: 0.1, // extra height flicker at strength 1
  W_PULSE: 0.04, // +-4% width
  SWAY_DEG: 3, // idle sway amplitude
  SPEED_GAIN: 2.5, // flicker runs up to 3.5x faster at strength 1 (applied by the caller to the phase)

  // ---- reaction to breath at strength 1 (chosen by eye) ----
  LEAN_DEG: 36, // rigid tilt to the right about the base
  BEND_PX: 20, // extra parabolic bend of the tip to the right (the base stays at the wick)
  MIN_HEIGHT: 0.6, // height factor at strength 1 (from the brief)
  THIN: 0.0, // width loss at strength 1 (a bent flame is stretched, not thinner)
  HALO_DIM: 0.5, // halo dims by this much at strength 1
}

const DEG = Math.PI / 180

// Smooth noise in -1..1: three sines with unrelated frequencies (never looks like a loop).
function noise(t, f1, f2, f3, p1, p2, p3) {
  return (Math.sin(t * f1 + p1) + Math.sin(t * f2 + p2) + Math.sin(t * f3 + p3)) / 3
}

export function createFlame(canvas) {
  canvas.style.width = `${FLAME.W}px`
  canvas.style.height = `${FLAME.H}px`
  const ctx = canvas.getContext('2d')
  const r = makeRenderer(ctx, 1)
  // dpr = backing pixels per CSS px of the canvas. The caller passes devicePixelRatio times the
  // on-screen scale of the layout, capped (more costs fill rate, no visible gain).
  r.setDpr = (dpr) => {
    r.dpr(dpr)
    canvas.width = Math.round(FLAME.W * dpr)
    canvas.height = Math.round(FLAME.H * dpr)
  }
  return r
}

// Separate from createFlame so tests can draw into any 2D context with their own transform.
export function makeRenderer(ctx, dprInit) {
  let dpr = dprInit
  // edge colour of the body (measured: band #ffe2c4..#f9e8ca, outer edge orange-peach) and
  // white-hot core colour (measured #fffdfa); layers in between are interpolated once, here
  const edge = 'rgba(255,226,186,0.98)'
  const layerFill = []
  for (let i = 1; i <= FLAME.CORE_LAYERS; i++) {
    const u = i / FLAME.CORE_LAYERS
    layerFill.push(`rgb(255,${Math.round(226 + 28 * u)},${Math.round(186 + 64 * u)})`)
  }

  // tip and base tints on the same path (measured: tip #f8d09d, base #ffdaa2)
  const tint = ctx.createLinearGradient(0, -1, 0, 0.613)
  tint.addColorStop(0, 'rgba(248,208,157,0.9)')
  tint.addColorStop(0.28, 'rgba(248,208,157,0)')
  tint.addColorStop(0.5, 'rgba(255,218,162,0)')
  tint.addColorStop(0.85, 'rgba(255,205,130,0.75)')
  tint.addColorStop(1, 'rgba(190,165,235,0.45)') // faint cool base, visible in the photo

  // cool tip, used only while extinguishing (the photo has no blue; the brief asks for a blue tip)
  const cool = ctx.createLinearGradient(0, -1, 0, 0.613)
  cool.addColorStop(0, 'rgba(140,180,255,0.85)')
  cool.addColorStop(1, 'rgba(180,200,245,0.7)')

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  halo.addColorStop(0, 'rgba(255,208,150,1)')
  halo.addColorStop(0.45, 'rgba(255,214,165,0.5)')
  halo.addColorStop(1, 'rgba(255,220,180,0)')

  // Teardrop in unit space: x in [-1,1] (half width), y from -1 (tip) to +0.613 (base).
  // sx, sy scale the shape BEFORE bending, so stacked layers stay aligned at the same height.
  // Every point is then shifted sideways by bend * f^2, f = 0 at the base .. 1 at the tip,
  // so the base stays at the wick and the tip bends away (a parabola, like a flame in a draught).
  // wy = unit y of the widest point.
  const FK = 1 / 1.613
  const bx = (x, y, bend) => {
    const f = (0.613 - y) * FK
    return x + bend * f * f
  }
  function teardrop(sx, sy, bend, wy) {
    const w1 = wy - 0.45
    const w2 = wy + 0.25
    ctx.beginPath()
    ctx.moveTo(bx(0, -sy, bend), -sy)
    ctx.bezierCurveTo(bx(-0.18 * sx, -0.65 * sy, bend), -0.65 * sy, bx(-sx, w1 * sy, bend), w1 * sy, bx(-sx, wy * sy, bend), wy * sy)
    ctx.bezierCurveTo(bx(-sx, w2 * sy, bend), w2 * sy, bx(-0.55 * sx, 0.613, bend), 0.613, 0, 0.613)
    ctx.bezierCurveTo(bx(0.55 * sx, 0.613, bend), 0.613, bx(sx, w2 * sy, bend), w2 * sy, bx(sx, wy * sy, bend), wy * sy)
    ctx.bezierCurveTo(bx(sx, w1 * sy, bend), w1 * sy, bx(0.18 * sx, -0.65 * sy, bend), -0.65 * sy, bx(0, -sy, bend), -sy)
    ctx.closePath()
  }

  const wy = (0.38 - FLAME.WIDEST_AT) / 0.62

  // p = { s: smoothed strength 0..1, phase: seconds (caller advances faster with strength),
  //       k: size 0..~1.1 (1 = rest), cool: 0..1, alpha: 0..1, still: no idle motion }
  function draw(p) {
    const s = p.s
    const still = p.still
    const ph = p.phase

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, FLAME.W, FLAME.H)
    if (p.alpha <= 0 || p.k <= 0) return

    const hN = still ? 0 : noise(ph, 5.9, 9.1, 14.3, 0.4, 1.9, 3.1)
    const wN = still ? 0 : noise(ph, 7.3, 11.9, 17.9, 2.2, 0.7, 4.0)
    const sN = still ? 0 : noise(ph, 0.9, 1.7, 2.9, 1.1, 3.3, 0.2)
    const hjN = still ? 0 : noise(ph, 13.1, 19.7, 29.3, 0.9, 2.6, 5.1) // halo jitter

    const h = FLAME.HEIGHT * p.k * (1 + (FLAME.H_FLICKER + FLAME.H_FLICKER_GAIN * s) * hN) * (1 - (1 - FLAME.MIN_HEIGHT) * s)
    const w = FLAME.WIDTH * (0.3 + 0.7 * p.k) * (1 + FLAME.W_PULSE * wN) * (1 - FLAME.THIN * s)
    const theta = (FLAME.SWAY_DEG * sN + FLAME.LEAN_DEG * s) * DEG
    const bendPx = FLAME.BEND_PX * s

    // origin = base centre
    ctx.translate(FLAME.W / 2, FLAME.H - FLAME.BELOW)

    // halo: follows the middle of the (tilted, bent) flame and shrinks with it
    const haloA = FLAME.HALO_ALPHA * p.alpha * (1 - FLAME.HALO_DIM * s) * (1 + 0.12 * s * hjN) * (0.4 + 0.6 * p.k)
    if (haloA > 0.001) {
      const mid = FLAME.HALO_CY * (0.5 + 0.5 * p.k)
      const size = 0.6 + 0.4 * (h / FLAME.HEIGHT)
      ctx.save()
      ctx.translate(Math.sin(theta) * h * mid + bendPx * mid * mid, -Math.cos(theta) * h * mid)
      ctx.scale(FLAME.HALO_RX * size, FLAME.HALO_RY * size)
      ctx.globalAlpha = haloA
      ctx.fillStyle = halo
      ctx.beginPath()
      ctx.arc(0, 0, 1, 0, 6.283185307179586)
      ctx.fill()
      ctx.restore()
    }

    // body: rotate about the base, then map unit space onto the flame ellipse
    ctx.save()
    ctx.rotate(theta)
    ctx.translate(0, -h * 0.38)
    ctx.scale(w / 2, h * 0.62)
    const bendU = bendPx / (w / 2)

    // soft warm skin: GLOW_N faint copies, each a little larger (aligned, see teardrop)
    ctx.fillStyle = 'rgb(255,188,108)'
    ctx.globalAlpha = p.alpha * FLAME.GLOW_ALPHA
    for (let i = FLAME.GLOW_N; i >= 1; i--) {
      teardrop(1 + i * FLAME.GLOW_SX, 1 + i * FLAME.GLOW_SY, bendU, wy)
      ctx.fill()
    }

    // body: warm edge colour, then two lighter layers inside it make the white-hot core
    ctx.globalAlpha = p.alpha
    ctx.fillStyle = edge
    teardrop(1, 1, bendU, wy)
    ctx.fill()
    ctx.fillStyle = tint
    ctx.fill()
    for (let i = 1; i <= FLAME.CORE_LAYERS; i++) {
      const u = i / FLAME.CORE_LAYERS
      ctx.fillStyle = layerFill[i - 1]
      teardrop(1 - (1 - FLAME.CORE_SX) * u, 1 - (1 - FLAME.CORE_SY) * u, bendU, wy)
      ctx.fill()
    }
    if (p.cool > 0.01) {
      ctx.globalAlpha = p.alpha * p.cool
      ctx.fillStyle = cool
      teardrop(1, 1, bendU, wy)
      ctx.fill()
    }
    ctx.restore()
  }

  return { draw, dpr: (v) => { dpr = v } }
}
