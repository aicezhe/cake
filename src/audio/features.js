// Pure signal features. No browser APIs here, so everything is unit-testable.
// The per-frame functions allocate nothing: they write into a caller-owned `out` object.

const LN10_OVER_10 = Math.LN10 / 10

// RMS of a time-domain block (samples -1..1).
export function rmsFromTimeDomain(samples) {
  const n = samples.length
  if (n === 0) return 0
  let sum = 0
  for (let i = 0; i < n; i++) sum += samples[i] * samples[i]
  return Math.sqrt(sum / n)
}

// dbArray: Float32Array from analyser.getFloatFrequencyData (dB per bin, length = fftSize / 2).
// Returns `out` = { lowRatio, flatness }.
//   lowRatio = sum(p in LOW_BAND) / sum(p in TOTAL_BAND)
//   flatness = exp(mean(ln p)) / mean(p) over FLAT_BAND  (0 = pure tone, 1 = perfectly flat)
// where p = 10^(dB/10) is the power of a bin.
export function featuresFromSpectrum(dbArray, sampleRate, fftSize, cfg, out = { lowRatio: 0, flatness: 0 }) {
  const binHz = sampleRate / fftSize // frequency of bin k is k * binHz
  const floor = cfg.DB_FLOOR
  const lowA = cfg.LOW_BAND[0]
  const lowB = cfg.LOW_BAND[1]
  const totA = cfg.TOTAL_BAND[0]
  const totB = cfg.TOTAL_BAND[1]
  const flatA = cfg.FLAT_BAND[0]
  const flatB = cfg.FLAT_BAND[1]

  let low = 0
  let total = 0
  let flatSumP = 0
  let flatSumLn = 0
  let flatN = 0

  for (let k = 0; k < dbArray.length; k++) {
    const f = k * binHz
    const inLow = f >= lowA && f <= lowB
    const inTotal = f >= totA && f <= totB
    const inFlat = f >= flatA && f <= flatB
    if (!inLow && !inTotal && !inFlat) continue

    let db = dbArray[k]
    if (!(db > floor)) db = floor // also catches -Infinity and NaN
    const p = Math.pow(10, db * 0.1)

    if (inLow) low += p
    if (inTotal) total += p
    if (inFlat) {
      flatSumP += p
      flatSumLn += db * LN10_OVER_10 // ln p = dB * ln(10) / 10, no need to call log
      flatN++
    }
  }

  out.lowRatio = total > 0 ? low / total : 0
  if (flatN > 0) {
    const f = Math.exp(flatSumLn / flatN) / (flatSumP / flatN)
    out.flatness = f > 1 ? 1 : f // geometric mean <= arithmetic mean; clamp float rounding
  } else {
    out.flatness = 0
  }
  return out
}
