// Every tunable number of the audio pipeline lives here.
// Objects are mutable on purpose: the ?debug=1 panel edits them live, and the
// code below reads the values on every frame (never copy them at start-up).
// ALL values are initial guesses to be tuned on a real phone unless a comment says otherwise.

// Analyser window size in samples. Browser accepts powers of two 32..32768.
// 1024 at 48 kHz = 21 ms window, 46.9 Hz per bin. Our choice. Needs a mic restart to change.
export const FFT_SIZE = 1024

export const CFG = {
  // Calibration: how long we listen to the room before judging (ms). ASSUMPTION.
  CALIB_MS: 800,
  // Lower bound of the baseline rms, so a dead-silent room does not make the threshold ~0. ASSUMPTION.
  RMS_FLOOR: 0.003,
  // A frame is "loud enough" when rms > baseline * K_ON. ASSUMPTION.
  K_ON: 4,
  // rms/baseline at which strength reaches 1. ASSUMPTION.
  K_FULL: 12,

  // Bands in Hz as [from, to]. Breath noise is broadband with most energy low. ASSUMPTIONS.
  LOW_BAND: [40, 500], // "low" part for lowRatio
  TOTAL_BAND: [40, 8000], // denominator of lowRatio
  FLAT_BAND: [100, 4000], // where spectral flatness is measured

  // Minimum share of energy in LOW_BAND to count as blow. ASSUMPTION.
  LOW_MIN: 0.5,
  // Minimum spectral flatness (noise-like, not tonal). ASSUMPTION.
  // Was 0.3. Measured in Chrome on synthetic WAVs (tests/e2e/make-wavs.mjs): a 220 Hz
  // harmonic tone gives ~0.00, noise low-passed at 500 Hz gives ~0.04, so 0.3 could never
  // pass a coloured, low-heavy spectrum like breath. 0.02 separates these two synthetic
  // signals only; real breath and real voice are NOT measured. Tune on a phone (?debug=1).
  FLAT_MIN: 0.02,

  // Max rms samples kept during calibration (buffer is allocated once at creation).
  // 1024 covers 800 ms even at 1000 fps. Our choice.
  CALIB_MAX_SAMPLES: 1024,
  // Longest frame gap (ms) the hold timer will count, so a tab pause does not jump it. Our choice.
  DT_MAX_MS: 100,
  // The hold timer drains this many times faster than it fills when a frame is not blow-like.
  // 2 comes from the brief (hint 3); it makes a short dropout cost twice its length. ASSUMPTION.
  BLOW_DECAY: 2,

  // Hold timer thresholds in ms of accumulated blow-like time. ASSUMPTIONS.
  T_BLOWING: 120, // enter 'blowing'
  T_OUT: 350, // enter 'blown' (candle goes out)
  T_RELEASE: 60, // fall back from 'blowing' to 'idle' below this

  // Bins quieter than this are clamped before dB -> power, because
  // getFloatFrequencyData returns -Infinity for silent bins (log of 0).
  // -120 dB is far below the analyser's own noise floor. Our choice.
  DB_FLOOR: -120,
}
