import { optimizeCount, type RecursiveQuery } from './recursiveDepth'
import { scoreDepth, type Choice } from './depthEV'
import type { CountingResult } from './exposedCardLedger'
import type { HandView } from '../blackjack'
import type { PublicGameState, StrategyRecommendation } from './types'

export type DeviationComparison = 'gte' | 'lte'

export interface CountDeviationIndex {
  id: string
  hand: 'any' | 'hard-14' | 'hard-16' | 'hard-15' | 'pair-10' | 'hard-10' | 'hard-12' | 'hard-11' | 'hard-9' | 'hard-13'
  dealer: '2' | '3' | '4' | '5' | '6' | '7' | '9' | '10' | 'A'
  baseAction: 'decline-insurance' | 'hit' | 'stand' | 'double' | 'split'
  deviationAction: 'surrender' | 'hit' | 'stand' | 'double' | 'split' | 'insure'
  threshold: number
  comparison: DeviationComparison
}

export interface DeviationTable {
  id: string
  version: string
  countingSystem: 'hilo'
  status: 'reference-only'
  rules: {
    deckCount: 6
    hitSoft17: false
    doubleAfterSplit: boolean
    surrender: true
    resplitAces: true
    blackjackPayout: 'unspecified'
  }
  source: string
  accessDate: string
  indices: CountDeviationIndex[]
}

export const ILLUSTRIOUS_18_REFERENCE: DeviationTable = {
  id: 'illustrious-18',
  version: 'canonical-six-deck-s17-reference-v2',
  countingSystem: 'hilo',
  status: 'reference-only',
  rules: {
    deckCount: 6,
    hitSoft17: false,
    doubleAfterSplit: true,
    surrender: true,
    resplitAces: true,
    blackjackPayout: 'unspecified',
  },
  source: 'Don Schlesinger, Blackjack Attack, p. 62 (2004 edition), reproduced by Wizard of Odds, accessed 2026-12-20.',
  accessDate: '2026-12-20',
  indices: [
    { id: 'insurance', hand: 'any', dealer: 'A', baseAction: 'decline-insurance', deviationAction: 'insure', threshold: 3, comparison: 'gte' },
    { id: '16-v-10', hand: 'hard-16', dealer: '10', baseAction: 'hit', deviationAction: 'stand', threshold: 0, comparison: 'gte' },
    { id: '15-v-10', hand: 'hard-15', dealer: '10', baseAction: 'hit', deviationAction: 'stand', threshold: 4, comparison: 'gte' },
    { id: 'tt-v-5', hand: 'pair-10', dealer: '5', baseAction: 'stand', deviationAction: 'split', threshold: 5, comparison: 'gte' },
    { id: 'tt-v-6', hand: 'pair-10', dealer: '6', baseAction: 'stand', deviationAction: 'split', threshold: 4, comparison: 'gte' },
    { id: '10-v-10', hand: 'hard-10', dealer: '10', baseAction: 'hit', deviationAction: 'double', threshold: 4, comparison: 'gte' },
    { id: '12-v-3', hand: 'hard-12', dealer: '3', baseAction: 'hit', deviationAction: 'stand', threshold: 2, comparison: 'gte' },
    { id: '12-v-2', hand: 'hard-12', dealer: '2', baseAction: 'hit', deviationAction: 'stand', threshold: 3, comparison: 'gte' },
    { id: '11-v-a', hand: 'hard-11', dealer: 'A', baseAction: 'hit', deviationAction: 'double', threshold: 1, comparison: 'gte' },
    { id: '9-v-2', hand: 'hard-9', dealer: '2', baseAction: 'hit', deviationAction: 'double', threshold: 1, comparison: 'gte' },
    { id: '10-v-a', hand: 'hard-10', dealer: 'A', baseAction: 'hit', deviationAction: 'double', threshold: 4, comparison: 'gte' },
    { id: '9-v-7', hand: 'hard-9', dealer: '7', baseAction: 'hit', deviationAction: 'double', threshold: 3, comparison: 'gte' },
    { id: '16-v-9', hand: 'hard-16', dealer: '9', baseAction: 'hit', deviationAction: 'stand', threshold: 5, comparison: 'gte' },
    { id: '13-v-2', hand: 'hard-13', dealer: '2', baseAction: 'hit', deviationAction: 'stand', threshold: -1, comparison: 'gte' },
    { id: '12-v-4', hand: 'hard-12', dealer: '4', baseAction: 'hit', deviationAction: 'stand', threshold: 0, comparison: 'gte' },
    { id: '12-v-5', hand: 'hard-12', dealer: '5', baseAction: 'hit', deviationAction: 'stand', threshold: -2, comparison: 'gte' },
    { id: '12-v-6', hand: 'hard-12', dealer: '6', baseAction: 'hit', deviationAction: 'stand', threshold: -1, comparison: 'gte' },
    { id: '13-v-3', hand: 'hard-13', dealer: '3', baseAction: 'hit', deviationAction: 'stand', threshold: -2, comparison: 'gte' },
  ],
}

export function countMeetsDeviationThreshold(trueCount: number, index: CountDeviationIndex): boolean {
  return index.comparison === 'gte'
    ? trueCount >= index.threshold
    : trueCount <= index.threshold
}

export const FAB_FOUR: CountDeviationIndex[] = [
  { id: 'ls-14-v-10', hand: 'hard-14', dealer: '10', baseAction: 'hit', deviationAction: 'surrender', comparison: 'gte', threshold: 3 },
  { id: 'ls-15-v-10', hand: 'hard-15', dealer: '10', baseAction: 'hit', deviationAction: 'surrender', comparison: 'gte', threshold: 0 },
  { id: 'ls-15-v-9', hand: 'hard-15', dealer: '9', baseAction: 'hit', deviationAction: 'surrender', comparison: 'gte', threshold: 2 },
  { id: 'ls-15-v-a', hand: 'hard-15', dealer: 'A', baseAction: 'hit', deviationAction: 'surrender', comparison: 'gte', threshold: 1 },
]

export const drills = [...ILLUSTRIOUS_18_REFERENCE.indices, ...FAB_FOUR]
const rank = (s?: string | null) => !s ? 0 : s === 'A' ? 1 : ['T','J','Q','K'].includes(s) ? 10 : Number(s)

// The worker receives only the current round's face-up ranks, Hi-Lo total,
// remaining depth and table constraints. No discarded rank histogram.
export function prepareDepth(state: PublicGameState, count: CountingResult, hand: HandView, legal: Choice[]) {
  const { deckCount: decks, hitSoft17 } = state.rules
  const left = state.cardsRemaining
  const insurance = state.stage === 'insurance'
  if (!insurance && state.stage !== 'playing') return null
  const active = insurance ? 0 : state.focusedHandIndex
  const split = state.hands.length>1
  const opening = !split && hand.cards.length===2
  if (!state.hands[active] || hand.cards.length!==state.hands[active].cards.length ||
      !!hand.fromSplit!==split || hand.betCents<=0 || !legal.length ||
      count.system !== 'hilo' || (!insurance && count.trueCount === null) || count.observedCards !== 52*decks-left-1 ||
      state.dealerCardsVisible.length !== 1) return null
  const cards = state.hands.map(h=>h.cards.map(c=>rank(c.faceUp ? c.rank : null)))
  const up = rank(state.dealerUpcard?.rank)
  if (!up || cards.some(row=>row.length<2 || row.includes(0)) ||
      (!insurance && left+cards.flat().length-2<23) || (insurance && (!state.rules.insurance || !opening || up!==1 || !legal.includes('insure')))) return null
  if (split && (![5,6].includes(up) || cards.some(row=>row[0]!==10) ||
      state.hands.slice(active).some(h=>h.betCents!==hand.betCents))) return null
  const [a,b] = cards[active]
  if (!insurance && opening && (hand.isSoft || a===1 || b===1 || (a===b && a!==10))) return null
  const key = insurance ? 'any' : opening && a===b ? 'pair-10' : 'hard-'+hand.total
  const match = (i: CountDeviationIndex) => i.hand===key && rank(i.dealer)===up
  const ls = legal.includes('surrender') ? FAB_FOUR.find(match) : undefined
  const index = opening ? ls ?? ILLUSTRIOUS_18_REFERENCE.indices.find(match) : undefined
  if (opening && !index) return null
  if (!opening && !split && legal.some(a=>a!=='stand'&&a!=='hit')) return null
  const query:RecursiveQuery = {
    rules:state.rules, left, running:count.runningCount, up, active, cards,
    spare:Math.floor(state.bankrollCents/hand.betCents), choices:Array.from(new Set(legal)),
  }
  const reference = index && count.trueCount!==null && decks===6 && !hitSoft17 && legal.includes(index.deviationAction) &&
    legal.includes(index.baseAction) && !(key==='hard-16' && legal.includes('surrender'))
      ? countMeetsDeviationThreshold(count.trueCount,index) ? index.deviationAction : index.baseAction
      : null
  return {query,reference,index,insurance,opening,family:ls?'Fab 4':'Illustrious 18'}
}

export type DepthInput = NonNullable<ReturnType<typeof prepareDepth>>
export function solveDepth(input: DepthInput) {
  const {query,reference,index,insurance,opening,family}=input
  const {rules,cards,active,left,running,up,choices}=query
  const [a,b]=cards[active]
  const old = opening ? scoreDepth({a,b,up,left,running,choices,decks:rules.deckCount,hitSoft17:rules.hitSoft17}) : null
  const recursive = insurance ? null : optimizeCount(query,undefined,true)
  const result = insurance ? old : recursive
  if (!result) return null
  return {
    rows:result.rows, reference,index,insurance,family,opening,
    limited:recursive?.limited??false, branches:recursive?.branches??[],
    joint:cards.length>1||choices.includes('split'),cached:recursive?.cached??false,
    samePairWaiting:cards.slice(active+1).some(c=>c.length===2&&c.every(x=>x===10)),
    slots:rules.maxSplitHands-cards.length,spare:query.spare,
    previous:old?.rows[0],hands:cards.length-active,split:cards.length>1,
  }
}

export function depthAdvice(state: PublicGameState, count: CountingResult, hand: HandView, legal: Choice[]) {
  const input=prepareDepth(state,count,hand,legal)
  return input && solveDepth(input)
}

export function withDepth(basic: StrategyRecommendation, advice: NonNullable<ReturnType<typeof depthAdvice>>): StrategyRecommendation {
  const [best,other] = advice.rows
  const margin = other ? best.ev-other.ev : 0
  const dealer = Number(advice.index?.dealer)
  const standAt = dealer>=2 && dealer<=6 ? (dealer<4 ? 13 : 12) : 17
  const illustration = best.action==='hit' && advice.index && !advice.split
    ? advice.branches.find(b=>b.total<21 && b.move!==(b.total<standAt?'Hit':'Stand'))
    : undefined
  const reason = {
    split:'The dealer must draw against both hands. At this count the chance of drawing high cards makes the extra wager worthwhile.',
    stand:'Standing avoids busting and leaves the dealer to draw.',
    hit:illustration
      ? 'If you draw '+(illustration.rank===1?'an ace':'a '+illustration.rank)+', '+illustration.move.toLowerCase()+' on '+illustration.total+' at a true count of '+(52*illustration.running/illustration.left).toFixed(2)+'. Basic strategy would '+(illustration.move==='Stand'?'hit':'stand')+' here.'
      : 'After each draw the coach weighs hitting again against standing with the updated count.',
    double:'Taking one card for twice the wager gives the highest average return.',
    surrender:'Giving up half the wager costs less on average than playing on.',
    insure:'', 'decline-insurance':'',
  }
  return {
    ...basic, action:best.action, legalAlternatives:advice.rows.slice(1).map(row=>row.action),
    concise: other && best.weight===other.weight && best.action==='stand' && other.action==='split' && advice.slots===1 && advice.samePairWaiting
      ? 'Standing and splitting tie here. You can use the last split on either identical pair of tens.'
      : (margin>0 ? 'The lead over '+other.action+' is '+(margin<0.000005?'under 0.001%':(margin*100).toFixed(3)+'%')+' of your opening wager. ' : 'The leading moves are tied. ')+reason[best.action],
    detailed:'Each possible draw changes the count, remaining cards and legal moves. The coach evaluates the next decision separately for every draw, then weights the results by probability. The hole card stays unknown after the dealer rules out blackjack. A negative value means an average loss.',
    source:'Choose Composition to use individual exposed ranks. Hi-Lo uses the count of previous rounds and all visible cards in this round.',
  }
}
