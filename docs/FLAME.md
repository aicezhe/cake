# Flame: measurements and decisions

Live flame = `src/ui/flame.js` (drawing) + `src/ui/candle.js` (time, state, smoke).
`?flame=photo` keeps the old behaviour (cake-lit.jpg fading); default is `?flame=live`.

Pictures: `docs/flame-contact-sheet.png` (strength 0 / 0.3 / 0.6 / 1, extinguish, relight; photo flame
in the top row for comparison), `docs/flame-rest-vs-photo.png` (rest flame next to the photo, 3x zoom).

## 1. What was measured from the photo

Method: load both 920x920 images into a canvas, take |lit - out| per pixel (sum of R,G,B), threshold,
read bounding box and centre of mass; read colours along cross-sections of the lit image.
Display scale is 0.5 (920px shown at 460px, image left offset -35px), so frame x = x920 / 2 - 35, frame y = y920 / 2.

| quantity | at 920px | in the frame (CSS px) |
|---|---|---|
| diff bbox, threshold 24 | x 436..482, y 181..274 | x 183..206, y 90.5..137 |
| diff bbox, threshold 48 (body only) | x 442..478, y 184..272 | x 186..204, y 92..136 |
| centre of mass (th 24) | (460.2, 228.8) | (195.1, 114.4) |
| wick top (dark pixels in cake-out) | (458, 267) | (194, 133.5) |
| flame bottom (amber base) | y ~ 266..270 | y ~ 133..135 |
| visible body | ~ 24px wide, ~ 80px tall | ~ 12px x 40px |
| halo radius (mean diff falls to ~ 0) | ~ 60px | ~ 30px |
| widest part of the diff mask | y ~ 238..250 (32% above the base) | |

Colours (lit image, centre / edge of the flame): core `#fffdfa` (almost white), edge band `#ffe2c4` .. `#f9e8ca`,
tip `#f8d09d`, base `#ffdaa2`, outer rim `#fff1e6`. Background `#fefefe`.

Findings that changed the design:
- The photo flame has **no blue** in it (only a faint lavender at the very base). The "blue-ish base" of the brief is
  therefore used only for the extinguish animation (small blue tip), not at rest.
- The photo has **no warm tint on the cream** around the wick (lit and out images are identical outside the flame
  area), so no tint was added there.
- The earlier guess `--tip-x/--tip-y = 197px / 131px` was 2.5px / 3px off; measured values are now
  `194.5px / 134px` (`src/style.css`). Smoke and ember start from this point.

## 2. Fit of the rest flame

Rest flame drawn over cake-out.jpg in the same 920px space and compared with cake-lit.jpg
(threshold 24 mask, differences in CSS px, negative = live is smaller/higher):

| edge | left | right | top | bottom | centre x | centre y |
|---|---|---|---|---|---|---|
| live minus photo | -2.0 | +1.5 | -1.5 | -2.5 | -0.8 | +2.1 |

All within 3px. Mean absolute colour difference in the flame area: 4.7 (sum of three channels, 0..765).

A numeric search (coordinate descent on mean absolute difference) was tried. It converged to a pale, thin flame
(the error metric rewards blur), so the final values were chosen by eye with the numbers above as constraints.

## 3. Constants (see comments in flame.js for each)

Measured: HEIGHT, BASE position (BASE_DY fitted), colour stops, HALO radius, WIDEST_AT.
Chosen by eye: WIDTH (14, wider than the white core because of the soft rim), GLOW_* (soft skin), CORE_*,
all motion numbers (flicker 8%, sway 3 deg, lean 36 deg + 20px bend, minimum height 60%, speed gain 2.5).
Derived: unit-space geometry (ellipse centre at 38% of the height, base at +0.613, tip at -1).

## 4. Honest assessment

Looks right: size, position, colours, soft edge, warm halo at rest; smooth bending; shrinking blue tip; ember and
smoke hand-over; growth with a short overshoot.

Looks off compared with the photo: the photo flame is slimmer, with a whiter hot core and a thicker, more
saturated orange edge, and a warm glow around the wick that the live flame lacks. The live flame is a little wider and
softer. At phone size (1x) the difference is small; at 3x zoom it is visible. A faint ring around the halo is
visible in 3x screenshots at some strengths (alpha steps of 2..4 out of 255; not a hard edge).
