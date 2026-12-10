import type { HandView } from '../blackjack'
import type { PublicGameState, StrategyAction, StrategyRecommendation } from './types'

const dealerColumns = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]

const hardChart = [
  ['H','H','H','H','H','H','H','H','H','H'],
  ['H','H','H','Dh','Dh','H','H','H','H','H'],
  ['Dh','Dh','Dh','Dh','Dh','H','H','H','H','H'],
  ['Dh','Dh','Dh','Dh','Dh','Dh','Dh','Dh','H','H'],
  ['Dh','Dh','Dh','Dh','Dh','Dh','Dh','Dh','Dh','Dh'],
  ['H','H','S','S','S','H','H','H','H','H'],
  ['S','S','S','S','S','H','H','H','H','H'],
  ['S','S','S','S','S','H','H','H','H','H'],
  ['S','S','S','S','S','H','H','H','H','H'],
  ['S','S','S','S','S','H','H','H','Rh','Rh'],
  ['S','S','S','S','S','S','S','S','S','S'],
  ['S','S','S','S','S','S','S','S','S','S'],
]

const softChart = [
  ['H','H','Dh','Dh','Dh','H','H','H','H','H'],
  ['H','H','Dh','Dh','Dh','H','H','H','H','H'],
  ['H','H','Dh','Dh','Dh','H','H','H','H','H'],
  ['H','H','Dh','Dh','Dh','H','H','H','H','H'],
  ['Dh','Dh','Dh','Dh','Dh','H','H','H','H','H'],
  ['S','Ds','Ds','Ds','Ds','S','S','H','H','S'],
  ['S','S','S','S','Ds','S','S','S','S','S'],
  ['S','S','S','S','S','S','S','S','S','S'],
]

const pairChart = [
  ['Ph','P','P','P','P','P','H','H','H','H'],
  ['Ph','Ph','P','P','P','P','Ph','H','H','H'],
  ['H','H','Ph','Pd','Pd','H','H','H','H','H'],
  ['Dh','Dh','Dh','Dh','Dh','Dh','Dh','Dh','H','H'],
  ['P','P','P','P','P','Ph','H','H','H','H'],
  ['P','P','P','P','P','P','Ph','H','Rh','H'],
  ['P','P','P','P','P','P','P','P','P','P'],
  ['P','P','P','P','P','S','P','P','S','S'],
  ['S','S','S','S','S','S','S','S','S','S'],
  ['P','P','P','P','P','P','P','P','P','P'],
]

function dealerIndex(rank: string | null): number {
  if (rank === 'A') return 9
  if (rank === 'T' || rank === 'J' || rank === 'Q' || rank === 'K') return 8
  const numeric = Number(rank)
  return dealerColumns.indexOf(numeric)
}

function rankValue(rank: string): number {
  if (rank === 'A') return 11
  if (rank === 'T' || rank === 'J' || rank === 'Q' || rank === 'K') return 10
  return Number(rank)
}

export function classifyHand(hand: HandView): { classification: 'hard' | 'soft' | 'pair'; type: string } {
  if (hand.cards.length === 2) {
    const first = rankValue(hand.cards[0].rank ?? '')
    const second = rankValue(hand.cards[1].rank ?? '')
    if (first === second) {
      return { classification: 'pair', type: `${first === 11 ? 'A-A' : `${first}-${first}`} pair` }
    }
  }

  const hasAce = hand.cards.some((card) => card.rank === 'A')
  if (hasAce && hand.isSoft) return { classification: 'soft', type: `soft ${hand.total}` }
  return { classification: 'hard', type: `hard ${hand.total}` }
}

function chartAction(symbol: string, hand: HandView): StrategyAction {
  if (symbol === 'P' || symbol === 'Ph' || symbol === 'Pd') {
    return hand.cards.length === 2 && hand.cards[0].rank && hand.cards[0].rank === hand.cards[1].rank
      ? 'split'
      : symbol === 'Pd' ? 'double' : 'hit'
  }
  if (symbol === 'Dh') return hand.cards.length === 2 ? 'double' : 'hit'
  if (symbol === 'Ds') return hand.cards.length === 2 ? 'double' : 'stand'
  if (symbol === 'S') return 'stand'
  if (symbol === 'Rh') return 'hit'
  if (symbol === 'Rs') return 'stand'
  if (symbol === 'Rp') return 'split'
  return 'hit'
}

function legalAlternatives(hand: HandView, preferred: StrategyAction): StrategyAction[] {
  const alternatives: StrategyAction[] = ['hit', 'stand']
  if (hand.cards.length === 2) {
    if (!hand.busted) alternatives.push('double')
    if (hand.cards.length === 2 && hand.cards[0].rank && hand.cards[0].rank === hand.cards[1].rank) alternatives.push('split')
  }
  return Array.from(new Set(alternatives)).filter((action) => action !== preferred)
}

export function recommendBasicStrategy(publicState: PublicGameState, hand: HandView): StrategyRecommendation {
  const classified = classifyHand(hand)
  const dealer = dealerIndex(publicState.dealerUpcard?.rank ?? null)
  let symbol: string

  if (classified.classification === 'pair') {
    const pairValue = rankValue(hand.cards[0].rank ?? '')
    const row = pairValue === 11 ? 9 : pairValue === 10 ? 8 : pairValue - 2
    symbol = pairChart[Math.max(0, Math.min(pairChart.length - 1, row))]?.[dealer] ?? 'H'
  } else if (classified.classification === 'soft') {
    const row = Math.max(0, Math.min(7, hand.total - 13))
    symbol = softChart[row]?.[dealer] ?? 'H'
  } else {
    const row = Math.max(0, Math.min(11, hand.total - 7))
    symbol = hardChart[row]?.[dealer] ?? 'H'
  }

  let action = chartAction(symbol, hand)
  if (action === 'double' && hand.cards.length !== 2) action = 'hit'
  if (action === 'split' && hand.cards.length !== 2) action = 'hit'

  const alternatives = legalAlternatives(hand, action)
  const source = 'One-deck S17 basic strategy; chart verified against package 1-deck S17/DAS data and Wizard of Odds 1-deck S17 reference.'

  let concise = ''
  let detailed = ''
  switch (action) {
    case 'stand':
      concise = `Stand on ${classified.type}. The table's expected return is better by standing than taking another card against this upcard.`
      detailed = `For a ${classified.type} against dealer ${publicState.dealerUpcard?.rank ?? 'unknown'}, this S17/DAS chart selects stand. The chart is based on expected net return, not merely win probability.`
      break
    case 'double':
      concise = `Double on ${classified.type}. If allowed, doubling this favorable total has the highest expected net return.`
      detailed = `The chart's symbol for this position is ${symbol}. You receive one card and your wager doubles. This recommendation assumes enough bankroll and is unavailable when the rules or hand state disallow doubling.`
      break
    case 'split':
      concise = `Split the pair. Separate hands preserve more expected value in this position.`
      detailed = `The pair chart selects split for ${classified.type} against dealer ${publicState.dealerUpcard?.rank ?? 'unknown'} under S17, DAS, and the one-deck chart.`
      break
    default:
      concise = `Hit ${classified.type}. The expected net gain from improving the hand is higher than standing.`
      detailed = `For a ${classified.type} against dealer ${publicState.dealerUpcard?.rank ?? 'unknown'}, the S17/DAS chart selects hit. Bust risk is considered together with the payoff of completed hands.`
  }

  return {
    action,
    handClassification: classified.classification,
    handType: classified.type,
    concise,
    detailed,
    legalAlternatives: alternatives,
    compositionNote: '',
    source,
  }
}

export function recommendInsurance(): { action: 'insure' | 'decline-insurance'; concise: string; detailed: string } {
  return {
    action: 'decline-insurance',
    concise: 'Decline insurance. Basic strategy treats insurance as a negative-expectation side bet.',
    detailed: 'At 2:1 payout, insurance breaks even only if the dealer hole card is ten-valued with probability at least 1/3. In a full unobserved deck the ten-valued probability is 16/52, or about 30.77%, so basic insurance is negative expected value.',
  }
}
