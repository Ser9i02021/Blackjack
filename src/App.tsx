import { SessionPlan, PlanBar, HybridCard } from './SessionPlan'
import { useHybrid } from './useHybrid'
import { observe, progression, reservedStake, settle, type Block, type Plan } from './game/strategy/hybrid'
import { RiskPanel } from './RiskPanel'
import { advance } from './game/simulation/progression'
import { WatchPanel } from './WatchPanel'
import { guestRound, watchCount } from './game/watch'
import { WagerCoach } from './WagerCoach'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowUp,
  CircleDollarSign,
  Hand,
  Minus,
  Plus,
  ShieldCheck,
  RotateCcw,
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
import { recommendBasicStrategy } from './game/strategy/basicStrategy'
import { JointPanel } from './JointCoach'
import { jointAdvice, useJointCoach } from './useJointCoach'
import { calculateCount, createShoeObservationState, observePublicCards, resetShoeObservation } from './game/strategy/exposedCardLedger'
import { COUNTING_SYSTEMS } from './game/strategy/countingSystems'
import {
  limitedAnalysis,
  analyzeCompositionTable,
  analyzeObservableActions,
  compareDealerRules,
  compositionBeforeCurrentDeal,
  effectOfRemoval,
  type CardRank,
  type CompositionEVTable,
  type StartingHandFamily,
} from './game/strategy/expectedValue'
import { analyzeShoePenetration } from './game/strategy/tableAnalysis'
import { createPublicGameState, publicExposedCards } from './game/strategy/publicGameState'
import { InsurancePanel } from './InsurancePanel'
import { preDealContext } from './game/strategy/betContext'
import { DepthPanel } from './DepthPanel'
import { useDepth } from './useDepth'
import { prepareDepth, withDepth } from './game/strategy/countDeviations'
import { analyzeInsuranceOpportunity } from './game/strategy/insuranceAnalysis'
import { calculateBetRecommendation, type BettingPolicy } from './game/strategy/bettingAnalysis'
import {
  analyzeBankrollRisk,
  optimizeKellyFractions,
  type BankrollRiskMetrics,
  type ObservedRoundOutcome,
} from './game/strategy/bankrollRisk'
import {
  createTrainingProgress,
  evaluateTrainingAnswer,
  readTrainingProgress,
  writeTrainingProgress,
  type TrainingProgress,
} from './game/strategy/trainingProgress'
import {
  compareStrategies,
  type StrategyComparisonProgress,
  type StrategyComparisonResult,
} from './game/simulation/strategyComparison'
import { Event } from '@blackjacktrainer/blackjack-simulator'
import type { CountingSystemId, StrategyMode, StrategyRecommendation } from './game/strategy/types'
import './App.css'
import { SessionLauncher, SessionLab } from './SessionLab'
import { PracticeMenu, type PracticeSession } from './PracticeMenu'
import { createPracticeRound, deviationExamples, compositionExamples, countExamples, presets, validateDeal, type PracticeDeal } from './game/practice'
import { shuffleAt, standardShoe, validShoe, type ShoeRules } from './game/shoe'
import { standardRules, validRules } from './game/casinoRules'
import { TableRules } from './TableRules'
import { ShoePanel } from './ShoePanel'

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

const compositionTableUpcards: CardRank[] = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'A']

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

function HandCards({ hand, guest }: { hand: HandView, guest?: boolean }) {
  return (
    <div className={`player-hand ${hand.isFocused ? 'is-focused' : ''}`}>
      <div className="hand-meta">
        <span className="hand-name">{guest ? 'GUEST HAND' : hand.isFocused ? 'YOUR HAND' : 'SPLIT HAND'}</span>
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
            {hand.surrendered ? 'SURRENDER' : hand.winner === 'player' ? 'WIN' : hand.winner === 'dealer' ? 'LOSS' : 'PUSH'}
          </span>
        )}
      </div>
    </div>
  )
}

function resultText(hands: HandView[], guest = false) {
  if (hands[0]?.surrendered) return 'SURRENDERED'
  if (hands.some((hand) => hand.blackjack && hand.winner === 'player')) return 'BLACKJACK'
  const wins = hands.filter((hand) => hand.winner === 'player').length
  const losses = hands.filter((hand) => hand.winner === 'dealer').length
  const pushes = hands.filter((hand) => hand.winner === 'push').length

  if (wins && losses) return `${wins} WIN · ${losses} LOSS`
  if (wins) return guest ? 'GUEST WINS' : 'YOU WIN'
  if (losses) return 'DEALER WINS'
  if (pushes) return 'PUSH'
  return 'ROUND COMPLETE'
}

function trajectoryChartPath(
  points: BankrollRiskMetrics['bankrollTrajectoryCents'],
  key: 'p5' | 'p50' | 'p95',
  minimum: number,
  maximum: number,
): string {
  const left = 28
  const top = 8
  const width = 284
  const height = 108
  const range = maximum - minimum || 1
  const lastRound = points.at(-1)?.round ?? 1
  return points.map((point, index) => {
    const x = left + (lastRound === 0 ? 0 : (point.round / lastRound) * width)
    const y = top + height - ((point[key] - minimum) / range) * height
    return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
  }).join(' ')
}

function BankrollTrajectoryChart({ metrics }: { metrics: BankrollRiskMetrics }) {
  const points = metrics.bankrollTrajectoryCents
  const minimum = Math.min(...points.map((point) => point.p5))
  const maximum = Math.max(...points.map((point) => point.p95))
  const band = [
    trajectoryChartPath(points, 'p95', minimum, maximum),
    trajectoryChartPath([...points].reverse(), 'p5', minimum, maximum).replace(/^M/, 'L'),
    'Z',
  ].join(' ')

  return (
    <figure className="simulation-chart">
      <figcaption>Sampled bankroll trajectory · P5 / P50 / P95</figcaption>
      <svg viewBox="0 0 320 140" role="img" aria-labelledby="trajectory-title trajectory-description">
        <title id="trajectory-title">Empirical bootstrap bankroll trajectory</title>
        <desc id="trajectory-description">
          {metrics.sessionRounds} round paths, sampled from the observed completed-round returns. The shaded band shows the 5th to 95th percentile and the line shows the median. Starting bankroll {formatMoney(points[0].p50)}; final bankroll percentiles {formatMoney(points.at(-1)?.p5 ?? 0)}, {formatMoney(points.at(-1)?.p50 ?? 0)}, and {formatMoney(points.at(-1)?.p95 ?? 0)}.
        </desc>
        <path className="trajectory-band" d={band} />
        <path className="trajectory-line" d={trajectoryChartPath(points, 'p50', minimum, maximum)} />
        <line className="chart-axis" x1="28" y1="116" x2="312" y2="116" />
        <text className="chart-label" x="28" y="133">0</text>
        <text className="chart-label" x="312" y="133" textAnchor="end">{metrics.sessionRounds} rounds</text>
      </svg>
      <div className="chart-summary" aria-label="Trajectory values">
        <span>Start: {formatMoney(points[0].p50)} median</span>
        <span>Finish P5 / P50 / P95: {formatMoney(points.at(-1)?.p5 ?? 0)} / {formatMoney(points.at(-1)?.p50 ?? 0)} / {formatMoney(points.at(-1)?.p95 ?? 0)}</span>
      </div>
      <details className="chart-data">
        <summary>Accessible trajectory data table</summary>
        <div className="chart-table-scroll">
          <table>
            <thead><tr><th scope="col">Round</th><th scope="col">P5 bankroll</th><th scope="col">Median</th><th scope="col">P95 bankroll</th></tr></thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.round}>
                  <th scope="row">{point.round}</th>
                  <td>{formatMoney(point.p5)}</td>
                  <td>{formatMoney(point.p50)}</td>
                  <td>{formatMoney(point.p95)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

function FinalProfitDistributionChart({ metrics }: { metrics: BankrollRiskMetrics }) {
  const bins = metrics.finalProfitDistributionCents
  const maximumCount = Math.max(...bins.map((bin) => bin.pathCount), 1)
  const barWidth = 284 / bins.length

  return (
    <figure className="simulation-chart">
      <figcaption>Simulated session net-profit distribution</figcaption>
      <svg viewBox="0 0 320 140" role="img" aria-labelledby="profit-title profit-description">
        <title id="profit-title">Empirical bootstrap final-profit distribution</title>
        <desc id="profit-description">
          {bins.reduce((sum, bin) => sum + bin.pathCount, 0).toLocaleString()} sampled session outcomes, grouped by final net profit. The chart is a resampling of observed round returns and is not a blackjack strategy simulation.
        </desc>
        {bins.map((bin, index) => {
          const height = (bin.pathCount / maximumCount) * 102
          return (
            <rect
              key={`${bin.lowerBoundCents}-${bin.upperBoundCents}`}
              className="profit-bin"
              x={28 + index * barWidth + 1}
              y={112 - height}
              width={Math.max(1, barWidth - 2)}
              height={height}
            >
              <title>{`${formatMoney(bin.lowerBoundCents)} to ${formatMoney(bin.upperBoundCents)}: ${bin.pathCount} paths`}</title>
            </rect>
          )
        })}
        <line className="chart-axis" x1="28" y1="116" x2="312" y2="116" />
        <text className="chart-label" x="28" y="133">{formatMoney(bins[0]?.lowerBoundCents ?? 0)}</text>
        <text className="chart-label" x="312" y="133" textAnchor="end">{formatMoney(bins.at(-1)?.upperBoundCents ?? 0)}</text>
      </svg>
      <details className="chart-data">
        <summary>Accessible profit-bin counts</summary>
        <div className="chart-table-scroll">
          <table>
            <thead><tr><th scope="col">Net profit range</th><th scope="col">Paths</th></tr></thead>
            <tbody>
              {bins.map((bin) => (
                <tr key={`${bin.lowerBoundCents}-${bin.upperBoundCents}`}>
                  <td>{formatMoney(bin.lowerBoundCents)} – {formatMoney(bin.upperBoundCents)}</td>
                  <td>{bin.pathCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

const shoeKey = 'blackjack-shoe-v1'

function initialShoe(): ShoeRules {
  const params = new URLSearchParams(location.search)
  if (params.has('practice')) {
    const shared = { deckCount: Number(params.get('decks')), penetration: Number(params.get('cut')) }
    if (validShoe(shared)) {
      try {
        const rules: unknown = JSON.parse(params.get('rules') ?? 'null')
        if (validRules(rules)) return { ...shared, casino: rules }
      } catch { /* Older practice links use default rules. */ }
      return shared
    }
  }
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(shoeKey) ?? 'null')
    if (validShoe(stored)) return stored
  } catch { /* Storage is optional for the standalone game. */ }
  return standardShoe
}

function App() {
  if (document.documentElement.hasAttribute('data-session-lab') && !new URLSearchParams(location.search).has('practice')) return <SessionLab />
  return <Game />
}

function Game() {
  const [round, setRound] = useState(() => {
    const shoe = initialShoe()
    const params = new URLSearchParams(location.search)
    const title = params.has('practice') ? params.get('drill') : null
    const sample = title ? deviationExamples(shoe).find(d=>d.title===title) : null
    return { deal: sample ?? presets[0], id: 0, shoe }
  })
  const [memory] = useState(() => {
    const values = new Map<string, string>()
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
    }
  })
  const practice = new URLSearchParams(location.search).has('practice') || document.documentElement.hasAttribute('data-practice')
  if (!practice) {
    let preferences: Pick<Storage, 'getItem' | 'setItem'> = memory
    try { preferences = localStorage } catch { /* Use session memory. */ }
    return <Table initial={round.shoe} preferences={preferences} />
  }

  function load(deal: PracticeDeal, shoe = round.shoe) {
    setRound((previous) => ({ deal, id: previous.id + 1, shoe }))
  }
  return <Table key={round.id} initial={round.shoe} practice={{ deal: round.deal, load }} preferences={memory} />
}

function Table({ practice, preferences, initial }: {
  initial: ShoeRules
  practice?: PracticeSession
  preferences: Pick<Storage, 'getItem' | 'setItem'>
}) {
  const [{ game, history, shoe }, setMachine] = useState(() => ({
    shoe: initial,
    ...(practice ? createPracticeRound(practice.deal, initial) : { game: createGame(undefined, initial), history: [] }),
  }))
  const capacity = shoe.deckCount * 52
  const countPractice = !!practice?.deal.target
  const [revision, setRevision] = useState(0)
  const [betDollars, setBetDollars] = useState(10)
  const [minimumBetDollars, setMinimumBetDollars] = useState(10)
  const [maximumBetDollars, setMaximumBetDollars] = useState(500)
  const [bettingPolicy, setBettingPolicy] = useState<BettingPolicy>('flat')
  const [fixedBankrollPercent, setFixedBankrollPercent] = useState(1)
  const [riskSessionRounds, setRiskSessionRounds] = useState(100)
  const [riskTargetMultiplier, setRiskTargetMultiplier] = useState(2)
  const [assumeRepresentativeSample, setAssumeRepresentativeSample] = useState(false)
  const [observedRoundOutcomes, setObservedRoundOutcomes] = useState<ObservedRoundOutcome[]>([])
  const pendingRound = useRef<{
    startingBankrollCents: number
    initialWagerCents: number
    trackingMartingale: boolean
    insuranceWagerCents: number
  } | null>(null)
  const [block,setBlock]=useState<Block|null>(null)
  const [prefill,setPrefill]=useState(false)
  const [editing,setEditing]=useState(false)
  const [roundNumber, setRoundNumber] = useState(practice ? 1 : 0)
  const [watched,setWatched]=useState(0)
  const [guest,setGuest]=useState('')
  const [watching,setWatching]=useState(false)
  const [insuranceTaken, setInsuranceTaken] = useState(false)
  const [notice, setNotice] = useState('')
  const [trainingLoad] = useState(() => readTrainingProgress(preferences))
  const [trainingProgress, setTrainingProgress] = useState<TrainingProgress>(trainingLoad.progress)
  const [trainingStorageNotice, setTrainingStorageNotice] = useState(trainingLoad.error)
  const [comparisonShoes, setComparisonShoes] = useState(100)
  const [comparisonSeed, setComparisonSeed] = useState(20261215)
  const [comparisonResult, setComparisonResult] = useState<StrategyComparisonResult | null>(null)
  const [comparisonProgress, setComparisonProgress] = useState<StrategyComparisonProgress | null>(null)
  const [comparisonRunning, setComparisonRunning] = useState(false)
  const [comparisonError, setComparisonError] = useState<string | null>(null)
  const [examFeedback, setExamFeedback] = useState<{
    selectedAction: PlayerAction
    expectedAction: PlayerAction | null
    correct: boolean | null
    scored: boolean
  } | null>(null)
  const [coachEnabled, setCoachEnabled] = useState(() => preferences.getItem('blackjack-coach-enabled') !== 'false')
  const [strategyMode, setStrategyMode] = useState<StrategyMode>(() => {
    const stored = preferences.getItem('blackjack-strategy-mode')
    if (practice?.deal.hiLoDrill || stored === 'hi-lo-deviations') return 'hi-lo-deviations'
    if (countPractice && stored !== 'mathematical-analysis' && stored !== 'composition') return 'card-counting'
    return stored === 'basic' || stored === 'composition' || stored === 'card-counting' || stored === 'mathematical-analysis' || stored === 'classic' || stored === 'exam'
      ? stored
      : 'basic'
  })
  const [showCount, setShowCount] = useState(() => {
    if (countPractice) return true
    const saved = preferences.getItem('blackjack-show-count')
    if (saved !== null) return saved === 'true'
    return true
  })
  const [countingSystem, setCountingSystemState] = useState<CountingSystemId>(() => {
    if (countPractice) return 'hilo'
    const stored = preferences.getItem('blackjack-counting-system')
    return stored && stored in COUNTING_SYSTEMS ? stored as CountingSystemId : 'hilo'
  })
  const [expandedCoach, setExpandedCoach] = useState(false)
  const [compositionTableUpcard, setCompositionTableUpcard] = useState<CardRank | null>(null)
  const [compositionTableResult, setCompositionTableResult] = useState<{
    key: string
    table: CompositionEVTable
  } | null>(null)
  const [observationState, setObservationState] = useState(() => {
    const empty = createShoeObservationState(capacity, capacity, 1)
    if (!practice) return empty
    const initial = createPublicGameState(snapshotGame(game))
    return observePublicCards(empty, [...history, ...publicExposedCards(initial)], initial.cardsRemaining)
  })
  const table = useMemo(() => {
    void revision
    return snapshotGame(game)
  }, [game, revision])
  const actions = useMemo(() => { void revision; return availableActions(game) }, [game, revision])
  const bettingOpen = table.stage === 'betting' || table.stage === 'settled'
  const depthMode = strategyMode === 'hi-lo-deviations'
  const effectiveSystem = depthMode ? 'hilo' : countingSystem
  const countState = useMemo(
    () => calculateCount(observationState, effectiveSystem),
    [observationState, effectiveSystem],
  )

  const watchLedger=useMemo(()=>effectiveSystem==='hilo'?countState:calculateCount(observationState,'hilo'),
    [effectiveSystem,countState,observationState])
  const rules = shoe.casino ?? standardRules
  const chipStep=rules.blackjackPayout==='6:5'?10:2
  const hasBetPanel=depthMode||strategyMode==='card-counting'||strategyMode==='mathematical-analysis'
  const context=bettingOpen&&!practice&&hasBetPanel?preDealContext(shoe,countState,table.cardsRemaining,showCount):null
  const rampReady=depthMode&&context?.payout==='3:2'
  const activeBettingPolicy = hasBetPanel && bettingPolicy==='fixed-fraction' ? 'fixed-fraction'
    : bettingPolicy==='count-ramp' && rampReady && coachEnabled ? 'count-ramp' : 'flat'
  const bettingRecommendation = useMemo(() => calculateBetRecommendation({
    policy: activeBettingPolicy, context, increment:chipStep,
    bankrollCents: table.balanceCents,
    baseWagerCents: betDollars * 100,
    minimumWagerCents: minimumBetDollars * 100,
    maximumWagerCents: maximumBetDollars * 100,
    fixedBankrollFraction: fixedBankrollPercent / 100,
  }), [
    activeBettingPolicy, context, chipStep,
    betDollars,
    minimumBetDollars,
    maximumBetDollars,
    fixedBankrollPercent,
    table.balanceCents,
  ])
  const [compareMart,setCompareMart]=useState(false)
  const remaining=block?block.rounds-block.done:0
  const reserve=block?.down==='reserve'
  const [sequence,setSequence]=useState({next:0,message:''})
  const riskPending=sequence.next || minimumBetDollars*100
  const riskNext=reserve?reservedStake(riskPending,table.balanceCents,minimumBetDollars*100,remaining):riskPending
  const [oneTime,setOneTime] = useState<number|null>(null)
  const [preview,setPreview] = useState(false)
  const prior = useMemo(() => {
    const ledger = observePublicCards(createShoeObservationState(capacity,capacity),history,capacity-history.length)
    return { observedCards:ledger.observations.length, exposedFrequencies:ledger.exposedFrequencies }
  },[capacity,history])
  const coached=coachEnabled && strategyMode!=='classic' && strategyMode!=='exam'
  const needsSetup=!practice && bettingOpen && (!block || block.done>=block.rounds || table.balanceCents<minimumBetDollars*100)
  const promptPlan=needsSetup||editing
  const quote=useHybrid(block,!practice&&coached&&bettingOpen&&!watching&&!promptPlan,
    showCount,shoe,table.balanceCents,minimumBetDollars*100,maximumBetDollars*100,table.cardsRemaining,countState)
  function startPlan(plan:Plan,start:number){
    if(!bettingOpen||practice)return
    const reset=table.balanceCents<minimumBetDollars*100||!block
    if(reset && (block||table.balanceCents!==start)){
      setMachine({game:createGame(start,shoe),history:[],shoe})
      setObservationState(createShoeObservationState(capacity,capacity))
      setWatched(0)
      setRoundNumber(0)
      setGuest('')
      setInsuranceTaken(false)
      setObservedRoundOutcomes([])
      setComparisonResult(null)
    }
    const done=editing&&block?block.done:0
    setBlock({...plan,rounds:done+plan.rounds,done,observed:editing?block?.observed:0,start:editing&&block?block.start:start,
      next:minimumBetDollars*100,serial:(block?.serial??0)+1})
    setWatching(false)
    setEditing(false)
    if(!editing)setPrefill(false)
    setOneTime(null)
    setSequence({next:0,message:''})
    setNotice('')
  }
  const following=prefill && !!quote && oneTime===null
  const currentBetCents = oneTime ?? (following?quote.amount:bettingRecommendation.suggestedWagerCents) ?? 0
  const canAffordBet = !watching && !promptPlan && !(following && quote.loading) && (oneTime!==null || bettingRecommendation.status==='recommended') &&
    currentBetCents>=minimumBetDollars*100 && currentBetCents<=Math.min(table.balanceCents,maximumBetDollars*100)
  const activeBetCents = table.hands[0]?.betCents ?? currentBetCents
  const projectedWagerFraction=fixedBankrollPercent/100
  const riskRuinThresholdCents = Math.max(
    minimumBetDollars * 100,
    activeBettingPolicy === 'flat' ? Math.max(minimumBetDollars * 100, currentBetCents) : 0,
  )
  const dealerUpcard = table.dealerCards.find((card) => card.faceUp)
  const publicState = useMemo(() => {
    const state = createPublicGameState(table)
    return {
      ...state,
      exposedCards: observationState.observations.map((card) => ({ id: card.id, rank: card.rank, suit: card.suit })),
    }
  }, [table, observationState])
  const activeTableUpcard = compositionTableUpcard ?? publicState.dealerUpcard?.rank ?? null
  const compositionTableKey = `${activeTableUpcard ?? 'none'}|${JSON.stringify(publicState.rules)}|${compositionBeforeCurrentDeal(publicState).join(',')}`

  useEffect(() => {
    const onShuffle = () => {
      setObservationState((current) => resetShoeObservation(current, capacity, capacity))
    }
    const onReset = () => {
      setObservationState(createShoeObservationState(capacity, capacity, 1))
    }

    game.on(Event.Shuffle, onShuffle)
    game.on(Event.ResetState, onReset)
    return () => {
      game.removeListener(Event.Shuffle, onShuffle)
      game.removeListener(Event.ResetState, onReset)
    }
  }, [game, capacity])

  useEffect(() => {
    preferences.setItem('blackjack-show-count', String(showCount))
  }, [showCount, preferences])

  const focusedHand = table.hands[table.focusedHandIndex]
  const playingHand = table.stage === 'playing' ? focusedHand : undefined
  const insuranceAnalysis = table.stage === 'insurance'
    ? analyzeInsuranceOpportunity(publicState, focusedHand ?? null)
    : null
  const depthInput = useMemo(() => {
    const hand = publicState.hands[publicState.focusedHandIndex] ?? publicState.hands[0]
    if (bettingOpen || !coachEnabled || !depthMode || !showCount || !hand) return null
    return prepareDepth(publicState, countState, hand, actions.map(move => move === 'declineInsurance' ? 'decline-insurance' : move))
  }, [bettingOpen, coachEnabled, depthMode, showCount, publicState, countState, actions])
  const depth = useDepth(depthInput)
  const depthPending = depthInput && depth===undefined
  const exactInsuranceVisible = strategyMode==='composition' || strategyMode==='mathematical-analysis' || (strategyMode==='card-counting'&&showCount)
  const sideEV=depth?.insurance?depth.rows.find(r=>r.action==='insure')?.ev:undefined
  const insuranceP=sideEV!==undefined?(1+2*sideEV)/3:exactInsuranceVisible?insuranceAnalysis?.tenCardProbability:undefined
  const insuranceUnaffordable = !actions.includes('insure')
  const insuranceRecommendedAction = depthPending ? null : depth?.insurance ? depth.rows[0].action : exactInsuranceVisible && !insuranceUnaffordable
    ? insuranceAnalysis?.action ?? 'decline-insurance'
    : 'decline-insurance'
  const usePracticeEV = countPractice && table.cardsRemaining > 0 && coachEnabled && (strategyMode === 'mathematical-analysis' || strategyMode === 'card-counting')
  let recommendation: StrategyRecommendation | null = null

  if (strategyMode !== 'classic' && playingHand) {
    recommendation = recommendBasicStrategy(publicState, playingHand)
  }
  if (playingHand && table.cardsRemaining === 0) recommendation = null
  const wantsEV = coachEnabled && (strategyMode === 'composition' || usePracticeEV || strategyMode === 'mathematical-analysis')
  const canAnalyze = wantsEV && !!playingHand && table.cardsRemaining >= 10
  const joint = useJointCoach(canAnalyze ? publicState : null)
  const pending = canAnalyze && joint === undefined
  const basicMove = recommendation?.action
  if (depth && recommendation) recommendation = withDepth(recommendation, depth)
  if (pending || depthPending) recommendation = null
  if (joint && recommendation) recommendation = jointAdvice(recommendation, joint, publicState)

  // Traditional outcome probabilities and sensitivity tables describe a
  // single hand. Never compare them to the net of a split round.
  const compareRules = strategyMode === 'mathematical-analysis' && !!joint &&
    table.hands.length === 1 && !actions.includes('split')
  const evAnalysis = useMemo(() => (
    compareRules && playingHand
      ? limitedAnalysis(() => analyzeObservableActions(publicState, playingHand))
      : null
  ), [compareRules, publicState, playingHand])
  const dealerRuleComparison = useMemo(() => (
    compareRules && playingHand
      ? limitedAnalysis(() => compareDealerRules(publicState, playingHand)) ?? []
      : []
  ), [compareRules, publicState, playingHand])
  const shoePenetration = analyzeShoePenetration(
    publicState.rules.deckCount,
    table.cardsRemaining,
    publicState.rules.shufflePenetration,
  )
  const removalEffects = useMemo(() => (
    compareRules && playingHand
      ? limitedAnalysis(() => effectOfRemoval(publicState, playingHand)) ?? []
      : []
  ), [compareRules, publicState, playingHand])
  function calculateCompositionTable(family: StartingHandFamily) {
    if (!activeTableUpcard) return
    const result = limitedAnalysis(() => analyzeCompositionTable(
      compositionBeforeCurrentDeal(publicState), publicState, family, activeTableUpcard,
    ), 180_000)
    if (result) setCompositionTableResult({ key: compositionTableKey, table: result })
  }
  const bankrollRisk = useMemo(() => analyzeBankrollRisk({
    observedRoundOutcomes,
    startingBankrollCents: table.balanceCents,
    minimumWagerCents: minimumBetDollars * 100,
    maximumWagerCents: maximumBetDollars * 100,
    wagerSizingMethod: activeBettingPolicy==='fixed-fraction'?'fixed-fraction':'flat',
    wagerIncrement:chipStep,
    flatWagerCents: Math.max(minimumBetDollars * 100, currentBetCents),
    wagerFraction: projectedWagerFraction,
    sessionRounds: riskSessionRounds,
    simulationPaths: 2000,
    targetMultiplier: riskTargetMultiplier,
    seed: 20261210,
    assumeRepresentativeStationarySample: assumeRepresentativeSample,
  }), [
    observedRoundOutcomes,
    table.balanceCents,
    minimumBetDollars,
    maximumBetDollars,
    activeBettingPolicy,
    currentBetCents,
    projectedWagerFraction,chipStep,
    riskSessionRounds,
    riskTargetMultiplier,
    assumeRepresentativeSample,
  ])
  const observedSampleKelly = useMemo(
    () => assumeRepresentativeSample
      ? optimizeKellyFractions(observedRoundOutcomes.map((outcome) => outcome.netProfitCents / outcome.openingWagerCents))
      : null,
    [assumeRepresentativeSample, observedRoundOutcomes],
  )

  function refresh() {
    const refreshedTable = snapshotGame(game)
    const refreshedPublicState = createPublicGameState(refreshedTable)
    setObservationState((current) => observePublicCards(
      current,
      publicExposedCards(refreshedPublicState),
      refreshedTable.cardsRemaining,
    ))
    if (pendingRound.current && refreshedTable.stage === 'settled') {
      const { startingBankrollCents, initialWagerCents, insuranceWagerCents } = pendingRound.current
      if (initialWagerCents <= 0) throw new Error('Cannot record a completed round without its initial wager.')
      const netProfitCents = refreshedTable.balanceCents - startingBankrollCents
      const totalWageredCents = refreshedTable.hands.reduce((sum, hand) => sum + hand.betCents, 0) + insuranceWagerCents
      const tracked=pendingRound.current.trackingMartingale
      setBlock(p=>p?settle(p,netProfitCents,initialWagerCents,tracked,refreshedTable.balanceCents,
        minimumBetDollars*100,maximumBetDollars*100):p)
      if(compareMart){
        const low=minimumBetDollars*100, high=maximumBetDollars*100
        const follows=initialWagerCents===riskNext
        const next=follows?advance(riskNext,netProfitCents,refreshedTable.balanceCents,low,high):low
        const message=!follows?'Different stake. Sequence reset.':
          netProfitCents<0 && next===low?'Next doubled stake blocked by the table limit or balance. Sequence reset.':
          netProfitCents<0?'Net loss. The simulation now tests twice the previous stake.':
          netProfitCents===0?'Push. Stake unchanged.':'Net win. Sequence reset.'
        setSequence({next,message})
      }
      setObservedRoundOutcomes((current) => [
        ...current,
        { netProfitCents, openingWagerCents: initialWagerCents, totalWageredCents },
      ].slice(-5000))
      pendingRound.current = null
    }
    setRevision((value) => value + 1)
  }

  function observeRound(){
    if(practice||promptPlan||!bettingOpen||pendingRound.current||comparisonRunning)return
    setNotice('')
    setInsuranceTaken(false)
    setOneTime(null)
    setGuest(guestRound(game,minimumBetDollars*100))
    setWatched(value=>value+1)
    setBlock(p=>p?observe(p):p)
    if(remaining<=1)setWatching(false)
    refresh()
  }

  function dealNextHand() {
    if(watching||promptPlan||practice||pendingRound.current||!bettingOpen)return
    setWatching(false)
    if (!canAffordBet) {
      setNotice(bettingRecommendation.explanation)
      return
    }

    setNotice('')
    setInsuranceTaken(false)
    setOneTime(null)
    setGuest('')
    setRoundNumber((value) => value + 1)
    pendingRound.current = {
      startingBankrollCents: table.balanceCents,
      trackingMartingale: !!quote && progression(quote.rule) && quote.amount===currentBetCents,
      initialWagerCents: currentBetCents,
      insuranceWagerCents: 0,
    }
    beginHand(game, currentBetCents)
    refresh()
  }

  function makeMove(action: PlayerAction) {
    setNotice('')
    if (strategyMode === 'exam' && (table.stage === 'insurance' || table.stage === 'playing')) {
      const expectedAction = table.stage === 'insurance' ? 'decline-insurance' : recommendation?.action ?? null
      const answer = evaluateTrainingAnswer(trainingProgress, action, expectedAction, actions)
      setExamFeedback({
        selectedAction: action,
        expectedAction: answer.expectedAction,
        correct: answer.correct,
        scored: answer.scored,
      })
      if (answer.scored) {
        setTrainingProgress(answer.progress)
        setTrainingStorageNotice(writeTrainingProgress(preferences, answer.progress))
      }
    }
    if (action === 'insure' || action === 'declineInsurance') {
      const round = pendingRound.current
      if (!round && !practice) throw new Error('An insurance decision was made without an active round.')
      if (round) pendingRound.current = {
        ...round,
        insuranceWagerCents: action === 'insure' ? round.initialWagerCents / 2 : 0,
      }
      setInsuranceTaken(action === 'insure')
    }
    playAction(game, action)
    refresh()
  }

  function resetTrainingProgress() {
    const emptyProgress = createTrainingProgress()
    setTrainingProgress(emptyProgress)
    setExamFeedback(null)
    setTrainingStorageNotice(writeTrainingProgress(preferences, emptyProgress))
  }

  async function runStrategyComparison() {
    setComparisonRunning(true)
    setComparisonError(null)
    setComparisonResult(null)
    setComparisonProgress({ completedShoes: 0, totalShoes: comparisonShoes })
    try {
      const result = await compareStrategies({
        seed: comparisonSeed,
        shoe,
        shoes: comparisonShoes,
        openingWagerCents: Math.max(minimumBetDollars*100,currentBetCents),
      }, setComparisonProgress)
      setComparisonResult(result)
    } catch (error) {
      setComparisonError(error instanceof Error ? error.message : 'Strategy comparison failed.')
    } finally {
      setComparisonRunning(false)
    }
  }

  function adjustBet(amount: number) {
    setOneTime(null)
    setBetDollars((value) => Math.min(maximumBetDollars, Math.max(minimumBetDollars, value + amount)))
    setNotice('')
  }

  function changeMinimumBet(value: string) {
    setOneTime(null)
    const parsed = Math.round(Number(value))
    if (!Number.isFinite(parsed)) return
    const nextMinimum = Math.min(maximumBetDollars, Math.max(10, Math.min(500, parsed)))
    setSequence({next:0,message:''})
    setBlock(p=>p?{...p,next:nextMinimum*100,serial:p.serial+1}:p)
    setMinimumBetDollars(nextMinimum)
    setBetDollars((current) => Math.max(nextMinimum, current))
  }

  function changeMaximumBet(value: string) {
    setOneTime(null)
    const parsed = Math.round(Number(value))
    if (!Number.isFinite(parsed)) return
    const nextMaximum = Math.max(minimumBetDollars, Math.min(500, Math.max(10, parsed)))
    setSequence({next:0,message:''})
    setBlock(p=>p?{...p,next:minimumBetDollars*100,serial:p.serial+1}:p)
    setMaximumBetDollars(nextMaximum)
    setBetDollars((current) => Math.min(nextMaximum, current))
  }

  function setMode(mode: StrategyMode) {
    setOneTime(null)
    if (bettingPolicy==='count-ramp') setBettingPolicy('flat')
    setStrategyMode(mode)
    preferences.setItem('blackjack-strategy-mode', mode)
    if (mode === 'card-counting' || mode === 'mathematical-analysis') {
      if (preferences.getItem('blackjack-show-count') === null) setShowCount(true)
    }
  }

  function toggleCount(){
    setOneTime(null)
    if(bettingPolicy==='count-ramp')setBettingPolicy('flat')
    setShowCount(value=>!value)
  }

  function setCoach(enabled: boolean) {
    setOneTime(null)
    if(!enabled&&bettingPolicy==='count-ramp')setBettingPolicy('flat')
    setWatching(false)
    setCoachEnabled(enabled)
    preferences.setItem('blackjack-coach-enabled', String(enabled))
  }

  function setCountingSystem(system: CountingSystemId) {
    setOneTime(null)
    setCountingSystemState(system)
    preferences.setItem('blackjack-counting-system', system)
  }

  function changeShoe(next: ShoeRules) {
    if (practice) {
      const deal = [...deviationExamples(next), ...compositionExamples(next), ...countExamples(next)].find((example) => example.title === practice.deal.title) ?? practice.deal
      const problem = validateDeal(deal, next)
      if (problem) return problem + ' Select a practice preset first or edit your custom hand.'
      practice.load(deal, next)
    } else {
      if (!bettingOpen || comparisonRunning) return 'Finish the hand or comparison first.'
      setOneTime(null)
      const total = next.deckCount * 52
      if(bettingPolicy==='count-ramp')setBettingPolicy('flat')
      setWatching(false)
      setGuest('')
      setSequence({next:0,message:''})
      setBlock(p=>p?{...p,next:minimumBetDollars*100,serial:p.serial+1}:p)
      setWatched(0)
      setRoundNumber(0)
      setMachine({ game: createGame(table.balanceCents, next), history: [], shoe: next })
      setObservationState((state) => resetShoeObservation(state, total, total))
      setCompositionTableResult(null)
      setComparisonResult(null)
      setObservedRoundOutcomes([])
      setInsuranceTaken(false)
      setExamFeedback(null)
      setNotice('')
      preferences.setItem(shoeKey, JSON.stringify(next))
    }
    return null
  }

  const countVisible = showCount && coachEnabled && strategyMode !== 'exam' && strategyMode !== 'classic'
  const locked = !practice && (!bettingOpen || comparisonRunning || watching)
  const shoePanel = <>
    <ShoePanel shoe={shoe} stats={shoePenetration} count={countState} hidden={!countVisible}
    onToggle={coachEnabled && strategyMode !== 'classic' && strategyMode !== 'exam' ? toggleCount : undefined}
    locked={locked} practice={!!practice} onApply={(next) => changeShoe({ ...next, casino: rules })} />
    <TableRules rules={rules} practice={!!practice} locked={locked} onApply={(casino) => changeShoe({ ...shoe, casino })} />
  </>

  return (
    <div className={practice ? 'app-shell practice-table' : 'app-shell'} data-revision={revision}>
      {promptPlan&&<SessionPlan prior={block} bank={table.balanceCents} min={minimumBetDollars*100} max={maximumBetDollars*100}
        submit={startPlan} cancel={editing?()=>setEditing(false):undefined}
        practiceURL={`?practice&decks=${shoe.deckCount}&cut=${shoe.penetration}&rules=${encodeURIComponent(JSON.stringify(rules))}`}/>}
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">21</div>
          <div>
            <p className="brand-name">BLACKJACK</p>
            <p className="brand-subtitle">{shoe.deckCount}-DECK TABLE</p>
          </div>
        </div>
        <div className="topbar-rule">{rules.hitSoft17 ? 'H17' : 'S17'} <span /> {rules.blackjackPayout} BLACKJACK <span /> NO JOKERS</div>
        <div className="bankroll-display">
          <CircleDollarSign size={17} strokeWidth={1.8} aria-hidden="true" />
          <div>
            <span>AVAILABLE</span>
            <strong>{formatMoney(table.balanceCents)}</strong>
          </div>
        </div>
      </header>

      <main className="game-layout">
        {practice ? (
          <div className="shoe-sidebar">
            {shoePanel}
            <PracticeMenu {...practice} shoe={shoe} />
          </div>
        ) : (
        <aside className="table-rail" aria-label="Table information">
          {shoePanel}

          <div className="rail-note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>Practice table. No real-money wagering.</span>
          </div>
        </aside>
        )}

        <section className="game-column" aria-label="Blackjack table">
          <div className="round-heading">
            <div>
              <span className="eyebrow">{practice ? 'PRACTICE TABLE' : 'TABLE 01'}</span>
              <h1>{practice ? practice.deal.title : 'Blackjack'}</h1>
            </div>
            {practice ? (
              <button type="button" className="practice-link" onClick={() => practice.load(practice.deal)}>
                <RotateCcw size={14} aria-hidden="true" /> Replay
              </button>
            ) : (
              <a className="practice-link" href={`?practice&decks=${shoe.deckCount}&cut=${shoe.penetration}&rules=${encodeURIComponent(JSON.stringify(rules))}`} target="_blank" rel="noopener">Practice hands ↗</a>
            )}
            {!practice && <div className="round-stamp">
              <span>ROUND</span>
              <strong>{String(Math.max(roundNumber+watched, 1)).padStart(2, '0')}</strong>
            </div>}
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

            <section className="player-zone" aria-label={guest?"Guest hand":"Your hand"}>
              <div className="zone-heading player-zone-heading">
                <span>{guest?'GUEST PLAYER':'PLAYER'}</span>
                <span className="zone-total">
                  {table.hands.length ? table.hands[table.focusedHandIndex]?.total : '—'}
                </span>
              </div>
              <div className={`player-hands ${table.hands.length > 1 ? 'has-splits' : ''}`}>
                {table.hands.map((hand) => <HandCards key={hand.id} hand={hand} guest={!!guest} />)}
                {table.hands.length === 0 && <span className="empty-hand">PLACE YOUR WAGER</span>}
              </div>
            </section>

            {table.stage === 'settled' && (
              <div className="round-result bc-result" role="status">
                {!guest && <span className="result-spark">✦</span>}
                <strong>{resultText(table.hands, !!guest)}</strong>
                {guest && <small>YOU SAT OUT · $0.00</small>}
                {!guest && table.hands[0]?.surrendered && <small>{formatMoney(activeBetCents / 2)} RETURNED</small>}
                {insuranceTaken && (
                  <small>{table.dealerBlackjack ? 'INSURANCE PAID' : 'INSURANCE LOST'}</small>
                )}
              </div>
            )}
          </div>

          <div className="control-deck">
            {practice && bettingOpen ? (
              <>
                <strong>Hand complete</strong>
                <button className="primary-action" type="button" onClick={() => practice.load(practice.deal)}>
                  <RotateCcw size={16} aria-hidden="true" /> Replay hand
                </button>
              </>
            ) : bettingOpen ? (
              <>
                <div className="wager-control">
                  <span className="eyebrow">{following?'COACH WAGER':oneTime===null?'YOUR WAGER':'ONE-TIME WAGER'}</span>
                  <div className="wager-stepper">
                    <button type="button" className="icon-button" onClick={() => adjustBet(-5)} disabled={following || oneTime!==null || activeBettingPolicy !== 'flat' || betDollars <= minimumBetDollars} aria-label="Decrease wager">
                      <Minus size={16} />
                    </button>
                    <strong>{following&&quote.loading?'…':formatMoney(currentBetCents)}</strong>
                    <button type="button" className="icon-button" onClick={() => adjustBet(5)} disabled={following || oneTime!==null || activeBettingPolicy !== 'flat' || betDollars >= maximumBetDollars} aria-label="Increase wager">
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
                <div className="control-divider" />
                <div className="move-area">
                  {table.stage === 'settled' && (
                    <div className="previous-result">
                      <span className="eyebrow">{guest?'GUEST RESULT':'LAST HAND'}</span>
                      <strong>{resultText(table.hands, !!guest)}</strong>
                    </div>
                  )}
                  {notice && <span className="notice-text" role="alert">{notice}</span>}
                  <button type="button" className="primary-action" onClick={following&&quote.rule==='watch'?observeRound:dealNextHand}
                    disabled={following&&quote.rule==='watch'?locked||quote.loading:!canAffordBet}>
                    <span>{following&&quote.rule==='watch'?'SIT OUT':table.stage === 'settled' ? 'DEAL NEXT HAND' : 'DEAL'}</span>
                    <ArrowUp size={17} aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : table.stage === 'insurance' ? (
              <>
                <div className="decision-copy">
                  <span className="eyebrow">DEALER SHOWS AN ACE</span>
                  <strong>Insurance?</strong>
                  <small>Side bet {formatMoney(activeBetCents / 2)} · pays 2:1</small>
                </div>
                <div className="decision-actions">
                  {actions.includes('declineInsurance') && (
                    <button type="button" className={`secondary-action ${insuranceRecommendedAction === 'decline-insurance' && coachEnabled && strategyMode !== 'classic' && strategyMode !== 'exam' ? 'coach-recommended' : ''}`} onClick={() => makeMove('declineInsurance')}>NO THANKS</button>
                  )}
                  {actions.includes('insure') && (
                    <button type="button" className={`primary-action insurance-action ${insuranceRecommendedAction === 'insure' && coachEnabled && strategyMode !== 'classic' && strategyMode !== 'exam' ? 'coach-recommended' : ''}`} onClick={() => makeMove('insure')}>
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
                    <button type="button" className={`secondary-action ${coachEnabled && strategyMode !== 'exam' && recommendation?.action === 'hit' ? 'coach-recommended' : ''}`} onClick={() => makeMove('hit')}>
                      <ArrowUp size={16} aria-hidden="true" /> HIT
                    </button>
                  )}
                  {actions.includes('stand') && (
                    <button type="button" className={`secondary-action ${coachEnabled && strategyMode !== 'exam' && recommendation?.action === 'stand' ? 'coach-recommended' : ''}`} onClick={() => makeMove('stand')}>
                      <Hand size={16} aria-hidden="true" /> STAND
                    </button>
                  )}
                  {actions.includes('double') && (
                    <button type="button" className={`secondary-action ${coachEnabled && strategyMode !== 'exam' && recommendation?.action === 'double' ? 'coach-recommended' : ''}`} onClick={() => makeMove('double')}>
                      <CircleDollarSign size={16} aria-hidden="true" /> DOUBLE
                    </button>
                  )}
                  {actions.includes('split') && (
                    <button type="button" className={`secondary-action ${coachEnabled && strategyMode !== 'exam' && recommendation?.action === 'split' ? 'coach-recommended' : ''}`} onClick={() => makeMove('split')}>
                      <Split size={16} aria-hidden="true" /> SPLIT
                    </button>
                  )}
                  {actions.includes('surrender') && (
                    <button type="button" className={`secondary-action ${coachEnabled && strategyMode !== 'exam' && recommendation?.action === 'surrender' ? 'coach-recommended' : ''}`} onClick={() => makeMove('surrender')}>
                      SURRENDER
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          {!practice && block && <PlanBar plan={block} locked={locked} edit={()=>setEditing(true)}
            enabled={coached} quote={quote} apply={setOneTime} selected={oneTime}
            sitOut={observeRound} prefill={prefill} follow={v=>{setPrefill(v);setOneTime(null)}}/>}
          {!practice && bettingOpen && !promptPlan && <WatchPanel
            count={showCount&&strategyMode!=='exam'?watchCount(shoe,table.cardsRemaining,watchLedger):null}
            cut={capacity-table.cardsRemaining>=shuffleAt(shoe)} rounds={watched} last={guest} next={observeRound}
            running={watching} setRunning={setWatching} locked={comparisonRunning || promptPlan} />}
        </section>

        <aside className="session-rail" aria-label="Strategy Coach">
          <div className="session-title">
            <span className="eyebrow">STRATEGY COACH</span>
            <label className="coach-toggle">
              <input
                type="checkbox"
                checked={coachEnabled}
                disabled={strategyMode === 'exam'}
                onChange={(event) => setCoach(event.target.checked)}
              />
              <span>{strategyMode === 'exam' ? 'HIDDEN' : coachEnabled ? 'ON' : 'OFF'}</span>
            </label>
          </div>

          {!practice && <SessionLauncher pause={()=>setWatching(false)} />}
          <label className="mode-select">
            <span>Mode</span>
            <select value={strategyMode} onChange={(event) => setMode(event.target.value as StrategyMode)}>
              <option value="classic">Classic</option>
              <option value="basic">Basic Strategy</option>
              <option value="composition">Composition</option>
              <option value="card-counting">Card Counting</option>
              <option value="hi-lo-deviations">Hi-Lo deviations</option>
              <option value="mathematical-analysis">Mathematical Analysis</option>
              {!practice && <option value="exam">Exam</option>}
            </select>
          </label>

          {strategyMode === 'exam' && (
            <section className="risk-panel exam-panel" aria-label="Exam training progress">
              <span className="eyebrow">BASIC STRATEGY EXAM</span>
              <p className="coach-detailed">Choose your action without a highlighted recommendation. Each legal play or insurance decision is scored against the existing basic-strategy guidance. Progress is saved in this browser.</p>
              <div className="count-row">
                <span>Accuracy</span>
                <strong>{trainingProgress.answeredDecisions === 0
                  ? '—'
                  : `${((trainingProgress.correctDecisions / trainingProgress.answeredDecisions) * 100).toFixed(1)}%`}</strong>
              </div>
              <div className="count-row"><span>Correct decisions</span><strong>{trainingProgress.correctDecisions} / {trainingProgress.answeredDecisions}</strong></div>
              <div className="count-row"><span>Current / best streak</span><strong>{trainingProgress.currentStreak} / {trainingProgress.bestStreak}</strong></div>
              {examFeedback && (
                <p className={`coach-detailed exam-feedback ${examFeedback.correct === true ? 'is-correct' : examFeedback.correct === false ? 'is-incorrect' : ''}`} role="status">
                  {!examFeedback.scored
                    ? `Not scored: ${examFeedback.expectedAction ? `${examFeedback.expectedAction} is unavailable for this decision.` : 'no basic-strategy reference is available.'}`
                    : examFeedback.correct
                      ? `Correct — ${examFeedback.expectedAction} matches the basic-strategy choice.`
                      : `Not quite — basic strategy recommends ${examFeedback.expectedAction}.`}
                </p>
              )}
              {trainingStorageNotice && <p className="coach-detailed" role="alert">{trainingStorageNotice}</p>}
              <p className="coach-detailed">This score measures action agreement only. It does not measure hand outcomes or EV loss; some strategy tables still need broader independent validation.</p>
              <button type="button" className="coach-details" onClick={resetTrainingProgress}>Reset exam progress</button>
            </section>
          )}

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

          {coachEnabled && strategyMode !== 'classic' && strategyMode !== 'exam' && (
            <div className="coach-content">
              {quote && block && <HybridCard shoe={shoe} quote={quote} plan={block} min={minimumBetDollars*100} bank={table.balanceCents}/>}
              {!practice && bettingOpen && !watching && !promptPlan && <RiskPanel
                shoe={shoe} bank={table.balanceCents} min={minimumBetDollars*100} max={maximumBetDollars*100}
                visible={showCount} seen={countState} left={table.cardsRemaining} money={formatMoney}
                selected={oneTime} apply={setOneTime} next={riskPending} message={sequence.message}
                horizon={remaining} reserve={reserve} enabled={compareMart} toggle={enabled=>{
                  setSequence({next:0,message:''})
                  setOneTime(null)
                  setCompareMart(enabled)
                }} />}
              {practice && (
                <details className="opening-preview" onToggle={e=>setPreview(e.currentTarget.open)}>
                  <summary>Preview the opening wager</summary>
                  {preview && <WagerCoach shoe={shoe} left={capacity-history.length} seen={prior} visible={showCount}
                    bank={practice.deal.bankroll} money={formatMoney} min={1000} max={50000} />}
                </details>
              )}

              {!practice && bettingOpen && hasBetPanel && (
                <div className="betting-panel">
                  <span className="eyebrow">MANUAL WAGER · TABLE LIMITS</span>
                  {bettingPolicy==='count-ramp'&&!rampReady&&<p className="joint-limit">The ramp is paused. This deal uses your flat wager.</p>}
                  <label className="mode-select">
                    <span>Default wager before Use once</span>
                    <select value={bettingPolicy} onChange={(event) => { setOneTime(null); setBettingPolicy(event.target.value as BettingPolicy) }}>
                      <option value="flat">Flat wager</option>
                      <option value="fixed-fraction">Fixed bankroll fraction</option>
                      <option value="count-ramp" disabled={!rampReady}>1–4 Hi-Lo ramp · simulation</option>
                    </select>
                  </label>
                  {bettingPolicy === 'fixed-fraction' && (
                    <label className="mode-select">
                      <span>Bankroll fraction</span>
                      <select value={fixedBankrollPercent} onChange={(event) => { setOneTime(null); setFixedBankrollPercent(Number(event.target.value)) }}>
                        <option value={1}>1%</option>
                        <option value={2}>2%</option>
                        <option value={5}>5%</option>
                        <option value={10}>10%</option>
                      </select>
                    </label>
                  )}
                  <div className="bet-limits">
                    <label>
                      <span>Minimum</span>
                      <input type="number" min="10" max={maximumBetDollars} step="5" value={minimumBetDollars} onChange={(event) => changeMinimumBet(event.target.value)} />
                    </label>
                    <label>
                      <span>Maximum</span>
                      <input type="number" min={minimumBetDollars} max="500" step="5" value={maximumBetDollars} onChange={(event) => changeMaximumBet(event.target.value)} />
                    </label>
                  </div>
                  <div className="count-row"><span>Simulated bankroll</span><strong>{formatMoney(table.balanceCents)}</strong></div>
                  <div className="count-row"><span>Running count</span><strong>{showCount ? countState.runningCount : 'Hidden'}</strong></div>
                  <div className="count-row"><span>True count</span><strong>{showCount ? (countState.trueCount === null ? 'N/A' : countState.trueCount) : 'Hidden'}</strong></div>
                  {context && <div className="joint-panel predeal">
                    <div className="joint-title">Basic play benchmark · {context.payout}</div>
                    <div className="count-row"><span>Next deal · TC {context.band}</span><strong>{(context.mean*100).toFixed(3)}%</strong></div>
                    <p>{context.fresh?'Shuffle before the next deal. ':''}Mean per opening wager. 95% interval {((context.mean-1.96*context.se)*100).toFixed(3)}% to {((context.mean+1.96*context.se)*100).toFixed(3)}%.</p>
                    <p>Six decks, 75% cut, basic play and no insurance. TC means true count truncated toward zero. This average groups different depths. Your play can change the return.</p>
                  </div>}
                  {!rampReady&&<p className="coach-detailed">The simulated ramp requires Hi-Lo deviations, a visible count and Standard casino rules with six decks, 75% cut and 3:2 payout.</p>}
                  {rampReady&&<p className="coach-detailed">The 1–4 ramp bets the minimum through +1, twice it at +2, three times at +3 and four times at +4 or higher. Hiding the count or changing modes resets the ramp to flat.</p>}
                  <div className="count-row"><span>Default wager</span><strong>{bettingRecommendation.suggestedWagerCents === null ? 'Unavailable' : formatMoney(bettingRecommendation.suggestedWagerCents)}</strong></div>
                  {oneTime!==null && <p className="coach-detailed">Next deal only · {formatMoney(oneTime)} overrides this policy.</p>}
                  <p className="coach-detailed">{bettingRecommendation.explanation}</p>
                  <p className="coach-detailed">Wagers use {chipStep}¢ increments so payouts settle in whole cents. The ramp is an experiment. It increases the amount at risk.</p>
                </div>
              )}

              {!practice && (strategyMode === 'card-counting' || strategyMode === 'mathematical-analysis') && (
                <section className="risk-panel" aria-label="Bankroll and session risk">
                  <span className="eyebrow">RISK FROM YOUR HAND HISTORY</span>
                  <p className="coach-detailed">
                    Separate history projection using flat or fixed-fraction bets. It does not simulate your hybrid plan.
                  </p>
                  <div className="count-row"><span>Completed round sample</span>                  <strong>{observedRoundOutcomes.length}</strong></div>
                  <div className="count-row"><span>Projected wager policy</span><strong>{activeBettingPolicy === 'flat' ? 'Flat' : 'Fixed fraction'}</strong></div>
                  <label className="risk-assumption">
                    <input
                      type="checkbox"
                      checked={assumeRepresentativeSample}
                      onChange={(event) => setAssumeRepresentativeSample(event.target.checked)}
                    />
                    <span>Use this sample as representative and stationary for exploratory estimates</span>
                  </label>
                  <div className="risk-controls">
                    <label className="mode-select">
                      <span>Separate history projection length</span>
                      <select value={riskSessionRounds} onChange={(event) => setRiskSessionRounds(Number(event.target.value))}>
                        <option value={50}>50 rounds</option>
                        <option value={100}>100 rounds</option>
                        <option value={250}>250 rounds</option>
                        <option value={500}>500 rounds</option>
                      </select>
                    </label>
                    <label className="mode-select">
                      <span>Bankroll target</span>
                      <select value={riskTargetMultiplier} onChange={(event) => setRiskTargetMultiplier(Number(event.target.value))}>
                        <option value={1.5}>1.5× starting bankroll</option>
                        <option value={2}>2× starting bankroll</option>
                        <option value={3}>3× starting bankroll</option>
                      </select>
                    </label>
                  </div>
                  {bankrollRisk.status === 'assumption-not-accepted' && (
                    <p className="coach-detailed">
                      Session probabilities are not shown until the stationarity assumption is accepted. At least {bankrollRisk.minimumSampleSize} completed rounds are required.
                    </p>
                  )}
                  {bankrollRisk.status === 'insufficient-sample' && (
                    <p className="coach-detailed">
                      Need {bankrollRisk.minimumSampleSize - bankrollRisk.sampleSize} more completed rounds before producing exploratory risk estimates.
                    </p>
                  )}
                  {bankrollRisk.status === 'estimated' && (
                    <>
                      <div className="risk-model-label">Exploratory empirical bootstrap · {bankrollRisk.metrics.simulationPaths.toLocaleString()} paths × {bankrollRisk.metrics.sessionRounds} rounds</div>
                      <div className="count-row"><span>Expected profit / 100 rounds at current opening wager</span><strong>{formatMoney(bankrollRisk.metrics.expectedProfitPer100RoundsPerOpeningWager * currentBetCents)}</strong></div>
                      <div className="count-row"><span>Expected return / total amount wagered</span><strong>{(bankrollRisk.metrics.expectedReturnPerUnitWagered * 100).toFixed(2)}%</strong></div>
                      <div className="count-row"><span>Standard deviation / opening wager</span><strong>{(bankrollRisk.metrics.standardDeviationPerOpeningWager * 100).toFixed(2)}%</strong></div>
                      <div className="count-row"><span>Variance / opening wager²</span><strong>{bankrollRisk.metrics.variancePerOpeningWager.toFixed(4)}</strong></div>
                      <div className="count-row"><span>Session ends with a loss</span><strong>{(bankrollRisk.metrics.probabilityOfSessionLoss * 100).toFixed(1)}% ({(bankrollRisk.metrics.monteCarloConfidenceIntervals.probabilityOfSessionLoss.lower * 100).toFixed(1)}–{(bankrollRisk.metrics.monteCarloConfidenceIntervals.probabilityOfSessionLoss.upper * 100).toFixed(1)}% MC 95% CI)</strong></div>
                      <div className="count-row"><span>Reaches target</span><strong>{(bankrollRisk.metrics.probabilityOfReachingTarget * 100).toFixed(1)}% ({(bankrollRisk.metrics.monteCarloConfidenceIntervals.probabilityOfReachingTarget.lower * 100).toFixed(1)}–{(bankrollRisk.metrics.monteCarloConfidenceIntervals.probabilityOfReachingTarget.upper * 100).toFixed(1)}% MC 95% CI)</strong></div>
                      <div className="count-row"><span>Average maximum drawdown</span><strong>{(bankrollRisk.metrics.averageMaximumDrawdown * 100).toFixed(1)}%</strong></div>
                      <div className="count-row"><span>Risk of ruin</span><strong>{(bankrollRisk.metrics.riskOfRuin * 100).toFixed(1)}% ({(bankrollRisk.metrics.monteCarloConfidenceIntervals.riskOfRuin.lower * 100).toFixed(1)}–{(bankrollRisk.metrics.monteCarloConfidenceIntervals.riskOfRuin.upper * 100).toFixed(1)}% MC 95% CI)</strong></div>
                      <div className="count-row"><span>Ruin threshold</span><strong>Below {formatMoney(riskRuinThresholdCents)}</strong></div>
                      <div className="count-row"><span>Expected log growth / round at starting bankroll</span><strong>{(bankrollRisk.metrics.expectedLogGrowthPerRound * 100).toFixed(3)}%</strong></div>
                      <div className="count-row"><span>Bankroll P5 / P50 / P95</span><strong>{formatMoney(bankrollRisk.metrics.bankrollPercentilesCents.p5)} / {formatMoney(bankrollRisk.metrics.bankrollPercentilesCents.p50)} / {formatMoney(bankrollRisk.metrics.bankrollPercentilesCents.p95)}</strong></div>
                      <div className="count-row"><span>N-zero</span><strong>{bankrollRisk.metrics.nZero === null ? 'N/A' : bankrollRisk.metrics.nZero.toFixed(1)}</strong></div>
                      <div className="count-row"><span>SCORE</span><strong>Not estimated</strong></div>
                      <div className="simulation-visualizations">
                        <BankrollTrajectoryChart metrics={bankrollRisk.metrics} />
                        <FinalProfitDistributionChart metrics={bankrollRisk.metrics} />
                      </div>
                      {observedSampleKelly && (
                        <div className="kelly-readout">
                          <strong>Observed-sample Kelly · educational only</strong>
                          <span>Full {(observedSampleKelly.full * 100).toFixed(2)}% · Half {(observedSampleKelly.half * 100).toFixed(2)}% · Quarter {(observedSampleKelly.quarter * 100).toFixed(2)}%</span>
                          <span>These historical fractions are not connected to the active wager recommendation.</span>
                        </div>
                      )}
                      <p className="coach-detailed">{bankrollRisk.metrics.ruinDefinition} The sample bootstrap assumes representative, stationary, exchangeable round returns; it is not a forecast and does not guarantee future outcomes. Charts show resampled session outcomes from the observed sample, not simulated blackjack deals or a comparison of playing strategies. Parentheses show Wilson 95% intervals for Monte Carlo sampling error only, not uncertainty in the observed return model.</p>
                    </>
                  )}
                  <p className="coach-detailed">
                    N-zero is variance divided by squared expected return and is shown only for a positive sample mean. SCORE is omitted because no independently validated advantage/variance model supports that metric here.
                  </p>
                </section>
              )}

              {!practice && strategyMode === 'mathematical-analysis' && (
                <section className="risk-panel strategy-comparison" aria-label="Strategy comparison simulation">
                  <span className="eyebrow">STRATEGY COMPARISON · SEEDED SIMULATION</span>
                  <p className="coach-detailed">
                    Both policies receive identical seeded {shoe.deckCount}-deck shoes, rules, and opening wagers. Results use complete shuffled shoes as the sampling units and include split/double outcomes. The second policy is a deliberately simple reference, not a recommended strategy.
                  </p>
                  <div className="risk-controls">
                    <label className="mode-select">
                      <span>Shoes per policy</span>
                      <select value={comparisonShoes} disabled={comparisonRunning} onChange={(event) => setComparisonShoes(Number(event.target.value))}>
                        <option value={30}>30 shoes</option>
                        <option value={100}>100 shoes</option>
                        <option value={250}>250 shoes</option>
                        <option value={500}>500 shoes</option>
                      </select>
                    </label>
                    <label className="mode-select">
                      <span>Random seed</span>
                      <input
                        type="number"
                        min="0"
                        max="4294967295"
                        step="1"
                        value={comparisonSeed}
                        disabled={comparisonRunning}
                        onChange={(event) => setComparisonSeed(Number(event.target.value))}
                      />
                    </label>
                  </div>
                  <div className="count-row"><span>Opening wager · same for both</span><strong>{following&&quote.loading?'…':formatMoney(currentBetCents)}</strong></div>
                  <button type="button" className="composition-table-button comparison-run" onClick={() => void runStrategyComparison()} disabled={comparisonRunning || !canAffordBet}>
                    {comparisonRunning ? 'SIMULATION RUNNING…' : 'RUN PAIRED COMPARISON'}
                  </button>
                  {comparisonRunning && comparisonProgress && (
                    <p className="coach-detailed" role="status">
                      Completed {comparisonProgress.completedShoes} of {comparisonProgress.totalShoes} paired shoes…
                    </p>
                  )}
                  {comparisonError && <p className="coach-detailed" role="alert">{comparisonError}</p>}
                  {comparisonResult && (
                    <div className="comparison-results" role="status">
                      <div className="comparison-rules">
                        Seed {comparisonResult.seed} · {comparisonResult.shoes} paired shoes · {comparisonResult.rules}
                      </div>
                      {[comparisonResult.basicStrategy, comparisonResult.hitBelow17].map((policy) => (
                        <section className="comparison-policy" key={policy.id}>
                          <strong>{policy.label}</strong>
                          <div className="count-row"><span>Rounds / player hands</span><strong>{policy.roundsPlayed.toLocaleString()} / {policy.playerHands.toLocaleString()}</strong></div>
                          <div className="count-row"><span>Net result</span><strong>{formatMoney(policy.netProfitCents)}</strong></div>
                          <div className="count-row"><span>Mean net per opening wager · shoe-cluster 95% CI</span><strong>{formatMoney(policy.meanProfitPerOpeningWagerCents)} ({formatMoney(policy.confidenceInterval95Cents.lower)} to {formatMoney(policy.confidenceInterval95Cents.upper)})</strong></div>
                          <div className="count-row"><span>Return / total stakes</span><strong>{(policy.returnOnTotalWagered * 100).toFixed(2)}%</strong></div>
                        </section>
                      ))}
                      <div className="comparison-difference">
                        <strong>Paired difference · Basic Strategy minus Hit below 17</strong>
                        <span>{formatMoney(comparisonResult.pairedDifferencePerOpeningWagerCents)} per round</span>
                        <small>Paired shoe-level 95% CI: {formatMoney(comparisonResult.pairedDifferenceConfidenceInterval95Cents.lower)} to {formatMoney(comparisonResult.pairedDifferenceConfidenceInterval95Cents.upper)}</small>
                      </div>
                      <p className="coach-detailed">
                        Monte Carlo only; confidence intervals use paired full-shoe clusters. This run is reproducible for the shown seed and active fixed rules, but results are not an exact EV calculation, a proof of optimality, or a forecast. The basic-strategy chart itself has documented validation limits. Insurance is declined in both policies.
                      </p>
                    </div>
                  )}
                </section>
              )}

              {countPractice && showCount && (
                <div className="live-count">
                  <details>
                    <summary>{history.length} simulated discards</summary>
                    <p>{history.map((card) => (card.rank === 'T' ? '10' : card.rank) + suitSymbols[card.suit!]).join(' ')}</p>
                    <small>Current hand cards are counted separately when revealed.</small>
                  </details>
                </div>
              )}

              {playingHand && table.cardsRemaining === 0 && <p className="coach-concise">No cards remain. A requested draw ends this round as a push.</p>}
              {table.stage === 'insurance' && insuranceAnalysis && !depthPending && (
                <>
                  <div className="coach-recommendation">
                    <span>{depth?.insurance ? 'Hi-Lo insurance' : exactInsuranceVisible ? 'Exact composition insurance' : 'Basic-strategy insurance'}</span>
                    <strong>{insuranceRecommendedAction === 'insure' ? 'INSURE' : 'DECLINE'}</strong>
                  </div>
                  {insuranceUnaffordable ? (
                    <p className="coach-concise">The remaining balance cannot cover insurance. Decline to continue.</p>
                  ) : depth?.insurance ? (
                    <DepthPanel result={depth} count={countState} basic="decline-insurance" bet={activeBetCents} />
                  ) : depthMode || strategyMode==='basic' ? (
                    <p className="coach-concise">Basic strategy declines insurance. A full deck has 16 ten-valued cards out of 52, below the one-third threshold.</p>
                  ) : !exactInsuranceVisible ? (
                    <p className="coach-concise">Basic strategy declines insurance. Reveal the count to see exact-composition insurance and ten-side-count analysis.</p>
                  ) : (
                    <>
                      <p className="coach-concise">{insuranceAnalysis.explanation}</p>
                      <p className="coach-detailed">{insuranceAnalysis.tenCardsRemaining} ten-valued cards among {insuranceAnalysis.unknownCards} unseen cards, including the hidden dealer card.</p>
                    </>
                  )}
                  {insuranceP!==undefined && !insuranceUnaffordable &&
                    <InsurancePanel probability={insuranceP} bet={activeBetCents} natural={!!table.hands[0]?.blackjack} payout={rules.blackjackPayout} bankroll={table.balanceCents} />}
                </>
              )}

              {pending && <p className="coach-detailed" role="status">Comparing legal moves across all open hands…</p>}
              {recommendation && wantsEV && !joint && (
                <p className="coach-detailed" role="status">
                  {canAnalyze ? 'A complete comparison is unavailable.' : 'Too few cards for reliable analysis.'} Showing basic strategy.
                </p>
              )}
              {recommendation && (
                <>
                  <div className="coach-recommendation">
                    <span>{recommendation.handType}</span>
                    <strong>{recommendation.action.replace('-', ' ').toUpperCase()}</strong>
                  </div>
                  {joint && <span className="baseline-move">Basic strategy · {basicMove?.toUpperCase()}</span>}
                  <p className="coach-concise">{recommendation.concise}</p>
                  {depth && basicMove && <DepthPanel result={depth} count={countState} basic={basicMove} bet={activeBetCents} />}
                  {joint && playingHand && <JointPanel result={joint} bet={playingHand.betCents} />}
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

              {depthPending && <p className="coach-detailed" role="status">{depthInput.insurance ? 'Checking the insurance bet…' : depthInput.query.cards.length>1 || depthInput.query.choices.includes('split') ? 'Calculating returns across split hands… You can keep playing.' : 'Calculating the best moves after each possible draw…'}</p>}
              {depthMode && !depth && !depthPending && <p className="coach-detailed">{
                !showCount ? 'Reveal the count for Hi-Lo deviations. Basic strategy is active.' :
                bettingOpen ? 'Hi-Lo plans future draws for the Illustrious 18 and Fab 4 and updates after each hit.' :
                depthInput ? 'The recursive calculation could not finish for this shoe. Using basic strategy.' :
                table.cardsRemaining<23 ? 'Too few cards for this forecast. Using basic strategy.' :
                'Using basic strategy. Hi-Lo covers selected openings, later hits and hands split from tens against 5 or 6. The count history must be complete.'
              }</p>}
              {(depthMode || strategyMode === 'card-counting' || strategyMode === 'composition' || strategyMode === 'mathematical-analysis') && (
                <div className="count-panel">
                  {(!usePracticeEV || !showCount) && <>
                  <div className="count-row"><span>Running count</span><strong>{showCount ? countState.runningCount : '—'}</strong></div>
                  <div className="count-row"><span>True count</span><strong>{showCount ? (countState.trueCount === null ? 'N/A' : countState.trueCount) : '—'}</strong></div>
                  </>}
                  {countState.trueCount === null && showCount && (
                    <p className="coach-detailed">{table.cardsRemaining === 0 ? 'True count is undefined for an empty shoe.' : 'This system uses a key count, pivot or side count.'}</p>
                  )}
                  <div className="count-row"><span>Cards observed</span><strong>{countState.observedCards}</strong></div>
                  <div className="count-row"><span>Penetration</span><strong>{(countState.deckPenetration * 100).toFixed(1)}%</strong></div>
                  <div className="count-row"><span>Cards until cut card</span><strong>{shoePenetration.cardsUntilCutCard}</strong></div>
                  {shoePenetration.cutCardReached && (
                    <p className="coach-detailed">The configured cut-card penetration has been reached. No count-based entry or wager recommendation is inferred.</p>
                  )}
                  <div className="count-row"><span>System status</span><strong>{COUNTING_SYSTEMS[effectiveSystem].status === 'implemented' ? 'Implemented' : 'Reference'}</strong></div>
                  {strategyMode === 'card-counting' && (
                    <p className="coach-detailed">Select Hi-Lo deviations to compare the index with recursively calculated returns.</p>
                  )}
                  <button type="button" className="coach-details" onClick={toggleCount}>
                    {showCount ? 'Hide count' : 'Reveal count'}
                  </button>
                </div>
              )}

              {strategyMode === 'mathematical-analysis' && joint && (
                <div className="ev-panel">
                  {evAnalysis && <>
                  <div className="ev-heading">Single-hand outcome probabilities</div>
                  {evAnalysis.actions.map((action) => (
                    <div className="ev-row" key={action.action}>
                      <span>{action.action.toUpperCase()}</span>
                      <strong>{(action.ev * 100).toFixed(2)}%</strong>
                      <small>
                        {action.distributionUnit === 'expected-hand-counts'
                          ? `Expected hand results · W ${action.distribution.win.toFixed(2)} · L ${action.distribution.lose.toFixed(2)} · P ${action.distribution.push.toFixed(2)}`
                          : `W ${(action.distribution.win * 100).toFixed(1)} · L ${(action.distribution.lose * 100).toFixed(1)} · P ${(action.distribution.push * 100).toFixed(1)}`}
                      </small>
                    </div>
                  ))}
                  {evAnalysis.unavailableActions.length > 0 && (
                    <p className="coach-detailed">
                      The solver could not compare every move. Missing actions include {evAnalysis.unavailableActions.join(', ')}.
                    </p>
                  )}
                  <p className="coach-detailed">{evAnalysis.uncertainty}</p>
                  </>}
                  {compareRules && (!dealerRuleComparison.length || !removalEffects.length) && (
                    <small>Some sensitivity calculations exceeded the calculation limit.</small>
                  )}
                  {dealerRuleComparison.length > 0 && (
                    <div className="removal-panel">
                      <span>Dealer-rule sensitivity · same visible composition</span>
                      {dealerRuleComparison.map((profile) => {
                        const selected = profile.actions.find((action) => action.action === profile.recommended)
                        return (
                          <div className="ev-row" key={profile.rule}>
                            <span>{profile.rule} · {profile.recommended}</span>
                            <strong>{selected ? `${(selected.ev * 100).toFixed(2)}%` : 'N/A'}</strong>
                          </div>
                        )
                      })}
                      <small>This compares only dealer soft-17 behavior; it is not a full table-rule or house-edge comparison.</small>
                    </div>
                  )}
                  {removalEffects.length > 0 && (
                    <div className="removal-panel">
                      <span>Effect of removing one rank</span>
                      {removalEffects.map((effect) => (
                        <div className="ev-row" key={effect.rank}>
                          <span>{effect.rank}</span>
                          <strong>{Number.isFinite(effect.evChange) ? (effect.evChange >= 0 ? '+' : '') + (effect.evChange * 100).toFixed(3) + '%' : 'N/A'}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="removal-panel">
                    <span>Starting-hand composition EV</span>
                    <label className="composition-table-upcard">
                      Dealer upcard
                      <select
                        aria-label="Composition table dealer upcard"
                        value={activeTableUpcard ?? ''}
                        onChange={(event) => {
                          const rank = compositionTableUpcards.find((candidate) => candidate === event.target.value)
                          setCompositionTableUpcard(rank ?? null)
                        }}
                      >
                        {!activeTableUpcard && <option value="">Choose upcard</option>}
                        {compositionTableUpcards.map((rank) => (
                          <option key={rank} value={rank}>{rank === 'T' ? '10' : rank}</option>
                        ))}
                      </select>
                    </label>
                    <small>
                      Hard totals use one deterministic two-card example, shown with each row; pairs are listed separately. The table is conditional on this reconstructed shoe composition.
                    </small>
                    <div className="composition-table-controls">
                      {(['hard', 'soft', 'pairs'] as const).map((family) => (
                        <button
                          key={family}
                          type="button"
                          className="composition-table-button"
                          onClick={() => calculateCompositionTable(family)}
                          disabled={!activeTableUpcard}
                        >
                          Calculate {family}
                        </button>
                      ))}
                    </div>
                    {compositionTableResult && compositionTableResult.key !== compositionTableKey && (
                      <p className="coach-detailed">
                        The visible shoe or table rules changed. Recalculate this table for the current composition.
                      </p>
                    )}
                    {compositionTableResult?.key === compositionTableKey && (
                      <>
                        <small>
                          Exact starting-hand EVs for the reconstructed pre-deal public composition against {compositionTableResult.table.dealerUpcard === 'T' ? '10' : compositionTableResult.table.dealerUpcard}, after dealer peek where applicable; per opening wager.
                        </small>
                        <div className="composition-table-grid">
                          {compositionTableResult.table.rows.map((row) => {
                            const analysis = row.analysis
                            const best = analysis?.actions.find((action) => action.action === analysis.recommended)
                            return (
                              <div className="composition-table-row" key={row.label}>
                                <span>
                                  {row.label} ({row.startingCards.map((rank) => rank === 'T' ? '10' : rank).join('+')})
                                </span>
                                {analysis && best ? (
                                  <>
                                    <strong>
                                      {analysis.unavailableActions.length > 0 ? 'Best evaluated: ' : ''}
                                      {analysis.recommended.toUpperCase()} · {(best.ev * 100).toFixed(2)}%
                                    </strong>
                                    <small>
                                      {analysis.actions.map((action) => (
                                        `${action.action === 'stand'
                                          ? 'St'
                                          : action.action === 'split'
                                            ? 'Sp'
                                            : action.action === 'surrender'
                                              ? 'Su'
                                              : action.action === 'double'
                                                ? 'D'
                                                : 'H'} ${(action.ev * 100).toFixed(2)}%`
                                      )).join(' · ')}
                                      {analysis.unavailableActions.includes('split') ? ' · P N/A (solver limit)' : ''}
                                    </small>
                                  </>
                                ) : (
                                  <small>{row.unavailableReason ?? 'EV unavailable.'}</small>
                                )}
                              </div>
                            )
                          })}
                        </div>
                        <small>
                          These are conditional action EVs, not an overall house-edge estimate. Pair rows show best evaluated action when split EV exceeds the exact solver budget.
                        </small>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {strategyMode === 'classic' && coachEnabled && (
            <div className="coach-empty"><span>CLASSIC MODE</span><small>No assistance is displayed.</small></div>
          )}

          <div className="session-stat">
            <span>{guest?'Your last wager · sat out':'Wager'}</span>
            <strong>{formatMoney(guest?0:table.stage === 'playing' || table.stage === 'insurance' ? activeBetCents : (table.hands[0]?.betCents ?? currentBetCents))}</strong>
          </div>
          <div className="session-stat">
            <span>Hands</span>
            <strong>{practice ? table.hands.length : roundNumber}</strong>
          </div>
          <div className="session-stat">
            <span>Cards left</span>
            <strong>{table.cardsRemaining}</strong>
          </div>
          <div className="session-note">
            <span className="session-dot" />
            <span>{guest?'OBSERVING':table.stage === 'playing' ? 'IN PLAY' : table.stage === 'insurance' ? 'INSURANCE OFFERED' : table.stage === 'settled' ? 'HAND SETTLED' : 'TABLE READY'}</span>
          </div>
        </aside>
      </main>

      <footer className="table-footer">
        <span>BLACKJACK PAYS {rules.blackjackPayout}</span>
        <span>DEALER {rules.hitSoft17 ? 'HITS' : 'STANDS ON'} SOFT 17</span>
        <span>{rules.insurance ? 'INSURANCE PAYS 2:1' : 'NO INSURANCE'}</span>
      </footer>
    </div>
  )
}

export default App
