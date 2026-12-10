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
