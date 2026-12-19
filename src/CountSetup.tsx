import { useState } from 'react'
import { countIndex, possibleCounts, signed, type CountTarget } from './game/practiceCount'
import { practiceBounds, type ShoeRules } from './game/shoe'

export function CountSetup({ cards, initial, shoe }: { cards: string[]; initial?: CountTarget; shoe: ShoeRules }) {
  const { min, max } = practiceBounds(shoe)
  const [enabled, setEnabled] = useState(!!initial)
  const [remaining, setRemaining] = useState(initial?.remaining ?? Math.max(min, 26 * shoe.deckCount))
  const [requested, setRequested] = useState(initial?.running ?? 0)
  const options = possibleCounts(cards, remaining, shoe)
  const running = options.reduce((closest, n) =>
    Math.abs(n - requested) < Math.abs(closest - requested) ? n : closest, options[0] ?? 0)
  const index = (n: number) => countIndex({ running: n, remaining })
  // Several running counts can map to the same integer true count.
  const indices = Array.from(new Set(options.map(index)))
  function changeTrueCount(value: number) {
    const matches = options.filter((n) => index(n) === value)
    const closest = matches.reduce((a, b) => Math.abs(a) < Math.abs(b) ? a : b)
    setRequested(closest)
  }
  return (
    <div className="count-setup">
      <label className="count-toggle">
        <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
        Set opening Hi-Lo count
      </label>
      {enabled && <>
        <div className="count-inputs">
          <label>Cards left
            <select name="remaining" value={remaining} onChange={(event) => setRemaining(Number(event.target.value))}>
              {Array.from({ length: max - min + 1 }, (_, i) => i + min).map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label>Running count
            <select name="running" required value={running} onChange={(event) => setRequested(Number(event.target.value))}>
              {options.map((n) => <option key={n} value={n}>{signed(n)}</option>)}
            </select>
          </label>
          <label>True count
            <select disabled={!remaining} value={index(running)} onChange={(event) => changeTrueCount(Number(event.target.value))}>
              {remaining ? indices.map((n) => <option key={n} value={n}>{signed(n)}</option>) : <option value="0">N/A</option>}
            </select>
          </label>
        </div>
        <p aria-live="polite">
          {!options.length ? 'Clear the requested future draws or choose more cards left.' : <>
            {remaining ? <>{signed(running)} ÷ ({remaining}/52) = {(running * 52 / remaining).toFixed(2)}. The true count drops the fractional part.</> : 'No cards left. True count is undefined.'}
            {' '}Includes three visible cards and {max - remaining} simulated discards.
          </>}
        </p>
      </>}
    </div>
  )
}
