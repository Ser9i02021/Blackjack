import { useRef, useState, type FormEvent } from 'react'
import { Check, SlidersHorizontal, X } from 'lucide-react'
import { CountSetup } from './CountSetup'
import { deviationExamples, compositionExamples, countExamples, presets, ruleExamples, ranks, suits, validateDeal, type PracticeDeal } from './game/practice'
import { countIndex, signed } from './game/practiceCount'
import type { ShoeRules } from './game/shoe'
import './practice.css'

export type PracticeSession = { deal: PracticeDeal; load: (deal: PracticeDeal, shoe?: ShoeRules) => void }

const slots = ['First card', 'Dealer upcard', 'Second card', 'Dealer hole card', 'Next draw', 'Following draw']

function CardSelect({ index, initial }: { index: number; initial: string }) {
  return (
    <label>{slots[index]}
      <select defaultValue={initial} name={'card' + index}>
        {index >= 3 && <option value="">Any card</option>}
        {ranks.map((rank) => Object.entries(suits).map(([suit, icon]) => (
          <option key={rank + suit} value={rank + suit}>{rank === 'T' ? '10' : rank} {icon}</option>
        )))}
      </select>
    </label>
  )
}

export function PracticeMenu({ deal, load, shoe }: PracticeSession & { shoe: ShoeRules }) {
  const countPresets = countExamples(shoe)
  const drills = deviationExamples(shoe)
  const examples = [...compositionExamples(shoe), ...ruleExamples]
  const dialog = useRef<HTMLDialogElement>(null)
  const initialCards = deal.cards.map((code, i) => i >= 3 && deal.title !== 'Custom hand' ? '' : code)
  const [cards, setCards] = useState(initialCards)
  const [editId, setEditId] = useState(0)
  const [error, setError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const card = (n: number) => String(data.get('card' + n) ?? '')
    const custom: PracticeDeal = {
      title: 'Custom hand',
      hint: 'Replay restores the same cards, draw order and starting balance.',
      cards: [card(0), card(1), card(2), card(3), card(4), card(5)],
      bankroll: Math.round(Number(data.get('bankroll')) * 100),
      wager: Math.round(Number(data.get('wager')) * 100),
      target: data.has('remaining') ? {
        remaining: Number(data.get('remaining')),
        running: Number(data.get('running')),
      } : undefined,
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
    }
    const problem = validateDeal(custom, shoe)
    if (problem) return setError(problem)
    dialog.current?.close()
    load(custom)
  }
  return (
    <aside className="practice-menu" aria-label="Practice hands">
      <span className="eyebrow">PRACTICE HANDS</span>
      {drills.length>0 && <label className="rule-examples hi-lo-examples">Hi-Lo drills
        <select value={drills.find(example => example.title === deal.title)?.title ?? ''}
          onChange={event => {
            const selected = drills.find(example => example.title === event.target.value)
            if (selected) load(selected)
          }}>
          <option value="" disabled>Compare counts…</option>
          {drills.map(example => <option key={example.title}>{example.title}</option>)}
        </select>
      </label>}
      <div className="preset-list">
        {presets.map((preset) => (
          <button key={preset.title} type="button" aria-pressed={preset.title === deal.title} onClick={() => load(preset)}>
            {preset.title}{preset === deal && <Check size={15} aria-hidden="true" />}
          </button>
        ))}
        {countPresets.map((preset) => (
          <button key={preset.title} type="button" aria-pressed={preset.title === deal.title} onClick={() => load(preset)}>
            {preset.title} {preset.target && <span>TC {signed(countIndex(preset.target))}</span>}
          </button>
        ))}
        <button className="custom-deal" type="button" onClick={() => {
          setError('')
          setCards(initialCards)
          setEditId((v) => v + 1)
          dialog.current?.querySelector('form')?.reset()
          dialog.current?.showModal()
        }}><SlidersHorizontal size={15} aria-hidden="true" />Custom hand</button>
      </div>
      <label className="rule-examples">Rule examples
        <select value={examples.find((example) => example.title === deal.title)?.title ?? ''}
          onChange={(e) => {
            const example = examples.find((item) => item.title === e.target.value)
            if (example) load(example)
          }}>
          <option value="" disabled>Choose a hand…</option>
          {examples.map((example) => <option key={example.title}>{example.title}</option>)}
        </select>
      </label>
      <div className="practice-info">
        <span>Starting balance <b>${(deal.bankroll / 100).toFixed(2)}</b></span>
        <span>Initial wager <b>${(deal.wager / 100).toFixed(2)}</b></span>
        <p><strong>What to check</strong>{deal.hint}</p>
        <small>Practice uses a separate shoe and balance. Your regular game and exam scores stay unchanged.</small>
      </div>
      <dialog ref={dialog} aria-labelledby="practice-title" className="practice-editor">
        <form onSubmit={submit} onChange={(event) => {
          setError('')
          const data = new FormData(event.currentTarget)
          setCards(slots.map((_, i) => String(data.get('card' + i) ?? '')))
        }}>
          <div className="editor-heading">
            <h2 id="practice-title">Custom hand</h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}><X size={20} /></button>
          </div>
          <p>{shoe.deckCount} {shoe.deckCount === 1 ? 'deck' : 'decks'} in play. Each card can appear up to {shoe.deckCount} {shoe.deckCount === 1 ? 'time' : 'times'}.</p>
          <div className="editor-fields">
            {[0, 2, 1, 3, 4, 5].map((index) => <CardSelect key={index} index={index} initial={initialCards[index]} />)}
            <label>Starting balance ($)<input name="bankroll" type="number" required min="10" step="0.01" defaultValue={deal.bankroll / 100} /></label>
            <label>Wager ($)<input name="wager" type="number" required min="10" max="500" step={shoe.casino?.blackjackPayout==='6:5'?'0.10':'0.02'} defaultValue={deal.wager / 100} /></label>
          </div>
          <CountSetup key={editId} shoe={shoe} cards={cards} initial={deal.target} />
          <p>Only exposed cards inform the coach. Select “Any card” for a random draw.</p>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="primary-action">Deal hand</button>
        </form>
      </dialog>
    </aside>
  )
}
