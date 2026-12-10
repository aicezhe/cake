// Blow detector: turns per-frame features into a state and a raw strength.
//
//   createBlowDetector(cfg) -> { push(frame) -> result, reset() }
//   frame  = { t, rms, lowRatio, flatness }   t in milliseconds (rAF timestamp)
//   result = { state, strength, baselineRms }
//   state  = 'calibrating' | 'idle' | 'blowing' | 'blown'
//
// `result` is ONE object reused on every call (no allocation per frame): read it
// immediately, do not keep a reference across frames.
// `strength` is raw 0..1. It is NOT smoothed here; the flame code smooths it.
// cfg is read on every call (never copied), because the debug panel edits it live.
//
// Why each condition exists:
//   rms        rejects quiet sounds;
//   lowRatio   rejects 's' and 'f' sounds (their energy sits high);
//   flatness   rejects voice and music (tonal);
//   hold timer rejects claps, clicks and coughs.
//
// Known weaknesses (see tests and docs):
//   - baseline is fixed after calibration: noise that rises more than K_ON times
//     within one session would look like a blow. No slow adaptation (kept simple).
//   - a blow that covers more than half of the calibration window inflates the baseline.

export function createBlowDetector(cfg) {
  const calib = new Float32Array(cfg.CALIB_MAX_SAMPLES) // allocated once
  const result = { state: 'calibrating', strength: 0, baselineRms: 0 }

  let calibStartT = NaN // t of the first frame after (re)start
  let calibN = 0 // rms samples collected
  let baselineRms = 0 // 0 = not known yet
  let prevT = NaN
  let blowMs = 0 // hold timer
  let latched = false // 'blown' until reset()

  function reset() {
    calibStartT = NaN
    calibN = 0
    baselineRms = 0
    prevT = NaN
    blowMs = 0
    latched = false
    result.state = 'calibrating'
    result.strength = 0
    result.baselineRms = 0
  }

  // Median of the collected samples. Runs once per calibration, not per frame.
  function finishCalibration() {
    let median = 0
    if (calibN > 0) {
      const sorted = calib.subarray(0, calibN).sort()
      const mid = calibN >> 1
      median = calibN % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    }
    baselineRms = Math.max(median, cfg.RMS_FLOOR)
  }

  function push(frame) {
    const t = frame.t

    // dt in ms, clamped to 0..DT_MAX_MS
    let dt = Number.isNaN(prevT) ? 0 : t - prevT
    if (!(dt > 0)) dt = 0
    else if (dt > cfg.DT_MAX_MS) dt = cfg.DT_MAX_MS
    prevT = t

    // ---- 1. calibration: median of rms over the first CALIB_MS ----
    if (baselineRms === 0) {
      if (Number.isNaN(calibStartT)) calibStartT = t
      if (t - calibStartT < cfg.CALIB_MS) {
        if (calibN < calib.length) calib[calibN++] = frame.rms
        result.state = 'calibrating'
        result.strength = 0
        result.baselineRms = 0
        return result
      }
      finishCalibration()
      result.baselineRms = baselineRms
      // this frame is the first one judged below
    }

    // ---- 2. blow-like frame ----
    const ratio = frame.rms / baselineRms
    const blowLike = ratio > cfg.K_ON && frame.lowRatio > cfg.LOW_MIN && frame.flatness > cfg.FLAT_MIN

    // ---- 3. hold timer ----
    if (blowLike) blowMs += dt
    else {
      blowMs -= cfg.BLOW_DECAY * dt
      if (blowMs < 0) blowMs = 0
    }

    // ---- state with hysteresis; 'blown' latches until reset() ----
    if (!latched) {
      if (blowMs >= cfg.T_OUT) {
        latched = true
        result.state = 'blown'
      } else if (blowMs >= cfg.T_BLOWING) {
        result.state = 'blowing'
      } else if (result.state === 'blowing' && blowMs < cfg.T_RELEASE) {
        result.state = 'idle'
      } else if (result.state === 'calibrating') {
        result.state = 'idle'
      }
    }

    // ---- 4. raw strength while blow-like ----
    let strength = 0
    if (blowLike) {
      const span = cfg.K_FULL - cfg.K_ON
      strength = span > 0 ? (ratio - cfg.K_ON) / span : 1
      strength = strength < 0 ? 0 : strength > 1 ? 1 : strength
    }
    result.strength = strength
    result.baselineRms = baselineRms
    return result
  }

  return { push, reset }
}
