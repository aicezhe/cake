import { describe, it, expect } from 'vitest'
import { createBlowDetector } from '../src/audio/blowDetector.js'
import { CFG } from '../src/audio/config.js'

// Synthetic frames at 60 fps. t is in ms, like the real loop.
const DT = 1000 / 60
const BASE = 0.01 // baseline rms used by every scenario (above RMS_FLOOR)

const QUIET = { rms: BASE, lowRatio: 0.4, flatness: 0.5 }
const frame = (rms, lowRatio, flatness) => ({ rms, lowRatio, flatness })
const BLOW = frame(BASE * 8, 0.7, 0.45)

// Small harness: feeds frames, remembers the time of each state.
function rig() {
  const det = createBlowDetector({ ...CFG })
  let t = 0
  let lastQuietT = 0
  const seen = new Set()
  let blownAt = null
  const api = {
    det,
    states: seen,
    get blownAt() {
      return blownAt
    },
    get lastNonBlowT() {
      return lastQuietT
    },
    feed(f, ms) {
      const n = Math.round(ms / DT)
      let r
      for (let i = 0; i < n; i++) {
        t += DT
        r = det.push({ t, ...f })
        seen.add(r.state)
        if (r.state === 'blown' && blownAt === null) blownAt = t
      }
      if (f !== BLOW) lastQuietT = t
      return r
    },
    // First frame must be 'calibrating', and after CALIB_MS of quiet the detector must be 'idle'.
    calibrate() {
      t += DT
      const first = det.push({ t, ...QUIET })
      expect(first.state).toBe('calibrating')
      seen.add(first.state)
      lastQuietT = t
      const r = api.feed(QUIET, CFG.CALIB_MS + 200)
      expect(r.state).toBe('idle')
    },
    now: () => t,
  }
  return api
}

describe('blowDetector', () => {
  it('a. 3 s of quiet frames: never blown', () => {
    const r = rig()
    r.calibrate()
    r.feed(QUIET, 3000)
    expect(r.states.has('blown')).toBe(false)
  })

  it('b. 3 s of speech-like frames (8x, lowRatio 0.3, flatness 0.1): never blown', () => {
    const r = rig()
    r.calibrate()
    r.feed(frame(BASE * 8, 0.3, 0.1), 3000)
    expect(r.states.has('blown')).toBe(false)
  })

  it('c. clap (2 frames at 20x, flatness 0.5, lowRatio 0.6), then quiet: never blown', () => {
    const r = rig()
    r.calibrate()
    r.feed(frame(BASE * 20, 0.6, 0.5), 2 * DT)
    r.feed(QUIET, 2000)
    expect(r.states.has('blown')).toBe(false)
  })

  it("d. 's' sound (8x, flatness 0.5, lowRatio 0.05) for 1 s: never blown", () => {
    const r = rig()
    r.calibrate()
    r.feed(frame(BASE * 8, 0.05, 0.5), 1000)
    expect(r.states.has('blown')).toBe(false)
  })

  it('e. sustained blow: blown 350..450 ms after onset', () => {
    const r = rig()
    r.calibrate()
    const onset = r.now() // end of the last quiet frame = start of the first blow interval
    r.feed(BLOW, 1000)
    expect(r.blownAt).not.toBeNull()
    const elapsed = r.blownAt - onset
    expect(elapsed).toBeGreaterThanOrEqual(350 - 1e-6)
    expect(elapsed).toBeLessThanOrEqual(450)
  })

  it('f. blow with a 100 ms dropout in the middle: still blown', () => {
    const r = rig()
    r.calibrate()
    r.feed(BLOW, 250)
    r.feed(QUIET, 100)
    r.feed(BLOW, 1000)
    expect(r.states.has('blown')).toBe(true)
  })

  it('g. blown is latched, and reset() returns to calibrating', () => {
    const r = rig()
    r.calibrate()
    r.feed(BLOW, 1000)
    expect(r.states.has('blown')).toBe(true)
    expect(r.feed(QUIET, 500).state).toBe('blown') // latched
    r.det.reset()
    const t = r.now() + DT
    expect(r.det.push({ t, ...QUIET }).state).toBe('calibrating')
  })
})
