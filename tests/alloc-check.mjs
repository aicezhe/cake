// Manual check, not part of `npm test`:
//   node --trace-gc tests/alloc-check.mjs          -> expect 0 GC lines between START and END
//   node --trace-gc tests/alloc-check.mjs detector -> same for blowDetector.push (expect 0)
//   node --trace-gc tests/alloc-check.mjs control  -> control that allocates a result object per call: expect many GC lines
// The accumulator lives in a Float64Array: a plain `let` holding a double can be boxed by V8
// on every iteration and would pollute the result with the harness's own allocations.
import { featuresFromSpectrum, rmsFromTimeDomain } from '../src/audio/features.js'
import { CFG, FFT_SIZE } from '../src/audio/config.js'
import { createBlowDetector } from '../src/audio/blowDetector.js'

const control = process.argv[2] === 'control'
const detectorMode = process.argv[2] === 'detector'
const resetEvery = Number(process.argv[3] || 0) // optional: reset the detector every N frames
const db = Float32Array.from({ length: FFT_SIZE / 2 }, (_, k) => -60 + 20 * Math.sin(k))
const td = Float32Array.from({ length: FFT_SIZE }, (_, i) => Math.sin(i / 7) * 0.1)
const reused = { lowRatio: 0, flatness: 0 }
const sink = [null] // makes the control object escape, so V8 cannot optimise the allocation away

const acc = new Float64Array(1)
const det = createBlowDetector(CFG)
const fr = { t: 0, rms: 0.01, lowRatio: 0.7, flatness: 0.45 }
function runDetector(n) {
  for (let i = 0; i < n; i++) {
    fr.t += 16.7
    fr.rms = i % 90 < 30 ? 0.08 : 0.01 // blow-like bursts, then quiet
    acc[0] += det.push(fr).strength
    if (resetEvery && i % resetEvery === resetEvery - 1) det.reset() // exercise calibration and its sort too
  }
}
function run(n) {
  if (detectorMode) return runDetector(n)
  for (let i = 0; i < n; i++) {
    const out = control ? { lowRatio: 0, flatness: 0 } : reused
    featuresFromSpectrum(db, 48000, FFT_SIZE, CFG, out)
    if (control) sink[0] = out
    acc[0] += out.flatness + rmsFromTimeDomain(td)
  }
}

run(20000) // warm-up so the JIT has compiled everything
console.log('START')
run(2_000_000)
console.log('END', acc[0] > 0)
