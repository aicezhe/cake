// Temporary dev-only panel for the candle (remove in P5).
export function mountCandleDev(candle) {
  const box = document.createElement('div')
  box.className = 'dev-candle'
  box.innerHTML = `
    <label>strength <input type="range" min="0" max="1" step="0.01" value="0"> <output>0.00</output></label>
    <button type="button" data-a="out">extinguish</button>
    <button type="button" data-a="on">relight</button>`
  const range = box.querySelector('input')
  const output = box.querySelector('output')
  range.addEventListener('input', () => {
    output.textContent = Number(range.value).toFixed(2)
    candle.setBlow(Number(range.value))
  })
  box.querySelector('[data-a=out]').addEventListener('click', () => candle.extinguish())
  box.querySelector('[data-a=on]').addEventListener('click', () => candle.relight())
  document.body.append(box)
}
