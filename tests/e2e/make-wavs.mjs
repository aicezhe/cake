// Generates the two fake-microphone WAV files used by e2e.mjs. Usage: node make-wavs.mjs <outDir>
// Both: 48 kHz, mono, 16-bit PCM. Deterministic (seeded noise), so runs are repeatable.
import fs from 'node:fs'
import path from 'node:path'

const SR = 48000

function wav(samples) {
  const buf = Buffer.alloc(44 + samples.length * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + samples.length * 2, 4)
  buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20) // PCM
  buf.writeUInt16LE(1, 22) // mono
  buf.writeUInt32LE(SR, 24)
  buf.writeUInt32LE(SR * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2)
  }
  return buf
}

// small seeded PRNG (mulberry32)
function rng(seed) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// (a) speech-like: 1 s silence, then 3 s of a 220 Hz tone with 5 harmonics (rms ~0.1).
// The silence lets the detector calibrate on quiet, so the tone is a real "loud" test.
function tone() {
  const out = new Float32Array(SR * 4)
  for (let i = SR; i < out.length; i++) {
    const t = i / SR
    let v = 0
    for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * 220 * h * t) / h
    out[i] = 0.15 * v
  }
  return out
}

// (b) blow-like: 1 s silence, then 3 s of white noise through two one-pole low-pass
// filters at ~500 Hz (-12 dB/oct), rms ~0.1. "Below 500 Hz" cannot be a brick wall here:
// the detector needs some energy above it (flatness band 100..4000 Hz), as real breath has.
function noise() {
  const out = new Float32Array(SR * 4)
  const r = rng(1234)
  const a = 1 - Math.exp((-2 * Math.PI * 500) / SR)
  let y1 = 0
  let y2 = 0
  for (let i = SR; i < out.length; i++) {
    const w = r() * 2 - 1
    y1 += a * (w - y1)
    y2 += a * (y1 - y2)
    out[i] = y2
  }
  // normalise the noisy part to rms 0.1
  let s = 0
  for (let i = SR; i < out.length; i++) s += out[i] * out[i]
  const g = 0.1 / Math.sqrt(s / (out.length - SR))
  for (let i = SR; i < out.length; i++) out[i] *= g
  return out
}

const dir = process.argv[2]
if (!dir) throw new Error('usage: node make-wavs.mjs <outDir>')
fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(path.join(dir, 'tone.wav'), wav(tone()))
fs.writeFileSync(path.join(dir, 'blow.wav'), wav(noise()))
console.log('wrote', dir)
