import { FFT_SIZE } from './config.js'

// Typed error. kind: 'denied' | 'unsupported' | 'error' (anything else, e.g. mic busy).
export class MicError extends Error {
  constructor(kind, cause) {
    super(`microphone ${kind}${cause?.message ? `: ${cause.message}` : ''}`)
    this.name = 'MicError'
    this.kind = kind
    this.cause = cause
  }
}

function mapError(e) {
  if (e instanceof MicError) return e
  if (e?.name === 'NotAllowedError') return new MicError('denied', e)
  if (e?.name === 'NotFoundError') return new MicError('unsupported', e)
  return new MicError('error', e)
}

// Must be called from a click/tap handler: the AudioContext is created and resumed
// synchronously, before the first await, so the user gesture still counts.
// Resolves to { analyser, sampleRate, trackSettings, stream, stop }; rejects with MicError.
export async function startMic() {
  if (!window.isSecureContext) throw new MicError('unsupported', new Error('insecure context'))
  const md = navigator.mediaDevices
  if (!md || typeof md.getUserMedia !== 'function') {
    throw new MicError('unsupported', new Error('no navigator.mediaDevices'))
  }
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) throw new MicError('unsupported', new Error('no AudioContext'))

  const ctx = new AC()
  const resumed = ctx.state === 'suspended' ? ctx.resume() : Promise.resolve()

  let stream
  try {
    // Speech-oriented processing can suppress or flatten breath noise, so ask for it off.
    // Browsers may ignore these; the real values are read back below.
    stream = await md.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    })
  } catch (e) {
    ctx.close().catch(() => {})
    throw mapError(e)
  }

  try {
    await resumed
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = FFT_SIZE
    analyser.smoothingTimeConstant = 0 // we smooth ourselves
    // The graph ends at the analyser. It is NOT connected to the context output,
    // otherwise the microphone would play through the speaker.
    source.connect(analyser)

    const track = stream.getAudioTracks()[0]
    const trackSettings = track ? { ...track.getSettings() } : {}

    let stopped = false
    async function stop() {
      if (stopped) return
      stopped = true
      stream.getTracks().forEach((t) => t.stop())
      source.disconnect()
      if (ctx.state !== 'closed') await ctx.close()
    }
    return { analyser, sampleRate: ctx.sampleRate, trackSettings, stream, stop }
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop())
    ctx.close().catch(() => {})
    throw mapError(e)
  }
}
