import { describe, it, expect } from 'vitest'
import { featuresFromSpectrum, rmsFromTimeDomain } from '../src/audio/features.js'
import { CFG, FFT_SIZE } from '../src/audio/config.js'

const SR = 48000
const N = FFT_SIZE / 2 // bins
const BIN_HZ = SR / FFT_SIZE

// Deterministic PRNG so the noise test is repeatable.
function mulberry32(a) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const spectrum = (fn) => Float32Array.from({ length: N }, (_, k) => fn(k * BIN_HZ, k))
const run = (db) => featuresFromSpectrum(db, SR, FFT_SIZE, CFG)

describe('featuresFromSpectrum', () => {
  it('440 Hz sine: flatness < 0.05', () => {
    const peak = Math.round(440 / BIN_HZ)
    const db = spectrum((f, k) => (k === peak ? 0 : Math.abs(k - peak) === 1 ? -6 : -90))
    expect(run(db).flatness).toBeLessThan(0.05)
  })

  it('white-noise-like spectrum (exponential power per bin): flatness in 0.3..0.7', () => {
    const rnd = mulberry32(42)
    // Periodogram of white noise has exponentially distributed power; E[GM/AM] = exp(-gamma) ~ 0.56.
    const db = spectrum(() => 10 * Math.log10(-Math.log(1 - rnd())))
    const { flatness } = run(db)
    expect(flatness).toBeGreaterThan(0.3)
    expect(flatness).toBeLessThan(0.7)
  })

  it('energy only below 400 Hz: lowRatio > 0.8', () => {
    const db = spectrum((f) => (f < 400 ? 0 : -100))
    expect(run(db).lowRatio).toBeGreaterThan(0.8)
  })

  it('energy only above 3 kHz: lowRatio < 0.1', () => {
    const db = spectrum((f) => (f > 3000 ? 0 : -100))
    expect(run(db).lowRatio).toBeLessThan(0.1)
  })

  it('all bins -Infinity: no NaN, no Infinity', () => {
    const db = new Float32Array(N).fill(-Infinity)
    const r = run(db)
    for (const v of [r.lowRatio, r.flatness]) {
      expect(Number.isFinite(v)).toBe(true)
    }
  })

  it('NaN bins are treated as silence', () => {
    const r = run(new Float32Array(N).fill(NaN))
    expect(Number.isFinite(r.lowRatio) && Number.isFinite(r.flatness)).toBe(true)
  })

  it('reuses the out object', () => {
    const out = { lowRatio: 0, flatness: 0 }
    expect(featuresFromSpectrum(new Float32Array(N).fill(-50), SR, FFT_SIZE, CFG, out)).toBe(out)
  })
})

describe('rmsFromTimeDomain', () => {
  it('constant 0.5 gives 0.5, silence gives 0, empty gives 0', () => {
    expect(rmsFromTimeDomain(new Float32Array(8).fill(0.5))).toBeCloseTo(0.5, 6)
    expect(rmsFromTimeDomain(new Float32Array(8))).toBe(0)
    expect(rmsFromTimeDomain(new Float32Array(0))).toBe(0)
  })
  it('sine of amplitude 1 gives 1/sqrt(2)', () => {
    const s = Float32Array.from({ length: 1024 }, (_, i) => Math.sin((2 * Math.PI * 8 * i) / 1024))
    expect(rmsFromTimeDomain(s)).toBeCloseTo(Math.SQRT1_2, 3)
  })
})
