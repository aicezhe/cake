// Debug panel, loaded only with ?debug=1. Features only: no audio samples are ever kept.
import './debug.css'
import { CFG } from './config.js'
import { startMic } from './mic.js'
import { startLoop } from './loop.js'
import { createBlowDetector } from './blowDetector.js'

const MAX_ROWS = 1200 // 10 s at 120 fps, preallocated so recording does not allocate per frame
const REC_MS = 5000
const STATE_NAMES = ['calibrating', 'idle', 'blowing', 'blown']
const REFRESH_MS = 100 // DOM refresh rate of the panel (10 Hz)

function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

// Bar with a fixed full scale and red markers (positions come from cfg, refreshed live).
function makeBar(label, max, markers) {
  const row = el('div', 'dbg__row')
  const name = el('span', '', label)
  const bar = el('div', 'dbg__bar')
  const fill = el('div', 'dbg__fill')
  bar.append(fill)
  const marks = markers.map(() => {
    const m = el('div', 'dbg__mark')
    bar.append(m)
    return m
  })
  const val = el('span', '', '-')
  row.append(name, bar, val)
  return {
    row,
    set(v, text) {
      fill.style.width = `${Math.max(0, Math.min(1, v / max)) * 100}%`
      val.textContent = text
    },
    placeMarkers() {
      markers.forEach((fn, i) => {
        const pos = fn()
        marks[i].style.left = `${Math.max(0, Math.min(1, pos / max)) * 100}%`
      })
    },
  }
}

// standalone: panel has its own Start/Stop mic buttons (used until the real flow in main.js exists).
export function mountDebug({ standalone = true } = {}) {
  const root = el('div', 'dbg')
  document.body.append(root)

  // state shared between frames
  let baseline = NaN
  let session = null // { mic, loop }
  let last = { rms: 0, lowRatio: 0, flatness: 0, state: '-', strength: 0 }
  let lastRefresh = 0

  // ---- controls ----
  const controls = el('div')
  const startBtn = el('button', '', 'Start mic')
  const stopBtn = el('button', '', 'Stop mic')
  stopBtn.disabled = true
  const status = el('span', '', '')
  if (standalone) controls.append(startBtn, stopBtn)
  controls.append(status)
  root.append(controls)

  // ---- bars ----
  const rmsBar = makeBar('rms', 0.2, [() => CFG.RMS_FLOOR, () => (baseline || 0) * CFG.K_ON])
  const ratioBar = makeBar('rms/base', CFG.K_FULL * 1.5, [() => CFG.K_ON, () => CFG.K_FULL])
  const lowBar = makeBar('lowRatio', 1, [() => CFG.LOW_MIN])
  const flatBar = makeBar('flatness', 1, [() => CFG.FLAT_MIN])
  const strBar = makeBar('strength', 1, [])
  const baseRow = el('div', '', 'baselineRms: n/a (detector does not report it yet)')
  const stateRow = el('div', '', 'state: -')
  root.append(rmsBar.row, ratioBar.row, lowBar.row, flatBar.row, strBar.row, baseRow, stateRow)

  // ---- track settings ----
  const settingsRow = el('div', '', 'track settings: (mic off)')
  const warnRow = el('div', 'dbg__note--red', '')
  root.append(settingsRow, warnRow)

  // ---- live config inputs ----
  const cfgBox = el('div', 'dbg__cfg')
  for (const [key, val] of Object.entries(CFG)) {
    const items = Array.isArray(val) ? val.map((v, i) => [`${key}[${i}]`, i]) : [[key, null]]
    for (const [label, idx] of items) {
      const l = el('label', '', label)
      const input = document.createElement('input')
      input.type = 'number'
      input.step = 'any'
      input.value = String(idx === null ? CFG[key] : CFG[key][idx])
      input.addEventListener('input', () => {
        const n = Number(input.value)
        if (!Number.isFinite(n)) return
        if (idx === null) CFG[key] = n
        else CFG[key][idx] = n
        markers()
      })
      l.append(input)
      cfgBox.append(l)
    }
  }
  root.append(cfgBox)

  // ---- 5 s feature recording (features only) ----
  const rec = {
    on: false,
    n: 0,
    t0: 0,
    t: new Float64Array(MAX_ROWS),
    rms: new Float32Array(MAX_ROWS),
    low: new Float32Array(MAX_ROWS),
    flat: new Float32Array(MAX_ROWS),
    st: new Uint8Array(MAX_ROWS),
  }
  const recBtn = el('button', '', 'Record 5 s')
  const dlBtn = el('button', '', 'Download CSV')
  dlBtn.hidden = true
  root.append(recBtn, dlBtn)

  recBtn.addEventListener('click', () => {
    rec.on = true
    rec.n = 0
    rec.t0 = 0
    dlBtn.hidden = true
    recBtn.disabled = true
    recBtn.textContent = 'Recording...'
  })
  dlBtn.addEventListener('click', () => {
    // Runs only on this click. Contains t (ms from start), rms, lowRatio, flatness, state.
    let csv = 't_ms,rms,lowRatio,flatness,state\n'
    for (let i = 0; i < rec.n; i++) {
      csv += `${rec.t[i].toFixed(1)},${rec.rms[i].toFixed(5)},${rec.low[i].toFixed(4)},${rec.flat[i].toFixed(4)},${STATE_NAMES[rec.st[i]] ?? '?'}\n`
    }
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `blow-features-${Date.now()}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  })

  function markers() {
    rmsBar.placeMarkers()
    ratioBar.placeMarkers()
    lowBar.placeMarkers()
    flatBar.placeMarkers()
  }
  markers()

  function showSettings(s) {
    settingsRow.textContent = `track settings: echoCancellation=${s.echoCancellation} noiseSuppression=${s.noiseSuppression} autoGainControl=${s.autoGainControl} sampleRate=${s.sampleRate}`
    const on = ['echoCancellation', 'noiseSuppression', 'autoGainControl'].filter((k) => s[k] === true)
    warnRow.textContent = on.length ? `Browser kept these ON (may flatten breath): ${on.join(', ')}` : ''
  }

  // Called for every frame by the loop. Cheap: copies numbers; the DOM is refreshed at 10 Hz.
  function onFrame(frame, result) {
    last.rms = frame.rms
    last.lowRatio = frame.lowRatio
    last.flatness = frame.flatness
    last.state = result.state
    last.strength = result.strength
    if (typeof result.baselineRms === 'number') baseline = result.baselineRms

    if (rec.on) {
      if (rec.n === 0) rec.t0 = frame.t
      const i = rec.n
      rec.t[i] = frame.t - rec.t0
      rec.rms[i] = frame.rms
      rec.low[i] = frame.lowRatio
      rec.flat[i] = frame.flatness
      rec.st[i] = Math.max(0, STATE_NAMES.indexOf(result.state))
      rec.n++
      if (frame.t - rec.t0 >= REC_MS || rec.n >= MAX_ROWS) {
        rec.on = false
        recBtn.disabled = false
        recBtn.textContent = 'Record 5 s'
        dlBtn.hidden = false
        dlBtn.textContent = `Download CSV (${rec.n} rows)`
      }
    }

    if (frame.t - lastRefresh < REFRESH_MS) return
    lastRefresh = frame.t
    const ratio = baseline > 0 ? last.rms / baseline : 0
    rmsBar.set(last.rms, last.rms.toFixed(4))
    ratioBar.set(ratio, baseline > 0 ? ratio.toFixed(1) : 'n/a')
    lowBar.set(last.lowRatio, last.lowRatio.toFixed(2))
    flatBar.set(last.flatness, last.flatness.toFixed(2))
    strBar.set(last.strength, last.strength.toFixed(2))
    baseRow.textContent = baseline > 0 ? `baselineRms: ${baseline.toFixed(4)}` : 'baselineRms: n/a (detector does not report it yet)'
    stateRow.textContent = `state: ${last.state}`
    markers()
  }

  async function start() {
    startBtn.disabled = true
    status.textContent = ' starting...'
    try {
      const mic = await startMic() // called inside the click handler
      const detector = createBlowDetector(CFG)
      baseline = NaN
      showSettings(mic.trackSettings)
      const loop = startLoop({
        analyser: mic.analyser,
        sampleRate: mic.sampleRate,
        cfg: CFG,
        detector,
        onFrame,
        onHidden: () => stop(),
      })
      session = { mic, loop }
      stopBtn.disabled = false
      status.textContent = ` listening (sampleRate ${mic.sampleRate})`
    } catch (e) {
      startBtn.disabled = false
      status.textContent = ` error: ${e.kind ?? e.name} (${e.message})`
    }
  }
  async function stop() {
    if (!session) return
    const s = session
    session = null
    s.loop.stop()
    await s.mic.stop()
    stopBtn.disabled = true
    startBtn.disabled = false
    status.textContent = ' mic stopped'
  }
  startBtn.addEventListener('click', start)
  stopBtn.addEventListener('click', stop)

  return { onFrame, showSettings, destroy: () => root.remove(), getSession: () => session }
}
