// ANNA WRITES THIS. Stub with the final interface; it never detects anything.
//
//   createBlowDetector(cfg) -> { push(frame) -> { state, strength }, reset() }
//   frame = { t, rms, lowRatio, flatness }   t in milliseconds (rAF timestamp)
//   state is one of 'calibrating' | 'idle' | 'blowing' | 'blown'
//
// Read cfg values on every call (do not copy them once): the debug panel edits cfg live.
//
// TODO list (hints, not code):
//  1. Calibration: during the first cfg.CALIB_MS collect rms and take the median as
//     baselineRms; never below cfg.RMS_FLOOR. State is 'calibrating' until then.
//  2. A frame is blow-like when rms > baselineRms * K_ON and lowRatio > LOW_MIN
//     and flatness > FLAT_MIN.
//  3. Keep a hold timer blowMs: add dt while blow-like, subtract 2*dt otherwise (min 0).
//     'blowing' when blowMs >= T_BLOWING, 'blown' when blowMs >= T_OUT, back from
//     'blowing' to 'idle' when blowMs < T_RELEASE. 'blown' is latched until reset().
//     dt = t - previous t (ms).
//  4. strength = clamp((rms / baselineRms - K_ON) / (K_FULL - K_ON), 0, 1) while
//     blow-like, else 0.
//  5. Why each condition exists:
//       rms        rejects quiet sounds;
//       lowRatio   rejects 's' and 'f' sounds (their energy sits high);
//       flatness   rejects voice and music (tonal);
//       hold timer rejects claps and clicks.
//  6. Optional, for the ?debug=1 panel: also return baselineRms in the result object.
//  7. Performance tip: return one reused object instead of a new one on every frame.

const IDLE = { state: 'idle', strength: 0 }

export function createBlowDetector(cfg) {
  void cfg
  return {
    push(frame) {
      void frame
      return IDLE
    },
    reset() {},
  }
}
