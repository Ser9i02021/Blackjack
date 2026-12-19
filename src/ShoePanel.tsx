import { useRef, useState } from 'react'
import { Layers, Settings2, X } from 'lucide-react'
import { cutPosition, deckOptions, percent, shoePresets, shuffleAt, validShoe, type ShoeRules } from './game/shoe'
import { signed } from './game/practiceCount'
import type { ShoePenetrationAnalysis } from './game/strategy/tableAnalysis'
import type { CountingResult } from './game/strategy/exposedCardLedger'
import { COUNTING_SYSTEMS } from './game/strategy/countingSystems'
import './shoe.css'

interface PanelProps {
  shoe: ShoeRules
  stats: ShoePenetrationAnalysis
  count: CountingResult
  hidden: boolean
  locked: boolean
  practice: boolean
  onToggle?: () => void
  onApply: (rules: ShoeRules) => string | null
}

function presetIndex(shoe: ShoeRules) {
  return shoePresets.findIndex((p) => p.deckCount === shoe.deckCount && p.penetration === shoe.penetration)
}

export function ShoePanel({ shoe, stats, count, hidden, locked, practice, onToggle, onApply }: PanelProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [preset, setPreset] = useState(presetIndex(shoe))
  const [decks, setDecks] = useState(shoe.deckCount)
  const [cut, setCut] = useState('')
  const [error, setError] = useState('')
  const selected = shoePresets[preset] ?? { deckCount: decks, penetration: Number(cut) / 100 }
  const size = selected.deckCount * 52
  const reached = stats.cardsDealt >= shuffleAt(shoe)
  const progress = percent(stats.penetration)
  const threshold = percent(shoe.penetration)
  const label = shoePresets[presetIndex(shoe)]?.name ?? 'Experimental'
  return (
    <section className="shoe-info" aria-label="Shoe Information">
      <header><Layers size={16} aria-hidden="true" /><h2>Shoe Information</h2></header>
      <button className="shoe-config" type="button" disabled={locked} onClick={() => {
        setPreset(presetIndex(shoe))
        setDecks(shoe.deckCount)
        setCut(String(Number((100 * shoe.penetration).toFixed(2))))
        setError('')
        dialog.current?.showModal()
      }} aria-label="Change shoe" title={locked ? 'Finish the hand or comparison first' : 'Change shoe'}>
        {label} <Settings2 size={15} aria-hidden="true" />
      </button>
      <div className="shoe-total"><b>{stats.cardsRemaining}</b> / {stats.totalCards} <span>cards left</span></div>
      <div className="shoe-track" role="progressbar" aria-label="Current penetration" aria-valuenow={Number((100 * stats.penetration).toFixed(2))}>
        <span style={{ width: progress }} /><i style={{ left: percent(stats.cutCardCardsDealt / stats.totalCards) }} />
      </div>
      <dl>
        <div><dt>Decks</dt><dd>{shoe.deckCount}</dd></div>
        <div><dt>Cards dealt</dt><dd>{stats.cardsDealt}</dd></div>
        <div><dt>Cards observed</dt><dd>{count.observedCards}</dd></div>
        <div><dt>Decks remaining</dt><dd>{count.decksRemaining.toFixed(2)}</dd></div>
        <div><dt>Current penetration</dt><dd>{progress}</dd></div>
        <div><dt>Configured cut</dt><dd>{threshold}</dd></div>
        <div><dt>Cards until cut</dt><dd>{stats.cardsUntilCutCard}</dd></div>
      </dl>
      {reached && <p role="status">{stats.cutCardReached ? 'Cut card reached.' : 'Fewer than four cards left.'}
        {practice ? ' Final round.' : ' New shoe on the next deal.'}</p>}
      <div className="shoe-counts">
        <small>{COUNTING_SYSTEMS[count.system].name}
          {onToggle && <button type="button" onClick={onToggle} aria-label={hidden ? 'Show shoe counts' : 'Hide shoe counts'}>{hidden ? 'Show' : 'Hide'}</button>}
        </small>
        <span>Running count<b>{hidden ? '—' : signed(count.runningCount)}</b></span>
        <span>True count<b>{hidden ? '—' : count.trueCount === null ? 'N/A' : signed(count.trueCount)}</b></span>
      </div>
      <dialog ref={dialog} className="practice-editor shoe-editor" aria-labelledby="shoe-title">
        <form onSubmit={(event) => {
          event.preventDefault()
          if (locked || !validShoe(selected)) return
          const problem = onApply(selected)
          if (problem) return setError(problem)
          dialog.current?.close()
        }} onChange={() => setError('')}>
          <div className="editor-heading">
            <h2 id="shoe-title">Shoe settings</h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}><X size={20} /></button>
          </div>
          <p>{practice ? 'Apply to replay this practice hand in a new shoe. Your regular table stays unchanged.'
            : 'A new shoe resets counts and the sample used for risk analysis. You keep your balance, wager settings and exam progress.'}</p>
          <fieldset>
            <legend>Choose a preset</legend>
            {[...shoePresets, { name: 'Experimental' }].map((option, i) => {
              const index = i === shoePresets.length ? -1 : i
              return <label key={option.name}>
                <input type="radio" name="preset" checked={preset === index} onChange={() => setPreset(index)} />
                {option.name}
                <span>{'deckCount' in option ? option.deckCount + (option.deckCount === 1 ? ' deck · ' : ' decks · ') + percent(option.penetration) : 'Custom'}</span>
              </label>
            })}
          </fieldset>
          {preset === -1 && <div className="editor-fields">
            <label>Number of decks
              <select value={decks} onChange={(event) => setDecks(Number(event.target.value))}>
                {deckOptions.map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
            <label>Penetration (%)
              <input type="number" min="25" max="100" step="0.01" required value={cut} onChange={(event) => setCut(event.target.value)} />
            </label>
          </div>}
          <p aria-live="polite">{validShoe(selected) ? <>Cut after <strong>{cutPosition(size, selected.penetration)} of {size} cards</strong>. Finish the round before shuffling.
            {size - shuffleAt(selected) < 12 && ' Very deep cuts can run out of cards. In that case the engine pushes the hands. A new round needs four cards.'}</> : 'Choose 25% to 100% penetration.'}</p>
          {error && <p role="alert">{error}</p>}
          <button className="primary-action" disabled={locked || !validShoe(selected)} type="submit">Apply shoe</button>
        </form>
      </dialog>
    </section>
  )
}
