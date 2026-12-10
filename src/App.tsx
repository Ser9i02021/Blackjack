import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  ArrowUp,
  CircleDollarSign,
  Hand,
  Minus,
  Plus,
  ShieldCheck,
  Split,
} from 'lucide-react'
import {
  availableActions,
  beginHand,
  createGame,
  playAction,
  snapshotGame,
  type CardView,
  type HandView,
  type PlayerAction,
} from './game/blackjack'
import { recommendBasicStrategy, recommendInsurance } from './game/strategy/basicStrategy'
import { compositionNote } from './game/strategy/compositionStrategy'
import { calculateCount, createShoeObservationState, observePublicCards, resetShoeObservation } from './game/strategy/exposedCardLedger'
import { COUNTING_SYSTEMS } from './game/strategy/countingSystems'
import { analyzeObservableActions, effectOfRemoval, insuranceProbability } from './game/strategy/expectedValue'
import { createPublicGameState, publicExposedCards } from './game/strategy/publicGameState'
import { insuranceExplanation } from './game/strategy/explanations'
import { Event } from '@blackjacktrainer/blackjack-simulator'
import type { CountingSystemId, StrategyMode, StrategyRecommendation } from './game/strategy/types'
import './App.css'

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

const suitSymbols: Record<string, string> = {
  c: '♣',
  d: '♦',
  h: '♥',
  s: '♠',
}

function formatMoney(cents: number) {
  return money.format(cents / 100)
}

function PlayingCard({ card, index }: { card: CardView; index: number }) {
  if (!card.faceUp) {
    return (
      <div className="playing-card card-back" aria-label="Face-down card" style={{ '--deal-index': index } as CSSProperties}>
        <div className="card-back-mark">21</div>
      </div>
    )
  }

  const suit = card.suit ?? 's'
  const symbol = suitSymbols[suit] ?? '♠'
  const color = suit === 'h' || suit === 'd' ? 'red' : 'black'
  const displayRank = card.rank === 'T' ? '10' : card.rank

  return (
    <div
      className={`playing-card card-face ${color}`}
      aria-label={`${card.rank} ${symbol}`}
      style={{ '--deal-index': index } as CSSProperties}
    >
      <span className="card-corner card-corner-top">
        <strong>{displayRank}</strong>
        <span>{symbol}</span>
      </span>
      <span className="card-suit-large" aria-hidden="true">{symbol}</span>
      <span className="card-corner card-corner-bottom" aria-hidden="true">
        <strong>{displayRank}</strong>
        <span>{symbol}</span>
      </span>
    </div>
  )
}

function HandCards({ hand }: { hand: HandView }) {
  return (
    <div className={`player-hand ${hand.isFocused ? 'is-focused' : ''}`}>
      <div className="hand-meta">
        <span className="hand-name">{hand.isFocused ? 'YOUR HAND' : 'SPLIT HAND'}</span>
        <span className="hand-wager">{formatMoney(hand.betCents)}</span>
      </div>
      <div className="card-row">
        {hand.cards.map((card, index) => (
          <PlayingCard key={card.id} card={card} index={index} />
        ))}
      </div>
      <div className="hand-scoreline">
        <span className="hand-total">{hand.total}</span>
        {hand.isSoft && <span className="soft-label">SOFT</span>}
        {hand.blackjack && <span className="result-chip win-chip">BLACKJACK</span>}
        {hand.busted && <span className="result-chip loss-chip">BUST</span>}
        {hand.winner && !hand.blackjack && !hand.busted && (
          <span className={`result-chip ${hand.winner === 'player' ? 'win-chip' : hand.winner === 'dealer' ? 'loss-chip' : 'push-chip'}`}>
            {hand.winner === 'player' ? 'WIN' : hand.winner === 'dealer' ? 'LOSS' : 'PUSH'}
          </span>
        )}
      </div>
    </div>
  )
}

function resultText(hands: HandView[]) {
  if (hands.some((hand) => hand.blackjack && hand.winner === 'player')) return 'BLACKJACK'
  const wins = hands.filter((hand) => hand.winner === 'player').length
  const losses = hands.filter((hand) => hand.winner === 'dealer').length
  const pushes = hands.filter((hand) => hand.winner === 'push').length

  if (wins && losses) return `${wins} WIN · ${losses} LOSS`
  if (wins) return 'YOU WIN'
  if (losses) return 'DEALER WINS'
  if (pushes) return 'PUSH'
  return 'ROUND COMPLETE'
}

function App() {
  const [game] = useState(createGame)
  const [revision, setRevision] = useState(0)
  const [betDollars, setBetDollars] = useState(10)
  const [roundNumber, setRoundNumber] = useState(0)
  const [insuranceTaken, setInsuranceTaken] = useState(false)
  const [notice, setNotice] = useState('')
  const [coachEnabled, setCoachEnabled] = useState(() => localStorage.getItem('blackjack-coach-enabled') !== 'false')
  const [strategyMode, setStrategyMode] = useState<StrategyMode>(() => {
    const stored = localStorage.getItem('blackjack-strategy-mode')
    return stored === 'basic' || stored === 'composition' || stored === 'card-counting' || stored === 'mathematical-analysis' || stored === 'classic'
      ? stored
      : 'basic'
  })
  const [showCount, setShowCount] = useState(() => {
    const saved = localStorage.getItem('blackjack-show-count')
    if (saved !== null) return saved === 'true'
    const mode = localStorage.getItem('blackjack-strategy-mode')
    return mode === 'card-counting' || mode === 'mathematical-analysis'
  })
  const [countingSystem, setCountingSystemState] = useState<CountingSystemId>(() => {
    const stored = localStorage.getItem('blackjack-counting-system')
    return stored && stored in COUNTING_SYSTEMS ? stored as CountingSystemId : 'hilo'
  })
  const [expandedCoach, setExpandedCoach] = useState(false)
  const [observationState, setObservationState] = useState(() => createShoeObservationState(52, 52, 1))
  const table = useMemo(() => {
    void revision
    return snapshotGame(game)
  }, [game, revision])
  const actions = availableActions(game)
  const bettingOpen = table.stage === 'betting' || table.stage === 'settled'
  const currentBetCents = betDollars * 100
  const canAffordBet = table.balanceCents >= currentBetCents
  const dealerUpcard = table.dealerCards.find((card) => card.faceUp)
  const publicState = useMemo(() => {
    const state = createPublicGameState(table)
    return {
      ...state,
      exposedCards: observationState.observations.map((card) => ({ id: card.id, rank: card.rank, suit: card.suit })),
    }
  }, [table, observationState])

  useEffect(() => {
    const onShuffle = () => {
      setObservationState((current) => resetShoeObservation(current, 52, 52))
    }
    const onReset = () => {
      setObservationState(createShoeObservationState(52, 52, 1))
    }

    game.on(Event.Shuffle, onShuffle)
    game.on(Event.ResetState, onReset)
    return () => {
      game.removeListener(Event.Shuffle, onShuffle)
      game.removeListener(Event.ResetState, onReset)
    }
  }, [game])

  const countState = useMemo(
    () => calculateCount(observationState, countingSystem),
    [observationState, countingSystem],
  )

  useEffect(() => {
    localStorage.setItem('blackjack-show-count', String(showCount))
  }, [showCount])

  const focusedHand = table.hands[table.focusedHandIndex]
  let recommendation: StrategyRecommendation | null = null
  let insuranceAnalysis: ReturnType<typeof recommendInsurance> | null = null

  if (strategyMode !== 'classic' && focusedHand) {
    recommendation = recommendBasicStrategy(publicState, focusedHand)
  }
  if (table.stage === 'insurance') {
    insuranceAnalysis = recommendInsurance()
  }

  const composition = focusedHand ? compositionNote(focusedHand) : null
  const evAnalysis = useMemo(() => (
    strategyMode === 'mathematical-analysis' && focusedHand
      ? analyzeObservableActions(publicState, focusedHand)
      : null
  ), [strategyMode, publicState, focusedHand])
  const removalEffects = useMemo(() => (
    strategyMode === 'mathematical-analysis' && focusedHand
      ? effectOfRemoval(publicState, focusedHand)
      : []
  ), [strategyMode, publicState, focusedHand])
  const exactInsuranceProbability = table.stage === 'insurance'
    ? insuranceProbability(publicState)
    : null

  function refresh() {
    const refreshedTable = snapshotGame(game)
    const refreshedPublicState = createPublicGameState(refreshedTable)
    setObservationState((current) => observePublicCards(
      current,
      publicExposedCards(refreshedPublicState),
      refreshedTable.cardsRemaining,
    ))
    setRevision((value) => value + 1)
  }

  function dealNextHand() {
    if (!canAffordBet) {
      setNotice('Your balance is below this wager.')
      return
    }

    setNotice('')
    setInsuranceTaken(false)
    setRoundNumber((value) => value + 1)
    beginHand(game, currentBetCents)
    refresh()
  }

  function makeMove(action: PlayerAction) {
    setNotice('')
    if (action === 'insure') setInsuranceTaken(true)
    if (action === 'declineInsurance') setInsuranceTaken(false)
    playAction(game, action)
    refresh()
  }

  function adjustBet(amount: number) {
    setBetDollars((value) => Math.min(500, Math.max(10, value + amount)))
    setNotice('')
  }

  function setMode(mode: StrategyMode) {
    setStrategyMode(mode)
    localStorage.setItem('blackjack-strategy-mode', mode)
    if (mode === 'card-counting' || mode === 'mathematical-analysis') {
      if (localStorage.getItem('blackjack-show-count') === null) setShowCount(true)
    }
  }

  function setCoach(enabled: boolean) {
    setCoachEnabled(enabled)
    localStorage.setItem('blackjack-coach-enabled', String(enabled))
  }

  function setCountingSystem(system: CountingSystemId) {
    setCountingSystemState(system)
    localStorage.setItem('blackjack-counting-system', system)
  }

  return (
    <div className="app-shell" data-revision={revision}>
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">21</div>
          <div>
            <p className="brand-name">BLACKJACK</p>
            <p className="brand-subtitle">THE SINGLE-DECK TABLE</p>
          </div>
        </div>
        <div className="topbar-rule">S17 <span /> 3:2 BLACKJACK <span /> NO JOKERS</div>
        <div className="bankroll-display">
          <CircleDollarSign size={17} strokeWidth={1.8} aria-hidden="true" />
          <div>
            <span>AVAILABLE</span>
            <strong>{formatMoney(table.balanceCents)}</strong>
          </div>
        </div>
      </header>

      <main className="game-layout">
        <aside className="table-rail" aria-label="Table information">
          <div className="rail-block shoe-block">
            <span className="eyebrow">THE SHOE</span>
            <strong className="shoe-count">{table.cardsRemaining}<small> / 52</small></strong>
            <span className="rail-caption">CARDS REMAINING</span>
            <div className="shoe-meter" aria-label={`${table.cardsRemaining} cards remaining`}>
              <span style={{ width: `${(table.cardsRemaining / 52) * 100}%` }} />
            </div>
          </div>

          <div className="rail-divider" />

          <div className="rail-block rules-block">
            <span className="eyebrow">TABLE RULES</span>
            <div className="rule-row"><span>Decks</span><strong>1</strong></div>
            <div className="rule-row"><span>Dealer</span><strong>Stands on 17</strong></div>
            <div className="rule-row"><span>Blackjack</span><strong>3:2</strong></div>
            <div className="rule-row"><span>Insurance</span><strong>2:1</strong></div>
          </div>

          <div className="rail-note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>Practice table. No real-money wagering.</span>
          </div>
        </aside>

        <section className="game-column" aria-label="Blackjack table">
          <div className="round-heading">
            <div>
              <span className="eyebrow">TABLE 01</span>
              <h1>Blackjack</h1>
            </div>
            <div className="round-stamp">
              <span>ROUND</span>
              <strong>{String(Math.max(roundNumber, 1)).padStart(2, '0')}</strong>
            </div>
          </div>

          <div className="felt-board">
            <div className="felt-grain" aria-hidden="true" />
            <section className="dealer-zone" aria-label="Dealer hand">
              <div className="zone-heading">
                <span>DEALER</span>
                <span className="zone-total">
                  {table.dealerTotal ?? (dealerUpcard ? '—' : 'READY')}
                  {table.dealerTotal === null && dealerUpcard && <small>UPCARD</small>}
                </span>
              </div>
              <div className="dealer-cards card-row">
                {table.dealerCards.map((card, index) => (
                  <PlayingCard key={card.id} card={card} index={index} />
                ))}
                {table.dealerCards.length === 0 && <span className="empty-hand">WAITING FOR THE DEAL</span>}
              </div>
              {table.stage === 'settled' && table.dealerBlackjack && <span className="dealer-callout">DEALER BLACKJACK</span>}
              {table.stage === 'settled' && table.dealerBusted && <span className="dealer-callout">DEALER BUSTS</span>}
            </section>

            <div className="table-inscription" aria-hidden="true">
              <span />
              <strong>HOUSE 21</strong>
              <span />
            </div>

            <section className="player-zone" aria-label="Your hand">
              <div className="zone-heading player-zone-heading">
                <span>PLAYER</span>
                <span className="zone-total">
                  {table.hands.length ? table.hands[table.focusedHandIndex]?.total : '—'}
                </span>
              </div>
              <div className={`player-hands ${table.hands.length > 1 ? 'has-splits' : ''}`}>
                {table.hands.map((hand) => <HandCards key={hand.id} hand={hand} />)}
                {table.hands.length === 0 && <span className="empty-hand">PLACE YOUR WAGER</span>}
              </div>
            </section>

            {table.stage === 'settled' && (
              <div className="round-result" role="status">
                <span className="result-spark">✦</span>
                <strong>{resultText(table.hands)}</strong>
                {insuranceTaken && (
                  <small>{table.dealerBlackjack ? 'INSURANCE PAID' : 'INSURANCE LOST'}</small>
                )}
              </div>
            )}
          </div>

          <div className="control-deck">
            {bettingOpen ? (
              <>
                <div className="wager-control">
                  <span className="eyebrow">YOUR WAGER</span>
                  <div className="wager-stepper">
                    <button type="button" className="icon-button" onClick={() => adjustBet(-5)} disabled={betDollars <= 10} aria-label="Decrease wager">
                      <Minus size={16} />
                    </button>
                    <strong>{formatMoney(currentBetCents)}</strong>
                    <button type="button" className="icon-button" onClick={() => adjustBet(5)} disabled={betDollars >= 500} aria-label="Increase wager">
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
                <div className="control-divider" />
                <div className="move-area">
                  {table.stage === 'settled' && (
                    <div className="previous-result">
                      <span className="eyebrow">LAST HAND</span>
                      <strong>{resultText(table.hands)}</strong>
                    </div>
                  )}
                  {notice && <span className="notice-text" role="alert">{notice}</span>}
                  <button type="button" className="primary-action" onClick={dealNextHand} disabled={!canAffordBet}>
                    <span>{table.stage === 'settled' ? 'DEAL NEXT HAND' : 'DEAL'}</span>
                    <ArrowUp size={17} aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : table.stage === 'insurance' ? (
              <>
                <div className="decision-copy">
                  <span className="eyebrow">DEALER SHOWS AN ACE</span>
                  <strong>Insurance?</strong>
                  <small>Side bet {formatMoney(currentBetCents / 2)} · pays 2:1</small>
                </div>
                <div className="decision-actions">
                  {actions.includes('declineInsurance') && (
                    <button type="button" className={`secondary-action ${insuranceAnalysis?.action === 'decline-insurance' && coachEnabled ? 'coach-recommended' : ''}`} onClick={() => makeMove('declineInsurance')}>NO THANKS</button>
                  )}
                  {actions.includes('insure') && (
                    <button type="button" className="primary-action insurance-action" onClick={() => makeMove('insure')}>
                      <ShieldCheck size={16} aria-hidden="true" />
                      <span>TAKE INSURANCE</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="decision-copy active-decision">
                  <span className="eyebrow">YOUR MOVE</span>
                  <strong>{table.hands[table.focusedHandIndex]?.total ?? ''}</strong>
                  <small>{table.hands[table.focusedHandIndex]?.isSoft ? 'SOFT TOTAL' : 'HAND TOTAL'}</small>
                </div>
                <div className="decision-actions play-actions">
                  {actions.includes('hit') && (
                    <button type="button" className={`secondary-action ${coachEnabled && recommendation?.action === 'hit' ? 'coach-recommended' : ''}`} onClick={() => makeMove('hit')}>
                      <ArrowUp size={16} aria-hidden="true" /> HIT
                    </button>
                  )}
                  {actions.includes('stand') && (
                    <button type="button" className={`secondary-action ${coachEnabled && recommendation?.action === 'stand' ? 'coach-recommended' : ''}`} onClick={() => makeMove('stand')}>
                      <Hand size={16} aria-hidden="true" /> STAND
                    </button>
                  )}
                  {actions.includes('double') && (
                    <button type="button" className={`secondary-action ${coachEnabled && recommendation?.action === 'double' ? 'coach-recommended' : ''}`} onClick={() => makeMove('double')}>
                      <CircleDollarSign size={16} aria-hidden="true" /> DOUBLE
                    </button>
                  )}
                  {actions.includes('split') && (
                    <button type="button" className={`secondary-action ${coachEnabled && recommendation?.action === 'split' ? 'coach-recommended' : ''}`} onClick={() => makeMove('split')}>
                      <Split size={16} aria-hidden="true" /> SPLIT
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        <aside className="session-rail" aria-label="Strategy Coach">
          <div className="session-title">
            <span className="eyebrow">STRATEGY COACH</span>
            <label className="coach-toggle">
              <input
                type="checkbox"
                checked={coachEnabled}
                onChange={(event) => setCoach(event.target.checked)}
              />
              <span>{coachEnabled ? 'ON' : 'OFF'}</span>
            </label>
          </div>

          <label className="mode-select">
            <span>Mode</span>
            <select value={strategyMode} onChange={(event) => setMode(event.target.value as StrategyMode)}>
              <option value="classic">Classic</option>
              <option value="basic">Basic Strategy</option>
              <option value="composition">Composition</option>
              <option value="card-counting">Card Counting</option>
              <option value="mathematical-analysis">Mathematical Analysis</option>
            </select>
          </label>

          {(strategyMode === 'card-counting' || strategyMode === 'mathematical-analysis') && (
            <label className="mode-select">
              <span>Counting system</span>
              <select value={countingSystem} onChange={(event) => setCountingSystem(event.target.value as CountingSystemId)}>
                {Object.values(COUNTING_SYSTEMS).map((system) => (
                  <option key={system.id} value={system.id}>{system.name}{system.status === 'reference-only' ? ' (Reference)' : ''}</option>
                ))}
              </select>
            </label>
          )}

          {coachEnabled && strategyMode !== 'classic' && (
            <div className="coach-content">
              {table.stage === 'betting' && (
                <div className="coach-empty">
                  <span>PLACE YOUR WAGER</span>
                  <small>Coach action appears after the deal.</small>
                </div>
              )}

              {table.stage === 'insurance' && insuranceAnalysis && (
                <>
                  <div className="coach-recommendation">
                    <span>Insurance</span>
                    <strong>DECLINE</strong>
                  </div>
                  <p className="coach-concise">{insuranceAnalysis.concise}</p>
                  {exactInsuranceProbability !== null && (
                    <p className="coach-detailed">
                      Exact remaining-deck ten-card probability: {(exactInsuranceProbability * 100).toFixed(2)}%. Break-even is 33.33%.
                    </p>
                  )}
                  <button type="button" className="coach-details" onClick={() => setExpandedCoach((value) => !value)}>
                    {expandedCoach ? 'Hide mathematics' : 'Show mathematics'}
                  </button>
                  {expandedCoach && <p className="coach-detailed">{insuranceExplanation(true).detailed}</p>}
                </>
              )}

              {recommendation && table.stage !== 'insurance' && (
                <>
                  <div className="coach-recommendation">
                    <span>{recommendation.handType}</span>
                    <strong>{recommendation.action.replace('-', ' ').toUpperCase()}</strong>
                  </div>
                  <p className="coach-concise">{recommendation.concise}</p>
                  {strategyMode === 'composition' && composition && (
                    <div className="composition-note">
                      <strong>{composition.title}</strong>
                      <span>{composition.explanation}</span>
                    </div>
                  )}
                  <button type="button" className="coach-details" onClick={() => setExpandedCoach((value) => !value)}>
                    {expandedCoach ? 'Hide details' : 'Why this move'}
                  </button>
                  {expandedCoach && (
                    <p className="coach-detailed">
                      {recommendation.detailed}
                      <br />
                      <small>{recommendation.source}</small>
                    </p>
                  )}
                </>
              )}

              {(strategyMode === 'card-counting' || strategyMode === 'composition' || strategyMode === 'mathematical-analysis') && (
                <div className="count-panel">
                  <div className="count-row"><span>Running count</span><strong>{showCount ? countState.runningCount : '—'}</strong></div>
                  <div className="count-row"><span>True count</span><strong>{showCount ? (countState.trueCount === null ? 'N/A' : countState.trueCount) : '—'}</strong></div>
                  {countState.trueCount === null && showCount && (
                    <p className="coach-detailed">True count is not conventional for this system. It uses key/pivot or side-count methodology instead of a Hi-Lo-style true count.</p>
                  )}
                  <div className="count-row"><span>Cards observed</span><strong>{countState.observedCards}</strong></div>
                  <div className="count-row"><span>Penetration</span><strong>{(countState.deckPenetration * 100).toFixed(1)}%</strong></div>
                  <div className="count-row"><span>System status</span><strong>{COUNTING_SYSTEMS[countingSystem].status === 'implemented' ? 'Implemented' : 'Reference'}</strong></div>
                  <button type="button" className="coach-details" onClick={() => setShowCount((value) => !value)}>
                    {showCount ? 'Hide count' : 'Reveal count'}
                  </button>
                </div>
              )}

              {strategyMode === 'mathematical-analysis' && evAnalysis && (
                <div className="ev-panel">
                  <div className="ev-heading"><span>Exact finite-deck foundation</span><strong>{evAnalysis.recommended.toUpperCase()}</strong></div>
                  {evAnalysis.actions.map((action) => (
                    <div className="ev-row" key={action.action}>
                      <span>{action.action.toUpperCase()}</span>
                      <strong>{(action.ev * 100).toFixed(2)}%</strong>
                      <small>W {(action.distribution.win * 100).toFixed(1)} · L {(action.distribution.lose * 100).toFixed(1)} · P {(action.distribution.push * 100).toFixed(1)}</small>
                    </div>
                  ))}
                  <p className="coach-detailed">{evAnalysis.uncertainty}</p>
                  {removalEffects.length > 0 && (
                    <div className="removal-panel">
                      <span>Effect of removing one rank</span>
                      {removalEffects.map((effect) => (
                        <div className="ev-row" key={effect.rank}>
                          <span>{effect.rank}</span>
                          <strong>{effect.evChange >= 0 ? '+' : ''}{(effect.evChange * 100).toFixed(3)}%</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {strategyMode === 'classic' && coachEnabled && (
            <div className="coach-empty"><span>CLASSIC MODE</span><small>No assistance is displayed.</small></div>
          )}

          <div className="session-stat">
            <span>Wager</span>
            <strong>{formatMoney(table.stage === 'playing' || table.stage === 'insurance' ? currentBetCents : (table.hands[0]?.betCents ?? currentBetCents))}</strong>
          </div>
          <div className="session-stat">
            <span>Hands</span>
            <strong>{roundNumber}</strong>
          </div>
          <div className="session-stat">
            <span>Cards left</span>
            <strong>{table.cardsRemaining}</strong>
          </div>
          <div className="session-note">
            <span className="session-dot" />
            <span>{table.stage === 'playing' ? 'IN PLAY' : table.stage === 'insurance' ? 'INSURANCE OFFERED' : table.stage === 'settled' ? 'HAND SETTLED' : 'TABLE READY'}</span>
          </div>
        </aside>
      </main>

      <footer className="table-footer">
        <span>BLACKJACK PAYS 3:2</span>
        <span>DEALER STANDS ON 17</span>
        <span>INSURANCE PAYS 2:1</span>
      </footer>
    </div>
  )
}

export default App
