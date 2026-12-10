import type { HandView } from '../blackjack'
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
  action: 'hit' | 'stand' | 'double'
  ev: number
  distribution: OutcomeDistribution
  exact: boolean
  uncertainty: string
}

export interface EVAnalysis {
  method: 'exact-finite-deck'
  recommended: 'hit' | 'stand' | 'double'
  actions: ActionEV[]
  uncertainty: string
}

const RANKS: CardRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T']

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

export function createFullComposition(): number[] {
  return RANKS.map((rank) => rank === 'A' ? 4 : rank === 'T' ? 16 : 4)
}

export function composeRemainingDeck(publicState: PublicGameState): number[] {
  const composition = createFullComposition()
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

function totalAndSoft(low: number, high: number, aces: number): { total: number; soft: boolean } {
  const highAvailable = aces > 0 && high <= 21
  const total = highAvailable ? high : low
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

interface DealerDistribution {
  bust: number
  totals: Record<number, number>
}

const dealerMemo = new Map<string, DealerDistribution>()

function mergeDealer(a: DealerDistribution, weight: number): DealerDistribution {
  const totals: Record<number, number> = {}
  for (const [total, probabilityValue] of Object.entries(a.totals)) {
    totals[Number(total)] = (totals[Number(total)] ?? 0) + probabilityValue * weight
  }
  return { bust: a.bust * weight, totals }
}

function dealerDistribution(composition: number[], upcardRank: CardRank): DealerDistribution {
  const key = `${composition.join(',')}|${upcardRank}`
  const cached = dealerMemo.get(key)
  if (cached) return cached

  const up = rankValue(upcardRank)
  const upAces = upcardRank === 'A' ? 1 : 0
  const upLow = upcardRank === 'A' ? 1 : up
  const result: DealerDistribution = { bust: 0, totals: {} }

  for (let holeIndex = 0; holeIndex < RANKS.length; holeIndex += 1) {
    const holeWeight = probability(composition, holeIndex)
    if (holeWeight <= 0) continue

    const holeRank = RANKS[holeIndex]
    const holeValue = rankValue(holeRank)
    const holeAces = holeRank === 'A' ? 1 : 0
    const low = upLow + (holeRank === 'A' ? 1 : holeValue)
    const aces = upAces + holeAces
    const high = aces > 0 && low + 10 <= 21 ? low + 10 : low
    const afterHole = drawRank(composition, holeIndex)

    if ((upcardRank === 'A' && holeRank === 'T') || (upcardRank === 'T' && holeRank === 'A')) {
      result.totals[21] = (result.totals[21] ?? 0) + holeWeight
      continue
    }

    const draw = dealerDraw(afterHole, low, high, aces)
    const merged = mergeDealer(draw, holeWeight)
    result.bust += merged.bust
    for (const [total, probabilityValue] of Object.entries(merged.totals)) {
      result.totals[Number(total)] = (result.totals[Number(total)] ?? 0) + probabilityValue
    }
  }

  dealerMemo.set(key, result)
  return result
}

function dealerDraw(composition: number[], low: number, high: number, aces: number): DealerDistribution {
  const key = `${composition.join(',')}|${low}|${aces}`
  const cached = dealerMemo.get(key)
  if (cached) return cached

  const state = totalAndSoft(low, high, aces)
  if (state.total > 21) {
    const result = { bust: 1, totals: {} }
    dealerMemo.set(key, result)
    return result
  }
  if (state.total >= 17) {
    if (state.total === 17 && state.soft) {
      // S17: stand on all soft 17 totals.
    } else {
      const result = { bust: 0, totals: { [state.total]: 1 } }
      dealerMemo.set(key, result)
      return result
    }
  }

  if (state.total === 17 && state.soft) {
    const result = { bust: 0, totals: { [17]: 1 } }
    dealerMemo.set(key, result)
    return result
  }

  const totalCards = composition.reduce((sum, count) => sum + count, 0)
  if (totalCards === 0) {
    const result = { bust: 0, totals: { [state.total]: 1 } }
    dealerMemo.set(key, result)
    return result
  }

  const result: DealerDistribution = { bust: 0, totals: {} }
  for (let rankIndex = 0; rankIndex < RANKS.length; rankIndex += 1) {
    const weight = probability(composition, rankIndex)
    if (weight <= 0) continue
    const rank = RANKS[rankIndex]
    const nextAces = aces + (rank === 'A' ? 1 : 0)
    const nextLow = low + (rank === 'A' ? 1 : rankValue(rank))
    const nextHigh = nextAces > 0 && nextLow + 10 <= 21 ? nextLow + 10 : nextLow
    const next = dealerDraw(drawRank(composition, rankIndex), nextLow, nextHigh, nextAces)
    result.bust += next.bust * weight
    for (const [total, probabilityValue] of Object.entries(next.totals)) {
      result.totals[Number(total)] = (result.totals[Number(total)] ?? 0) + probabilityValue * weight
    }
  }

  dealerMemo.set(key, result)
  return result
}

function outcomeAgainstDealer(playerTotal: number, dealer: DealerDistribution): OutcomeDistribution {
  let win = 0
  let lose = 0
  let push = 0

  if (playerTotal > 21) {
    return { win: 0, lose: 1, push: 0, bust: 1, ev: -1 }
  }

  lose += dealer.bust === 0 ? 0 : 0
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

export function analyzeObservableActions(publicState: PublicGameState, hand: HandView): EVAnalysis {
  const composition = composeRemainingDeck(publicState)
  return analyzeComposition(composition, publicState, hand)
}

export function analyzeComposition(composition: number[], publicState: PublicGameState, hand: HandView): EVAnalysis {
  if (hand.cards.length !== 2) {
    return {
      method: 'exact-finite-deck',
      recommended: 'stand',
      actions: [],
      uncertainty: 'Exact finite-deck analysis is not yet supported after a hit or split changes the action state.',
    }
  }

  const upcard = publicState.dealerUpcard?.rank
  if (!upcard) {
    return {
      method: 'exact-finite-deck',
      recommended: 'stand',
      actions: [],
      uncertainty: 'No dealer upcard is observable, so exact EV cannot be evaluated.',
    }
  }

  const normalizedUpcard = normalizeRank(upcard)
  const initial = handState(hand)
  const standDealer = dealerDistribution(composition, normalizedUpcard)
  const standDistribution = outcomeAgainstDealer(initial.high > 21 ? initial.low : initial.high, standDealer)

  const actions: ActionEV[] = [{ action: 'stand', ev: standDistribution.ev, distribution: standDistribution, exact: true, uncertainty: 'Exact under S17 and the observable 52-card composition.' }]

  if (hand.cards.length === 2) {
    let doubleWin = 0
    let doubleLose = 0
    let doublePush = 0
    let doubleBust = 0

    for (let rankIndex = 0; rankIndex < RANKS.length; rankIndex += 1) {
      const weight = probability(composition, rankIndex)
      if (weight <= 0) continue
      const rank = RANKS[rankIndex]
      const aces = initial.aces + (rank === 'A' ? 1 : 0)
      const low = initial.low + (rank === 'A' ? 1 : rankValue(rank))
      const high = aces > 0 && low + 10 <= 21 ? low + 10 : low
      const total = high <= 21 ? high : low
      const nextComposition = drawRank(composition, rankIndex)

      if (total > 21) {
        doubleLose += weight
        doubleBust += weight
      } else {
        const dealer = dealerDistribution(nextComposition, normalizedUpcard)
        const outcome = outcomeAgainstDealer(total, dealer)
        doubleWin += outcome.win * weight
        doubleLose += outcome.lose * weight
        doublePush += outcome.push * weight
      }
    }

    const doubleRawEv = 2 * (doubleWin - doubleLose)
    actions.push({
      action: 'double',
      ev: doubleRawEv,
      distribution: { win: doubleWin, lose: doubleLose, push: doublePush, bust: doubleBust, ev: doubleRawEv },
      exact: hand.allowDouble,
      uncertainty: hand.allowDouble
        ? 'Exact under S17 and a one-card double-down.'
        : 'Double is not legal for this hand state.',
    })
  }

  let hitWin = 0
  let hitLose = 0
  let hitPush = 0
  let hitBust = 0

  for (let rankIndex = 0; rankIndex < RANKS.length; rankIndex += 1) {
    const weight = probability(composition, rankIndex)
    if (weight <= 0) continue
    const rank = RANKS[rankIndex]
    const aces = initial.aces + (rank === 'A' ? 1 : 0)
    const low = initial.low + (rank === 'A' ? 1 : rankValue(rank))
    const high = aces > 0 && low + 10 <= 21 ? low + 10 : low
    const total = high <= 21 ? high : low
    const nextComposition = drawRank(composition, rankIndex)

    if (total > 21) {
      hitLose += weight
      hitBust += weight
    } else {
      const dealer = dealerDistribution(nextComposition, normalizedUpcard)
      const outcome = outcomeAgainstDealer(total, dealer)
      hitWin += outcome.win * weight
      hitLose += outcome.lose * weight
      hitPush += outcome.push * weight
    }
  }

  actions.push({
    action: 'hit',
    ev: hitWin - hitLose,
    distribution: { win: hitWin, lose: hitLose, push: hitPush, bust: hitBust, ev: hitWin - hitLose },
    exact: true,
    uncertainty: 'One-card hit estimate; subsequent optimal hit/stand decisions are not recursively enumerated in this foundation.',
  })

  const best = actions
    .filter((action) => action.action !== 'double' || action.exact)
    .reduce((current, candidate) => candidate.ev > current.ev ? candidate : current)

  return {
    method: 'exact-finite-deck',
    recommended: best.action,
    actions,
    uncertainty: 'Sampling-without-replacement probabilities are exact for the visible composition. Dealer hole uncertainty is included. Splits and further-hit decisions are not fully recursive in this foundation.',
  }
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
    const alteredAnalysis = analyzeComposition(altered, publicState, hand)
    const alteredEv = alteredAnalysis.actions.find((action) => action.action === baseline.recommended)?.ev ?? 0
    return { rank, evChange: alteredEv - baselineEv }
  })
}
