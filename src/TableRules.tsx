import { useRef, useState } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { ruleSummary, standardRules, type CasinoRules } from './game/casinoRules'
import './rules.css'

interface Props {
  rules: CasinoRules
  practice: boolean
  locked: boolean
  onApply: (next: CasinoRules) => string | null
}

const switches = [
  ['doubleAfterSplit', 'Double after split'],
  ['resplitAces', 'Resplit aces'],
  ['lateSurrender', 'Late surrender'],
  ['insurance', 'Offer insurance'],
] as const

export function TableRules({ rules, practice, locked, onApply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(rules)
  const [error, setError] = useState('')
  function update(changes: Partial<CasinoRules>) {
    setDraft({ ...draft, ...changes })
    setError('')
  }
  return (
    <div className="rule-settings">
      <button className="rules-trigger" type="button" aria-label="Table rules" aria-haspopup="dialog"
        disabled={locked} title={locked ? 'Finish the hand or comparison first' : ruleSummary(rules)}
        onClick={() => {
          setDraft(rules)
          setError('')
          dialog.current?.showModal()
        }}>
        <span>Table rules<small>{rules.blackjackPayout} · {rules.hitSoft17 ? 'Hit' : 'Stand'} soft 17</small></span>
        <SlidersHorizontal size={17} aria-hidden="true" />
      </button>
      <dialog ref={dialog} className="practice-editor rules-editor" aria-labelledby="rules-title">
        <form onSubmit={(event) => {
          event.preventDefault()
          if (locked) return
          const problem = onApply(draft)
          if (problem) return setError(problem)
          dialog.current?.close()
        }}>
          <div className="editor-heading">
            <h2 id="rules-title">Table rules</h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}><X size={20} /></button>
          </div>
          <fieldset>
            <legend>Blackjack payout</legend>
            {(['3:2', '6:5'] as const).map((payout) => (
              <label key={payout}>
                <input name="payout" type="radio" value={payout} checked={draft.blackjackPayout === payout}
                  onChange={() => update({ blackjackPayout: payout })} />
                {payout}
              </label>
            ))}
          </fieldset>
          <p>A winning $10 natural earns <b>{draft.blackjackPayout === '3:2' ? '$15' : '$12'}</b> plus your stake back. A winning 21 after a split earns $10.</p>
          <fieldset>
            <legend>Dealer on soft 17 (A + 6)</legend>
            {[false, true].map((hit) => (
              <label key={String(hit)}>
                <input name="soft17" type="radio" checked={draft.hitSoft17 === hit} onChange={() => update({ hitSoft17: hit })} />
                {hit ? 'Hit (H17)' : 'Stand (S17)'}
              </label>
            ))}
          </fieldset>
          <div className="editor-fields">
            <label>Double down
              <select value={draft.doubleRule} onChange={(e) => update({ doubleRule: e.target.value as CasinoRules['doubleRule'] })}>
                <option value="any">Any two cards</option>
                <option value="9-11">Hard 9–11</option>
                <option value="10-11">Hard 10–11</option>
              </select>
            </label>
            <label>Max hands after splits
              <select value={draft.maxSplitHands} onChange={(e) => {
                const maxSplitHands = Number(e.target.value)
                update({ maxSplitHands, resplitAces: maxSplitHands > 2 && draft.resplitAces })
              }}>
                {[2, 3, 4].map((n) => <option value={n} key={n}>{n} hands</option>)}
              </select>
            </label>
          </div>
          <div className="rule-options">
            {switches.map(([key, label]) => (
              <label key={key}>
                <input type="checkbox" checked={draft[key]} disabled={key === 'resplitAces' && draft.maxSplitHands === 2}
                  onChange={(e) => update({ [key]: e.target.checked })} />
                {label}
              </label>
            ))}
          </div>
          <p>Split aces get one card each. {draft.maxSplitHands === 2 && 'Resplitting requires at least three hands. '}
            Late surrender returns half your opening bet after the dealer checks for blackjack. Insurance pays 2:1.</p>
          <div className="rules-note">{practice ? 'Replay these cards with the new rules. Your regular table stays unchanged.'
            : 'Start a new shoe and reset counts and risk history. Keep your balance, wager settings and exam progress.'}</div>
          {error && <p role="alert">{error}</p>}
          <div className="rules-buttons">
            <button type="button" onClick={() => update(standardRules)}>Reset defaults</button>
            <button className="primary-action" type="submit">{practice ? 'Apply & replay' : 'Apply rules'}</button>
          </div>
        </form>
      </dialog>
    </div>
  )
}
