import { FFT_SIZE } from './config.js'
import { rmsFromTimeDomain, featuresFromSpectrum } from './features.js'

// One requestAnimationFrame loop for the whole audio pipeline.
// Per frame: read analyser -> features -> detector.push -> onFrame.
// Buffers and the frame/feature objects are allocated once, so the loop itself allocates nothing.
// Frame time `t` is the rAF timestamp in milliseconds.
//
// The loop stops on stop() and when the page becomes hidden (onHidden is called then).
// It does not restart by itself: the caller decides (the microphone needs a tap anyway).
export function startLoop({ analyser, sampleRate, cfg, detector, onFrame, onHidden }) {
  const timeBuf = new Float32Array(analyser.fftSize || FFT_SIZE)
  const freqBuf = new Float32Array(analyser.frequencyBinCount)
  const frame = { t: 0, rms: 0, lowRatio: 0, flatness: 0 }
  const feat = { lowRatio: 0, flatness: 0 }
  let raf = 0
  let running = true

  function tick(now) {
    raf = 0
    analyser.getFloatTimeDomainData(timeBuf)
    analyser.getFloatFrequencyData(freqBuf)
    featuresFromSpectrum(freqBuf, sampleRate, analyser.fftSize, cfg, feat)
    frame.t = now
    frame.rms = rmsFromTimeDomain(timeBuf)
    frame.lowRatio = feat.lowRatio
    frame.flatness = feat.flatness
    const result = detector.push(frame)
    if (onFrame) onFrame(frame, result)
    if (running) raf = requestAnimationFrame(tick)
  }

  function stop() {
    running = false
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    document.removeEventListener('visibilitychange', onVisibility)
  }

  function onVisibility() {
    if (document.hidden) {
      stop()
      if (onHidden) onHidden()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)

  raf = requestAnimationFrame(tick)
  return { stop }
}
