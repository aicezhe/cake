# Sources

Every external fact used in the project, with its URL.

| fact | URL | date checked |
|------|-----|--------------|
| `dvh` unit tracks the visible viewport on mobile (used for min-height and scale) | https://developer.mozilla.org/en-US/docs/Web/CSS/length#dynamic_viewport_units | 2026-12-10 (from memory, page not re-fetched) |
| `:focus-visible` shows focus ring for keyboard focus | https://developer.mozilla.org/en-US/docs/Web/CSS/:focus-visible | 2026-12-10 (from memory, page not re-fetched) |
| Text contrast minimum 4.5:1 (WCAG 1.4.3); ratios in P2 computed by us with the WCAG luminance formula | https://www.w3.org/TR/WCAG22/#contrast-minimum | 2026-12-10 (from memory, page not re-fetched) |
| CSS `transform` does not change layout size, so a scaled frame keeps its unscaled box (we block page scroll on short screens) | https://developer.mozilla.org/en-US/docs/Web/CSS/transform | 2026-12-10 (from memory, page not re-fetched) |
| `prefers-reduced-motion: reduce` media query, readable via `matchMedia` | https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion | 2026-12-10 (from memory, page not re-fetched) |
| `requestAnimationFrame` is paused by the browser in background tabs; we also cancel it on `visibilitychange` | https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame | 2026-12-10 (from memory, page not re-fetched) |
| `document.hidden` / `visibilitychange` | https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event | 2026-12-10 (from memory, page not re-fetched) |
| Canvas HiDPI: scale backing store by `devicePixelRatio`, set CSS size separately | https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio | 2026-12-10 (from memory, page not re-fetched) |
| Layout Shift (CLS) measured with `PerformanceObserver` type `layout-shift` | https://web.dev/articles/cls | 2026-12-10 (from memory, page not re-fetched) |
| Flicker noise from 3 sines, smoke numbers, EMA alpha 0.25: visual choices, no source (our choice) | n/a | 2026-12-10 |
| `getFloatFrequencyData` returns dB per bin and `-Infinity` for silent bins; `frequencyBinCount = fftSize / 2` | https://webaudio.github.io/web-audio-api/#AnalyserNode | 2026-12-10 (from memory, page not re-fetched) |
| `fftSize` is a power of two 32..32768; `smoothingTimeConstant` 0 disables the analyser's own smoothing | https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/fftSize | 2026-12-10 (from memory, page not re-fetched) |
| `getUserMedia` audio constraints `echoCancellation`, `noiseSuppression`, `autoGainControl`, `channelCount`; browsers may ignore them, read back with `track.getSettings()` | https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackConstraints | 2026-12-10 (from memory, page not re-fetched) |
| `getUserMedia` errors: `NotAllowedError` (permission denied), `NotFoundError` (no device), `NotReadableError` (device busy) | https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia#exceptions | 2026-12-10 (from memory, page not re-fetched) |
| AudioContext autoplay policy: create or resume it inside a user gesture | https://developer.chrome.com/blog/autoplay | 2026-12-10 (from memory, page not re-fetched) |
| `getUserMedia` needs a secure context (HTTPS or localhost) | https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia#security | 2026-12-10 (from memory, page not re-fetched) |
| Spectral flatness = geometric mean / arithmetic mean of the power spectrum | https://en.wikipedia.org/wiki/Spectral_flatness | 2026-12-10 (from memory, page not re-fetched) |
| White noise periodogram power is exponentially distributed, so E[GM/AM] = exp(-gamma) ~ 0.56 (derived by us; matches the "about 0.5 to 0.6" in the brief) | n/a | 2026-12-10 (derived, test in tests/features.test.js) |
| Playwright fake microphone hangs in this Chromium unless `--disable-features=AudioServiceOutOfProcess` is passed | n/a | 2026-12-10 (empirical, this machine, Chromium 1255 build) |
| Thresholds in src/audio/config.js (K_ON, K_FULL, bands, T_*, LOW_MIN, FLAT_MIN, CALIB_MS, RMS_FLOOR): initial guesses | n/a | 2026-12-10 (assumption, to be tuned on a phone) |
| Median is robust to outliers up to 50% of the samples (blow at 37% of the calibration window is ignored; at 50% or more the baseline is inflated: measured in tests/experiment, see report) | https://en.wikipedia.org/wiki/Median#Robustness | 2026-12-10 (general statistics; measurements ours) |
| Detector thresholds and BLOW_DECAY / DT_MAX_MS / CALIB_MAX_SAMPLES: our choice, untested on a phone | n/a | 2026-12-10 (assumption) |
| A canvas gradient is evaluated in the coordinate system active when painting, so gradients can be created once in unit space and reused under a transform | https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/createRadialGradient | 2026-12-10 (from memory, page not re-fetched; behaviour confirmed by the flame renderer working) |
| `ctx.filter` blur is not used because Safari lacks it and it is slow elsewhere | https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/filter | 2026-12-10 (from memory, page not re-fetched; assumption on Safari support) |
| Playwright fake clock (`page.clock.install`, `runFor`) for deterministic frames in the contact sheet | https://playwright.dev/docs/clock | 2026-12-10 (from memory, page not re-fetched) |
| Calling Canvas 2D methods with non-integer numbers allocates (about 4 bytes per number in this Chromium; 300 lineTo with fractions = 1975 B/frame, with integers = 0): empirical | n/a | 2026-12-10 (empirical, measured with the V8 sampling heap profiler via CDP) |
| Flame geometry and colours: measured from cake-lit.jpg vs cake-out.jpg, see docs/FLAME.md; motion numbers chosen by eye | n/a | 2026-12-10 (measured / our choice) |
| Playwright headless Chromium with the fake device and no microphone permission answers `NotSupportedError`, not `NotAllowedError`; denied is therefore simulated by stubbing getUserMedia in tests/e2e/e2e.mjs | empirical (Chromium bundled with Playwright 1.65.2) | 2026-12-10 |
| FLAT_MIN lowered 0.3 -> 0.02: synthetic tone flatness ~0.00, noise low-passed at 500 Hz ~0.04 (measured with ?debug=1 in Chromium); real breath/voice not measured | empirical, synthetic signals only | 2026-12-10 |
| In-app browser detection by user-agent substrings (Telegram, Instagram, FBAN/FBAV, Line/, MicroMessenger) | my assumption (heuristic) | 2026-12-10 |
| mix-blend-mode: multiply only blends with content of the same stacking context, so the page gradient is drawn inside the transformed frame (.bg) instead of on body | MDN https://developer.mozilla.org/en-US/docs/Web/CSS/mix-blend-mode and https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Understanding_z_index/Stacking_context (from memory, page not re-fetched); behaviour confirmed by screenshots | 2026-12-10 |
| CSS mask-image, lvh units, CSS transitions use the destination state's duration | MDN https://developer.mozilla.org/en-US/docs/Web/CSS/mask-image , https://developer.mozilla.org/en-US/docs/Web/CSS/length#lvh , https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_transitions/Using_CSS_transitions (from memory, not re-fetched) | 2026-12-10 |
| Layout Shift API (CLS) and font swap shifting text by ~2px when fallback and web font have different ascent/descent; fixed by hiding text until document.fonts.load resolves (max 1.5 s) | https://web.dev/articles/cls ; measured with PerformanceObserver (layout-shift) in Chromium: 0.008 before, 0 after | 2026-12-10 |
| bfcache: pageshow event with persisted=true | https://web.dev/articles/bfcache (from memory, not re-fetched); the e2e test only SIMULATES the event, real bfcache must be checked on a phone | 2026-12-10 |
| WCAG contrast ratio formula (relative luminance) | https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio ; measured on rendered pixels by tests/e2e/perf.mjs | 2026-12-10 |
| Caption colour #6B6678 (design) measured 3.9:1 worst pixel on the gradient; changed to #5F5A6E (4.6+:1) | empirical | 2026-12-10 |
| Desktop caption width 360px instead of 300px: at 14px the long denied/in-app captions wrap to 3 lines at 300px and leave the 900px frame | empirical (deviation from the design numbers) | 2026-12-10 |
| Sparkle positions: the given (x,y) look like mobile frame coordinates (they cluster around frame x=194); +35px photo offset applied to get stage (photo) space | my assumption | 2026-12-10 |
