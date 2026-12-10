// Tiny state store. No library.
//
// States:
//   intro        before microphone permission
//   listening    microphone is on, waiting for a blow
//   out          candle is out
//   denied       microphone permission refused
//   unsupported  no microphone API / no microphone / insecure context
//
// Allowed transitions (from -> to):
//   | from \ to   | intro | listening | out | denied | unsupported |
//   |-------------|:-----:|:---------:|:---:|:------:|:-----------:|
//   | intro       |   -   |     x     |  -  |   x    |      x      |
//   | listening   |   x   |     -     |  x  |   x    |      x      |
//   | out         |   x   |     x     |  -  |   x    |      x      |
//   | denied      |   x   |     x     |  x  |   -    |      x      |
//   | unsupported |   x   |     -     |  x  |   x    |      -      |
//
// Notes: 'out' is reachable from denied/unsupported via the button fallback.
// intro -> out is illegal (no blow without a microphone or fallback).
// Same-state calls are ignored silently.

const TRANSITIONS = {
  intro: ['listening', 'denied', 'unsupported'],
  listening: ['intro', 'out', 'denied', 'unsupported'],
  out: ['intro', 'listening', 'denied', 'unsupported'],
  denied: ['intro', 'listening', 'out', 'unsupported'],
  unsupported: ['intro', 'out', 'denied'],
}

let state = 'intro'
const listeners = new Set()

export function getState() {
  return state
}

export function setState(next) {
  if (next === state) return false
  if (!TRANSITIONS[state] || !TRANSITIONS[state].includes(next)) {
    console.warn(`[state] illegal transition ${state} -> ${next}`)
    return false
  }
  const prev = state
  state = next
  listeners.forEach((fn) => fn(state, prev))
  return true
}

export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
