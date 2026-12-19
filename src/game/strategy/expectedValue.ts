import { canDoubleTotal, payoutRate } from '../casinoRules'
import { legalPlayActions, type HandView } from '../blackjack'
import type { PublicGameState } from './types'

export type CardRank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'A'

export interface OutcomeDistribution {
  win: number
  lose: number
  push: number
  bust: number
  ev: number
}

export interface ActionEV {
  action: 'hit' | 'stand' | 'double' | 'split' | 'surrender'
  ev: number
  distribution: OutcomeDistribution
  exact: true
  uncertainty: string
  distributionUnit?: 'expected-hand-counts'
}

export interface EVAnalysis {
  method: 'exact-finite-deck'
  recommended: 'hit' | 'stand' | 'double' | 'split' | 'surrender'
  actions: ActionEV[]
  unavailableActions: Array<'split' | 'surrender'>
  uncertainty: string
}

export type StartingHandFamily = 'hard' | 'soft' | 'pairs'

export interface CompositionEVTableRow {
  label: string
  startingCards: [CardRank, CardRank]
  analysis: EVAnalysis | null
  unavailableReason: string | null
}

export interface CompositionEVTable {
  family: StartingHandFamily
  dealerUpcard: CardRank
  rows: CompositionEVTableRow[]
}

const RANKS: CardRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T']
const MAX_SPLIT_ANALYSIS_STATES = 1_000

class SplitAnalysisLimitError extends Error {}

function normalizeRank(rank: string): CardRank {
  if (rank === 'A') return 'A'
  if (rank === 'J' || rank === 'Q' || rank === 'K' || rank === '10') return 'T'
  if (RANKS.includes(rank as CardRank)) return rank as CardRank
  return 'T'
}

function rankValue(rank: CardRank): number {
  if (rank === 'A') return 11
  if (rank === 'T') return 10
  return Number(rank)
}

export function createFullComposition(deckCount = 1): number[] {
  return RANKS.map((rank) => (rank === 'T' ? 16 : 4) * deckCount)
}

export function composeRemainingDeck(publicState: PublicGameState): number[] {
  const composition = createFullComposition(publicState.rules.deckCount)
  const observed = new Map<string, true>()

  const visibleCards = [
    ...(publicState.exposedCards ?? []),
    ...(publicState.dealerUpcard ? [publicState.dealerUpcard] : []),
    ...publicState.hands.flatMap((hand) => hand.cards.filter((card) => card.faceUp).map((card) => ({ id: card.id, rank: card.rank, suit: card.suit }))),
  ]

  for (const card of visibleCards) {
    if (!card.rank || observed.has(card.id)) continue
    observed.set(card.id, true)
    const rank = normalizeRank(card.rank)
    const index = RANKS.indexOf(rank)
    if (index >= 0) composition[index] = Math.max(0, composition[index] - 1)
  }

  return composition
}

export function compositionBeforeCurrentDeal(publicState: PublicGameState): number[] {
  const composition = composeRemainingDeck(publicState)
  const visibleCards = [
    ...publicState.dealerCardsVisible,
    ...publicState.hands.flatMap((hand) => hand.cards
      .filter((card) => card.faceUp)
      .map((card) => ({ id: card.id, rank: card.rank, suit: card.suit }))),
  ]
  const restored = new Set<string>()
  for (const card of visibleCards) {
    if (!card.rank || restored.has(card.id)) continue
    restored.add(card.id)
    const rank = normalizeRank(card.rank)
    composition[RANKS.indexOf(rank)] += 1
  }
  return composition
}

function handState(hand: HandView) {
  let low = 0
  let aces = 0
  for (const card of hand.cards) {
    if (!card.rank) continue
    const rank = normalizeRank(card.rank)
    if (rank === 'A') {
      aces += 1
      low += 1
    } else {
      low += rankValue(rank)
    }
  }
  const high = aces > 0 && low + 10 <= 21 ? low + 10 : low
  return { low, high, aces }
}

function totalAndSoft(low: number, aces: number): { total: number; soft: boolean } {
  const highAvailable = aces > 0 && low + 10 <= 21
  const total = highAvailable ? low + 10 : low
  return { total, soft: highAvailable }
}

function drawRank(composition: number[], rankIndex: number): number[] {
  const next = [...composition]
  next[rankIndex] -= 1
  return next
}

function probability(composition: number[], rankIndex: number): number {
  const total = composition.reduce((sum, count) => sum + count, 0)
  return total > 0 ? composition[rankIndex] / total : 0
}

function initialHolePosterior(
  composition: number[],
  upcard: CardRank,
  dealerPeeked: boolean,
): number[] {
  const posterior = [...composition]
  if (dealerPeeked && upcard === 'A') posterior[RANKS.indexOf('T')] = 0
  if (dealerPeeked && upcard === 'T') posterior[RANKS.indexOf('A')] = 0

  const total = posterior.reduce((sum, count) => sum + count, 0)
  if (total <= 0) throw new RangeError('No dealer hole-card outcomes remain for this public state.')
  return posterior.map((count) => count / total)
}

interface PlayerDrawBranch {
  rankIndex: number
  probability: number
  composition: number[]
  holePosterior: number[]
}

function playerDrawBranches(composition: number[], holePosterior: number[]): PlayerDrawBranch[] {
  const totalCards = composition.reduce((sum, count) => sum + count, 0)
  const playerCards = totalCards - 1
  if (playerCards <= 0) return []

  const branches: PlayerDrawBranch[] = []
  for (let rankIndex = 0; rankIndex < RANKS.length; rankIndex += 1) {
    let branchProbability = 0
    const unnormalizedPosterior = holePosterior.map((holeProbability, holeIndex) => {
      const available = composition[rankIndex] - (rankIndex === holeIndex ? 1 : 0)
      const weight = holeProbability * Math.max(0, available) / playerCards
      branchProbability += weight
      return weight
    })
    if (branchProbability <= 0) continue

    branches.push({
      rankIndex,
      probability: branchProbability,
      composition: drawRank(composition, rankIndex),
      holePosterior: unnormalizedPosterior.map((weight) => weight / branchProbability),
    })
  }
  return branches
}

interface DealerDistribution {
  bust: number
  blackjack: number
  totals: Record<number, number>
}

const dealerMemo = new Map<string, DealerDistribution>()

// On large shoes a low total can expand into millions of recursive states.
// Bound each synchronous UI calculation, including all of its sub-analyses.
// A partial search must never be displayed as an exact result.
class AnalysisLimit extends Error {}
let remainingWork = Infinity

export function limitedAnalysis<T>(calculate: () => T, limit = 60_000): T | null {
  const previous = remainingWork
  remainingWork = Math.min(previous, limit)
  if (dealerMemo.size > 100_000) dealerMemo.clear()
  try {
    return calculate()
  } catch (error) {
    if (error instanceof AnalysisLimit) return null
    throw error
  } finally {
    remainingWork = previous
  }
}

export interface DealerOutcomeAnalysis extends DealerDistribution {
  totalProbability: number
}

function mergeDealer(a: DealerDistribution, weight: number): DealerDistribution {
  const totals: Record<number, number> = {}
  for (const [total, probabilityValue] of Object.entries(a.totals)) {
    totals[Number(total)] = (totals[Number(total)] ?? 0) + probabilityValue * weight
  }
  return { bust: a.bust * weight, blackjack: a.blackjack * weight, totals }
}

function dealerDistribution(
  composition: number[],
  upcardRank: CardRank,
  hitSoft17: boolean,
): DealerDistribution {
  const key = `${composition.join(',')}|${upcardRank}|${hitSoft17}`
  const cached = dealerMemo.get(key)
  if (cached) return cached

  const up = rankValue(upcardRank)
  const upAces = upcardRank === 'A' ? 1 : 0
  const upLow = upcardRank === 'A' ? 1 : up
  const result: DealerDistribution = { bust: 0, blackjack: 0, totals: {} }

  for (let holeIndex = 0; holeIndex < RANKS.length; holeIndex += 1) {
    const holeWeight = probability(composition, holeIndex)
    if (holeWeight <= 0) continue

    const holeRank = RANKS[holeIndex]
    const holeValue = rankValue(holeRank)
    const holeAces = holeRank === 'A' ? 1 : 0
    const low = upLow + (holeRank === 'A' ? 1 : holeValue)
    const aces = upAces + holeAces
    const afterHole = drawRank(composition, holeIndex)

    if ((upcardRank === 'A' && holeRank === 'T') || (upcardRank === 'T' && holeRank === 'A')) {
      result.blackjack += holeWeight
      continue
    }

    const draw = dealerDraw(afterHole, low, aces, hitSoft17)
    const merged = mergeDealer(draw, holeWeight)
    result.bust += merged.bust
    for (const [total, probabilityValue] of Object.entries(merged.totals)) {
      result.totals[Number(total)] = (result.totals[Number(total)] ?? 0) + probabilityValue
    }
  }

  const totalProbability = result.bust + result.blackjack +
    Object.values(result.totals).reduce((sum, value) => sum + value, 0)
  if (Math.abs(totalProbability - 1) > 1e-10) {
    throw new Error(`Dealer outcome probabilities must sum to one; got ${totalProbability}.`)
  }

  dealerMemo.set(key, result)
  return result
}

function dealerDistributionGivenHole(
  composition: number[],
  upcardRank: CardRank,
  holePosterior: number[],
  hitSoft17: boolean,
): DealerDistribution {
  const key = `${composition.join(',')}|${upcardRank}|${holePosterior.map((value) => value.toPrecision(14)).join(',')}|${hitSoft17}`
  const cached = dealerMemo.get(key)
  if (cached) return cached

  const up = rankValue(upcardRank)
  const upAces = upcardRank === 'A' ? 1 : 0
  const upLow = upcardRank === 'A' ? 1 : up
  const result: DealerDistribution = { bust: 0, blackjack: 0, totals: {} }

  for (let holeIndex = 0; holeIndex < RANKS.length; holeIndex += 1) {
    const holeWeight = holePosterior[holeIndex] ?? 0
    if (holeWeight <= 0) continue

    const holeRank = RANKS[holeIndex]
    const holeAces = holeRank === 'A' ? 1 : 0
    const holeValue = rankValue(holeRank)
    const low = upLow + (holeRank === 'A' ? 1 : holeValue)
    const aces = upAces + holeAces
    if (composition[holeIndex] <= 0) {
      throw new RangeError('The dealer hole-card posterior is inconsistent with remaining composition.')
    }
    const afterHole = drawRank(composition, holeIndex)
    if ((upcardRank === 'A' && holeRank === 'T') || (upcardRank === 'T' && holeRank === 'A')) {
      result.blackjack += holeWeight
      continue
    }

    const dealer = dealerDraw(afterHole, low, aces, hitSoft17)
    result.bust += dealer.bust * holeWeight
    result.blackjack += dealer.blackjack * holeWeight
    for (const [total, probabilityValue] of Object.entries(dealer.totals)) {
      result.totals[Number(total)] = (result.totals[Number(total)] ?? 0) + probabilityValue * holeWeight
    }
  }

  const totalProbability = result.bust + result.blackjack +
    Object.values(result.totals).reduce((sum, value) => sum + value, 0)
  if (Math.abs(totalProbability - 1) > 1e-10) {
    throw new Error(`Conditional dealer outcome probabilities must sum to one; got ${totalProbability}.`)
  }
  dealerMemo.set(key, result)
  return result
}

function dealerDraw(
  composition: number[],
  low: number,
  aces: number,
  hitSoft17: boolean,
): DealerDistribution {
  if (--remainingWork < 0) throw new AnalysisLimit()
  const key = `${composition.join(',')}|${low}|${aces}|${hitSoft17}`
  const cached = dealerMemo.get(key)
  if (cached) return cached

  const state = totalAndSoft(low, aces)
  if (state.total > 21) {
    const result = { bust: 1, blackjack: 0, totals: {} }
    dealerMemo.set(key, result)
    return result
  }
  if (state.total > 17 || (state.total === 17 && (!state.soft || !hitSoft17))) {
    const result = { bust: 0, blackjack: 0, totals: { [state.total]: 1 } }
    dealerMemo.set(key, result)
    return result
  }

  const totalCards = composition.reduce((sum, count) => sum + count, 0)
  if (totalCards === 0) {
    const result = { bust: 0, blackjack: 0, totals: { [state.total]: 1 } }
    dealerMemo.set(key, result)
    return result
  }

  const result: DealerDistribution = { bust: 0, blackjack: 0, totals: {} }
  for (let rankIndex = 0; rankIndex < RANKS.length; rankIndex += 1) {
    const weight = probability(composition, rankIndex)
    if (weight <= 0) continue
    const rank = RANKS[rankIndex]
    const nextAces = aces + (rank === 'A' ? 1 : 0)
    const nextLow = low + (rank === 'A' ? 1 : rankValue(rank))
    const next = dealerDraw(
      drawRank(composition, rankIndex),
      nextLow,
      nextAces,
      hitSoft17,
    )
    result.bust += next.bust * weight
    result.blackjack += next.blackjack * weight
    for (const [total, probabilityValue] of Object.entries(next.totals)) {
      result.totals[Number(total)] = (result.totals[Number(total)] ?? 0) + probabilityValue * weight
    }
  }

  dealerMemo.set(key, result)
  return result
}

function outcomeAgainstDealer(playerTotal: number, dealer: DealerDistribution): OutcomeDistribution {
  let win = 0
  let lose = dealer.blackjack
  let push = 0

  if (playerTotal > 21) {
    return { win: 0, lose: 1, push: 0, bust: 1, ev: -1 }
  }

  win += dealer.bust
  for (const [dealerTotalText, probabilityValue] of Object.entries(dealer.totals)) {
    const dealerTotal = Number(dealerTotalText)
    if (playerTotal > dealerTotal) win += probabilityValue
    else if (playerTotal < dealerTotal) lose += probabilityValue
    else push += probabilityValue
  }

  const sum = win + lose + push
  if (sum > 0) {
    win /= sum
    lose /= sum
    push /= sum
  }

  return { win, lose, push, bust: 0, ev: win - lose }
}

export function insuranceProbability(publicState: PublicGameState): number {
  const composition = composeRemainingDeck(publicState)
  const remaining = composition.reduce((sum, count) => sum + count, 0)
  const tenValueCount = composition[RANKS.indexOf('T')] ?? 0
  return remaining > 0 ? tenValueCount / remaining : 0
}

export function analyzeDealerOutcomes(publicState: PublicGameState): DealerOutcomeAnalysis | null {
  const upcard = publicState.dealerUpcard?.rank
  if (!upcard) return null
  const distribution = dealerDistribution(
    composeRemainingDeck(publicState),
    normalizeRank(upcard),
    publicState.rules.hitSoft17,
  )
  const totalProbability = distribution.bust + distribution.blackjack +
    Object.values(distribution.totals).reduce((sum, value) => sum + value, 0)
  return { ...distribution, totalProbability }
}

export function compareDealerRules(publicState: PublicGameState, hand: HandView) {
  const composition = composeRemainingDeck(publicState)
  return ([false, true] as const).map((hitSoft17) => {
    const profileState: PublicGameState = {
      ...publicState,
      rules: { ...publicState.rules, hitSoft17 },
    }
    const analysis = analyzeComposition(composition, profileState, hand)
    return {
      rule: hitSoft17 ? 'H17' as const : 'S17' as const,
      recommended: analysis.recommended,
      actions: analysis.actions,
    }
  })
}

export function analyzeObservableActions(publicState: PublicGameState, hand: HandView): EVAnalysis {
  const composition = composeRemainingDeck(publicState)
  return analyzeComposition(composition, publicState, hand)
}

export function analyzeCompositionTable(
  preDealComposition: number[],
  publicState: PublicGameState,
  family: StartingHandFamily,
  dealerUpcardOverride?: string,
): CompositionEVTable {
  if (
    preDealComposition.length !== RANKS.length ||
    preDealComposition.some((count) => !Number.isSafeInteger(count) || count < 0) ||
    preDealComposition.reduce((sum, count) => sum + count, 0) === 0
  ) {
    throw new RangeError('Pre-deal composition must contain ten non-negative rank counts and at least one card.')
  }
  const upcardText = dealerUpcardOverride ?? publicState.dealerUpcard?.rank
  if (!upcardText) throw new RangeError('A dealer upcard is required to calculate a starting-hand table.')
  const upcard = normalizeRank(upcardText)
  const candidates = startingHands(family)
  const tableState: PublicGameState = {
    ...publicState,
    // Hypothetical table rows use a one-cent unit independent of live funds.
    bankrollCents: publicState.rules.maxSplitHands * 2,
    hands: [],
    focusedHandIndex: 0,
    dealerUpcard: { id: 'composition-table-upcard', rank: upcard, suit: null },
    dealerCardsVisible: [{ id: 'composition-table-upcard', rank: upcard, suit: null }],
    stage: 'playing',
  }
  const hitMemo = new Map<string, ActionEV>()
  let exhausted = false

  return {
    family,
    dealerUpcard: upcard,
    rows: candidates.map(({ label, cards }) => {
      const composition = [...preDealComposition]
      if (composition.reduce((sum, count) => sum + count, 0) < 5) {
        return {
          label,
          startingCards: cards,
          analysis: null,
          unavailableReason: 'Fewer than five cards remain to deal the starting hand, dealer upcard, hole card, and a player draw.',
        }
      }
      const requiredCards = [upcard, ...cards]
      for (const rank of requiredCards) {
        const index = RANKS.indexOf(rank)
        if (composition[index] <= 0) {
          return {
            label,
            startingCards: cards,
            analysis: null,
            unavailableReason: 'The pre-deal composition does not contain the dealer upcard and starting hand.',
          }
        }
        composition[index] -= 1
      }

      if (composition.reduce((sum, count) => sum + count, 0) < 2) {
        return {
          label,
          startingCards: cards,
          analysis: null,
          unavailableReason: 'Fewer than two unseen cards remain for the dealer hole card and a player draw.',
        }
      }

      const compatibleHoleCount = composition.reduce((sum, count, index) => {
        if (tableState.dealerUpcard?.rank === 'A' && RANKS[index] === 'T') return sum
        if (tableState.dealerUpcard?.rank === 'T' && RANKS[index] === 'A') return sum
        return sum + count
      }, 0)
      if (compatibleHoleCount === 0) {
        return {
          label,
          startingCards: cards,
          analysis: null,
          unavailableReason: 'No dealer hole-card outcome remains after conditioning on the peek.',
        }
      }

      const hand = startingHandView(cards, family, publicState.rules.lateSurrender)
      let analysis: EVAnalysis | null = null
      if (!exhausted) {
        try {
          analysis = analyzeComposition(composition, tableState, hand, hitMemo)
        } catch (error) {
          if (!(error instanceof AnalysisLimit)) throw error
          exhausted = true
        }
      }
      return {
        label, startingCards: cards, analysis,
        unavailableReason: analysis ? null : 'Calculation limit reached.',
      }
    }),
  }
}

function startingHands(family: StartingHandFamily): Array<{ label: string; cards: [CardRank, CardRank] }> {
  if (family === 'soft') {
    return Array.from({ length: 8 }, (_, index) => {
      const total = index + 13
      const second = String(total - 11) as CardRank
      return { label: `Soft ${total}`, cards: ['A', second] }
    })
  }
  if (family === 'pairs') {
    return [
      ...RANKS.slice(1).map((rank) => ({
        label: `${rank === 'T' ? '10' : rank}s`,
        cards: [rank, rank] as [CardRank, CardRank],
      })),
      { label: 'Aces', cards: ['A', 'A'] },
    ]
  }
  return Array.from({ length: 16 }, (_, index) => {
    const total = index + 5
    const first = total <= 12 ? 2 : total - 10
    const second = total - first
    const rankForValue = (value: number): CardRank => value === 10 ? 'T' : String(value) as CardRank
    return {
      label: `Hard ${total}`,
      cards: [rankForValue(first), rankForValue(second)],
    }
  })
}

function startingHandView(
  cards: [CardRank, CardRank],
  family: StartingHandFamily,
  allowSurrender: boolean,
): HandView {
  const cardViews = cards.map((rank, index) => ({
    id: `composition-table-${family}-${rank}-${index}`,
    faceUp: true,
    rank,
    suit: index === 0 ? 'h' : 'd',
  }))
  const hand: HandView = {
    id: `composition-table-${family}-${cards.join('-')}`,
    betCents: 1,
    cards: cardViews,
    total: 0,
    isSoft: family === 'soft',
    blackjack: false,
    busted: false,
    allowDouble: true,
    allowSplit: family === 'pairs',
    allowSurrender,
    splitCount: 0,
    fromSplit: false,
    fromAceSplit: false,
    hasAces: family === 'pairs' && cards[0] === 'A',
    winner: null,
    isFocused: true,
  }
  const total = handState(hand)
  hand.total = totalAndSoft(total.low, total.aces).total
  return hand
}

export function analyzeComposition(
  composition: number[],
  publicState: PublicGameState,
  hand: HandView,
  sharedHitMemo?: Map<string, ActionEV>,
): EVAnalysis {
  // Standalone engine callers also need a bound on multi-deck recursion.
  if (publicState.rules.deckCount > 1 && remainingWork === Infinity) {
    const result = limitedAnalysis(() => analyzeComposition(composition, publicState, hand, sharedHitMemo))
    if (!result) throw new AnalysisLimit('Multi-deck calculation limit reached.')
    return result
  }
  if (
    composition.length !== RANKS.length ||
    composition.some((count) => !Number.isSafeInteger(count) || count < 0) ||
    composition.reduce((sum, count) => sum + count, 0) === 0
  ) {
    throw new RangeError('Card composition must contain ten non-negative rank counts and at least one unseen card.')
  }

  const upcard = publicState.dealerUpcard?.rank
  if (!upcard) {
    return {
      method: 'exact-finite-deck',
      recommended: 'stand',
      actions: [],
      unavailableActions: ['split', 'surrender'],
      uncertainty: 'No dealer upcard is observable, so exact EV cannot be evaluated.',
    }
  }

  const normalizedUpcard = normalizeRank(upcard)
  const legal = legalPlayActions(hand, hand.betCents, publicState.bankrollCents)
  const initial = handState(hand)
  const holePosterior = initialHolePosterior(
    composition,
    normalizedUpcard,
    publicState.stage === 'playing',
  )
  const memo = sharedHitMemo ?? new Map<string, ActionEV>()
  const stand = standAction(
    composition,
    normalizedUpcard,
    initial.low,
    initial.aces,
    publicState.rules.hitSoft17,
    holePosterior,
    hand.blackjack,
    payoutRate(publicState.rules.blackjackPayout),
  )
  const initialTotal = totalAndSoft(initial.low, initial.aces).total
  const actions: ActionEV[] = [stand]
  if (!hand.blackjack && initialTotal < 21 && (legal.includes('hit') || publicState.rules.hitSplitAces)) {
    actions.push(hitAction(
      composition,
      normalizedUpcard,
      initial.low,
      initial.aces,
      publicState.rules.hitSoft17,
      holePosterior,
      memo,
    ))
  }

  if (
    !hand.blackjack &&
    legal.includes('double') &&
    canDoubleTotal(publicState.rules.doubleRule, initialTotal, hand.isSoft) &&
    hand.cards.length === 2 &&
    (!hand.fromSplit || publicState.rules.doubleAfterSplit)
  ) {
    actions.push(doubleAction(
      composition,
      normalizedUpcard,
      initial.low,
      initial.aces,
      publicState.rules.hitSoft17,
      holePosterior,
    ))
  }
  if (
    !hand.fromSplit && hand.allowSurrender &&
    publicState.rules.lateSurrender &&
    publicState.stage === 'playing' &&
    hand.cards.length === 2 &&
    !hand.blackjack
  ) {
    actions.push({
      action: 'surrender',
      ev: -0.5,
      distribution: { win: 0, lose: 1, push: 0, bust: 0, ev: -0.5 },
      exact: true,
      uncertainty: 'Exact late-surrender value after the dealer has checked and does not have blackjack.',
    })
  }
  const pairRank = splitPairRank(hand)
  const splitDepthAllowed = publicState.hands.length < publicState.rules.maxSplitHands &&
    hand.splitCount < publicState.rules.maxSplitHands - 1 &&
    (!hand.fromAceSplit || publicState.rules.resplitAces)
  let splitUnavailable = false
  if (legal.includes('split') && pairRank && splitDepthAllowed) {
    const splitAction = analyzeSplitAction(
      composition,
      normalizedUpcard,
      holePosterior,
      publicState,
      hand,
    )
    if (splitAction) actions.push(splitAction)
    else splitUnavailable = true
  }

  const best = actions.reduce((current, candidate) => candidate.ev > current.ev ? candidate : current)
  const unavailableActions: EVAnalysis['unavailableActions'] = splitUnavailable ? ['split'] : []
  const peekCondition = publicState.stage === 'playing' &&
    (normalizedUpcard === 'A' || normalizedUpcard === 'T')
    ? ' The hole-card distribution is conditioned on the dealer peek ruling out blackjack.'
    : ''

  return {
    method: 'exact-finite-deck',
    recommended: best.action,
    actions,
    unavailableActions,
    uncertainty: [
      `Hit/stand/double EV is recursively exact for the observable composition under ${publicState.rules.hitSoft17 ? 'H17' : 'S17'}.`,
      ...(publicState.rules.lateSurrender ? ['Late surrender is evaluated after the dealer peek.'] : []),
      ...(unavailableActions.length > 0
        ? ['Exact split EV could not be calculated within the solver limits and was excluded from the recommendation.']
        : []),
      peekCondition.trim(),
    ].filter(Boolean).join(' '),
  }
}

function standAction(
  composition: number[],
  upcard: CardRank,
  low: number,
  aces: number,
  hitSoft17: boolean,
  holePosterior: number[],
  natural = false,
  naturalRate = 1.5,
): ActionEV {
  const { total } = totalAndSoft(low, aces)
  const dealer = dealerDistributionGivenHole(composition, upcard, holePosterior, hitSoft17)
  const distribution = natural
    ? {
      win: 1 - dealer.blackjack,
      lose: 0,
      push: dealer.blackjack,
      bust: 0,
      ev: (1 - dealer.blackjack) * naturalRate,
    }
    : outcomeAgainstDealer(total, dealer)
  return {
    action: 'stand',
    ev: distribution.ev,
    distribution,
    exact: true,
    uncertainty: 'Exact finite-deck dealer enumeration with natural-blackjack payout and push handling.',
  }
}

function hitAction(
  composition: number[],
  upcard: CardRank,
  low: number,
  aces: number,
  hitSoft17: boolean,
  holePosterior: number[],
  memo: Map<string, ActionEV>,
): ActionEV {
  const key = `${composition.join(',')}|${upcard}|${low}|${aces}|${holePosterior.map((value) => value.toPrecision(14)).join(',')}|${hitSoft17}`
  const cached = memo.get(key)
  if (cached) return cached

  const totalCards = composition.reduce((sum, count) => sum + count, 0)
  if (totalCards <= 1) {
    const stand = standAction(composition, upcard, low, aces, hitSoft17, holePosterior)
    memo.set(key, stand)
    return stand
  }

  const { total } = totalAndSoft(low, aces)
  if (total >= 21) {
    const distribution = total > 21
      ? { win: 0, lose: 1, push: 0, bust: 1, ev: -1 }
      : outcomeAgainstDealer(total, dealerDistributionGivenHole(composition, upcard, holePosterior, hitSoft17))
    const terminal: ActionEV = {
      action: 'hit',
      ev: distribution.ev,
      distribution,
      exact: true,
      uncertainty: 'The player cannot improve this total by hitting.',
    }
    memo.set(key, terminal)
    return terminal
  }

  let ev = 0
  let win = 0
  let lose = 0
  let push = 0
  let bust = 0
  for (const branch of playerDrawBranches(composition, holePosterior)) {
    const { rankIndex, probability: weight, composition: nextComposition, holePosterior: nextHolePosterior } = branch
    const rank = RANKS[rankIndex]
    const nextAces = aces + (rank === 'A' ? 1 : 0)
    const nextLow = low + (rank === 'A' ? 1 : rankValue(rank))
    const nextTotal = totalAndSoft(nextLow, nextAces).total
    const result = nextTotal > 21
      ? { ev: -1, distribution: { win: 0, lose: 1, push: 0, bust: 1, ev: -1 } }
      : bestContinuation(nextComposition, upcard, nextLow, nextAces, hitSoft17, nextHolePosterior, memo)

    ev += weight * result.ev
    win += weight * result.distribution.win
    lose += weight * result.distribution.lose
    push += weight * result.distribution.push
    bust += weight * result.distribution.bust
  }

  const result: ActionEV = {
    action: 'hit',
    ev,
    distribution: { win, lose, push, bust, ev },
    exact: true,
    uncertainty: 'Exact finite-deck hit recursion with optimal hit/stand continuation.',
  }
  memo.set(key, result)
  return result
}

function bestContinuation(
  composition: number[],
  upcard: CardRank,
  low: number,
  aces: number,
  hitSoft17: boolean,
  holePosterior: number[],
  memo: Map<string, ActionEV>,
): { ev: number; distribution: OutcomeDistribution } {
  const stand = standAction(composition, upcard, low, aces, hitSoft17, holePosterior)
  const total = totalAndSoft(low, aces).total
  if (total >= 21) return { ev: stand.ev, distribution: stand.distribution }
  const hit = hitAction(composition, upcard, low, aces, hitSoft17, holePosterior, memo)
  return hit.ev > stand.ev
    ? { ev: hit.ev, distribution: hit.distribution }
    : { ev: stand.ev, distribution: stand.distribution }
}

function doubleAction(
  composition: number[],
  upcard: CardRank,
  low: number,
  aces: number,
  hitSoft17: boolean,
  holePosterior: number[],
): ActionEV {
  let ev = 0
  let win = 0
  let lose = 0
  let push = 0
  let bust = 0

  for (const branch of playerDrawBranches(composition, holePosterior)) {
    const { rankIndex, probability: weight, composition: nextComposition, holePosterior: nextHolePosterior } = branch
    const rank = RANKS[rankIndex]
    const nextAces = aces + (rank === 'A' ? 1 : 0)
    const nextLow = low + (rank === 'A' ? 1 : rankValue(rank))
    const nextTotal = totalAndSoft(nextLow, nextAces).total
    const outcome = nextTotal > 21
      ? { win: 0, lose: 1, push: 0, bust: 1, ev: -1 }
      : outcomeAgainstDealer(nextTotal, dealerDistributionGivenHole(nextComposition, upcard, nextHolePosterior, hitSoft17))

    ev += weight * outcome.ev * 2
    win += weight * outcome.win
    lose += weight * outcome.lose
    push += weight * outcome.push
    bust += weight * outcome.bust
  }

  return {
    action: 'double',
    ev,
    distribution: { win, lose, push, bust, ev },
    exact: true,
    uncertainty: 'Exact finite-deck one-card double-down under the configured table rules.',
  }
}

interface SplitHandState {
  low: number
  aces: number
  cardCount: number
  splitCardValue: number | null
  pairValue: number | null
  splitCount: number
  fromSplit: boolean
  fromAceSplit: boolean
  wagerUnits: number
  wagerCents: number
  finished: boolean
  busted: boolean
}

interface RoundValue {
  ev: number
  win: number
  lose: number
  push: number
  bust: number
}

function emptyRoundValue(): RoundValue {
  return { ev: 0, win: 0, lose: 0, push: 0, bust: 0 }
}

function addWeightedRoundValue(result: RoundValue, value: RoundValue, weight: number): void {
  result.ev += value.ev * weight
  result.win += value.win * weight
  result.lose += value.lose * weight
  result.push += value.push * weight
  result.bust += value.bust * weight
}

function createSplitHand(rank: CardRank, splitCount: number, wagerCents: number): SplitHandState {
  const ace = rank === 'A'
  return {
    low: ace ? 1 : rankValue(rank),
    aces: ace ? 1 : 0,
    cardCount: 1,
    splitCardValue: rankValue(rank),
    pairValue: null,
    splitCount,
    fromSplit: true,
    fromAceSplit: ace,
    wagerUnits: 1,
    wagerCents,
    finished: false,
    busted: false,
  }
}

function splitPairRank(hand: HandView): CardRank | null {
  if (hand.cards.length !== 2 || !hand.cards[0].rank || !hand.cards[1].rank) return null
  const first = normalizeRank(hand.cards[0].rank)
  const second = normalizeRank(hand.cards[1].rank)
  return rankValue(first) === rankValue(second) ? first : null
}

function analyzeSplitAction(
  composition: number[],
  upcard: CardRank,
  holePosterior: number[],
  publicState: PublicGameState,
  hand: HandView,
): ActionEV | null {
  const pairRank = splitPairRank(hand)
  if (!pairRank) throw new Error('Split EV requires a visible, value-matched pair.')
  if (composition.reduce((sum, count) => sum + count, 0) <= 2) return null
  const initialDepth = hand.splitCount + 1
  const original = createSplitHand(pairRank, initialDepth, hand.betCents)
  const sibling = createSplitHand(pairRank, initialDepth, hand.betCents)
  const hands = [original, sibling]
  const memo = new Map<string, RoundValue>()
  let result: RoundValue
  try {
    result = splitDealCards(
      hands,
      0,
      composition,
      holePosterior,
      upcard,
      publicState,
      memo,
    )
  } catch (error) {
    if (error instanceof SplitAnalysisLimitError) return null
    throw error
  }

  return {
    action: 'split',
    ev: result.ev,
    distribution: {
      win: result.win,
      lose: result.lose,
      push: result.push,
      bust: result.bust,
      ev: result.ev,
    },
    distributionUnit: 'expected-hand-counts',
    exact: true,
    uncertainty: 'Exact finite-deck split/resplit round recursion; outcome values are expected hand counts, and EV is per original wager unit.',
  }
}

function splitDealCards(
  hands: SplitHandState[],
  handIndex: number,
  composition: number[],
  holePosterior: number[],
  upcard: CardRank,
  publicState: PublicGameState,
  memo: Map<string, RoundValue>,
): RoundValue {
  const branches = playerDrawBranches(composition, holePosterior)
  const result = emptyRoundValue()
  for (const branch of branches) {
    const rank = RANKS[branch.rankIndex]
    const drawnHand = {
      ...hands[handIndex],
      low: hands[handIndex].low + (rank === 'A' ? 1 : rankValue(rank)),
      aces: hands[handIndex].aces + (rank === 'A' ? 1 : 0),
      cardCount: hands[handIndex].cardCount + 1,
      pairValue: rankValue(rank) === hands[handIndex].splitCardValue
        ? hands[handIndex].splitCardValue
        : null,
    }
    const nextHands = hands.map((current, index) => index === handIndex ? drawnHand : current)
    const nextIndex = nextHands.findIndex((h) => h.cardCount === 1)
    const next = nextIndex >= 0
      ? splitDealCards(nextHands, nextIndex, branch.composition, branch.holePosterior, upcard, publicState, memo)
      : solveSplitRound(nextHands, branch.composition, branch.holePosterior, upcard, publicState, memo)
    addWeightedRoundValue(result, next, branch.probability)
  }
  return result
}

function solveSplitRound(
  hands: SplitHandState[],
  composition: number[],
  holePosterior: number[],
  upcard: CardRank,
  publicState: PublicGameState,
  memo: Map<string, RoundValue>,
): RoundValue {
  const key = [
    composition.join(','),
    holePosterior.map((value) => value.toPrecision(12)).join(','),
    hands.map((hand) => [
      hand.low, hand.aces, hand.cardCount, hand.splitCount, Number(hand.fromSplit),
      hand.splitCardValue, hand.pairValue, Number(hand.fromAceSplit), hand.wagerUnits,
      Number(hand.finished), Number(hand.busted),
    ].join(':')).join(';'),
  ].join('|')
  const cached = memo.get(key)
  if (cached) return cached
  if (memo.size >= MAX_SPLIT_ANALYSIS_STATES) throw new SplitAnalysisLimitError()

  const handIndex = hands.findIndex((hand) => !hand.finished)
  if (handIndex < 0) {
    const value = settleSplitRound(hands, composition, holePosterior, upcard, publicState.rules.hitSoft17)
    memo.set(key, value)
    return value
  }

  const current = hands[handIndex]
  const { total, soft } = totalAndSoft(current.low, current.aces)
  const isPair = current.cardCount === 2 && current.pairValue !== null
  const pairRank = isPair && current.pairValue !== null
    ? current.pairValue === 11 ? 'A' : normalizeRank(String(current.pairValue))
    : null
  // The first unit is already committed. Re-splits and doubles need
  // enough remaining chips to place one more unit.
  const committed = hands.reduce((sum, h) => sum + h.wagerUnits, 0)
  const canAddWager = publicState.bankrollCents >= committed * current.wagerCents
  const splitAllowed = canAddWager && pairRank !== null &&
    hands.length + Math.max(0, publicState.hands.length - 1) < publicState.rules.maxSplitHands &&
    current.splitCount < publicState.rules.maxSplitHands - 1 &&
    (!current.fromAceSplit || publicState.rules.resplitAces)
  const aceLocked = current.fromAceSplit &&
    !publicState.rules.hitSplitAces &&
    !splitAllowed

  if (total >= 21 || aceLocked) {
    const done = replaceSplitHand(hands, handIndex, { ...current, finished: true, busted: total > 21 })
    const value = solveSplitRound(done, composition, holePosterior, upcard, publicState, memo)
    memo.set(key, value)
    return value
  }

  const choices: RoundValue[] = []
  const standHands = replaceSplitHand(hands, handIndex, { ...current, finished: true })
  choices.push(solveSplitRound(standHands, composition, holePosterior, upcard, publicState, memo))

  const canHit = !current.fromAceSplit || publicState.rules.hitSplitAces
  const canDraw = canHit && composition.reduce((sum, count) => sum + count, 0) > 1
  if (canDraw) {
    const hitValue = emptyRoundValue()
    for (const branch of playerDrawBranches(composition, holePosterior)) {
      const rank = RANKS[branch.rankIndex]
      const nextHand = {
        ...current,
        low: current.low + (rank === 'A' ? 1 : rankValue(rank)),
        aces: current.aces + (rank === 'A' ? 1 : 0),
        cardCount: current.cardCount + 1,
        pairValue: null,
      }
      const nextTotal = totalAndSoft(nextHand.low, nextHand.aces).total
      const nextHands = replaceSplitHand(hands, handIndex, {
        ...nextHand,
        finished: nextTotal >= 21,
        busted: nextTotal > 21,
      })
      const next = solveSplitRound(nextHands, branch.composition, branch.holePosterior, upcard, publicState, memo)
      addWeightedRoundValue(hitValue, next, branch.probability)
    }
    choices.push(hitValue)
  }

  const canDouble = canAddWager && canDraw && current.cardCount === 2 &&
    canDoubleTotal(publicState.rules.doubleRule, total, soft) &&
    (!current.fromSplit || publicState.rules.doubleAfterSplit)
  if (canDouble) {
    const doubleValue = emptyRoundValue()
    for (const branch of playerDrawBranches(composition, holePosterior)) {
      const rank = RANKS[branch.rankIndex]
      const nextHand = {
        ...current,
        low: current.low + (rank === 'A' ? 1 : rankValue(rank)),
        aces: current.aces + (rank === 'A' ? 1 : 0),
        cardCount: current.cardCount + 1,
        pairValue: null,
        wagerUnits: current.wagerUnits * 2,
        finished: true,
      }
      const nextTotal = totalAndSoft(nextHand.low, nextHand.aces).total
      const nextHands = replaceSplitHand(hands, handIndex, { ...nextHand, busted: nextTotal > 21 })
      const next = solveSplitRound(nextHands, branch.composition, branch.holePosterior, upcard, publicState, memo)
      addWeightedRoundValue(doubleValue, next, branch.probability)
    }
    choices.push(doubleValue)
  }

  if (splitAllowed && pairRank && composition.reduce((sum, count) => sum + count, 0) > 2) {
    const splitHand = { ...createSplitHand(pairRank, current.splitCount + 1, current.wagerCents), wagerUnits: current.wagerUnits }
    const splitSibling = { ...splitHand }
    const splitHands = [...replaceSplitHand(hands, handIndex, splitHand), splitSibling]
    choices.push(splitDealCards(splitHands, handIndex, composition, holePosterior, upcard, publicState, memo))
  }

  const value = choices.reduce((best, candidate) => candidate.ev > best.ev ? candidate : best)
  memo.set(key, value)
  return value
}

function replaceSplitHand(
  hands: SplitHandState[],
  index: number,
  hand: SplitHandState,
): SplitHandState[] {
  return hands.map((current, handIndex) => handIndex === index ? hand : current)
}

function settleSplitRound(
  hands: SplitHandState[],
  composition: number[],
  holePosterior: number[],
  upcard: CardRank,
  hitSoft17: boolean,
): RoundValue {
  const dealer = dealerDistributionGivenHole(composition, upcard, holePosterior, hitSoft17)
  const result = emptyRoundValue()
  for (const hand of hands) {
    if (hand.busted) {
      result.ev -= hand.wagerUnits
      result.lose += 1
      result.bust += 1
      continue
    }

    const total = totalAndSoft(hand.low, hand.aces).total
    const settled = outcomeAgainstDealer(total, dealer)
    result.ev += settled.ev * hand.wagerUnits
    result.win += settled.win
    result.lose += settled.lose
    result.push += settled.push
  }
  return result
}

export function effectOfRemoval(publicState: PublicGameState, hand: HandView): Array<{ rank: CardRank; evChange: number }> {
  const baseline = analyzeObservableActions(publicState, hand)
  const baselineEv = baseline.actions.find((action) => action.action === baseline.recommended)?.ev ?? 0
  const remaining = composeRemainingDeck(publicState)

  return RANKS.map((rank) => {
    const rankIndex = RANKS.indexOf(rank)
    if (remaining[rankIndex] <= 0) return { rank, evChange: 0 }

    const altered = [...remaining]
    altered[rankIndex] -= 1
    const up = normalizeRank(publicState.dealerUpcard?.rank ?? 'T')
    // A hypothetical removal can contradict a completed dealer peek.
    if (publicState.stage === 'playing' && ((up === 'A' && altered.slice(0, 9).every((n) => n === 0)) ||
        (up === 'T' && altered.slice(1).every((n) => n === 0)))) return { rank, evChange: NaN }
    const alteredAnalysis = analyzeComposition(altered, publicState, hand)
    const alteredEv = alteredAnalysis.actions.find((action) => action.action === baseline.recommended)?.ev ?? 0
    return { rank, evChange: alteredEv - baselineEv }
  })
}
