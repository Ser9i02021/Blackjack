import { legalPlayActions, type HandView } from '../blackjack'
import type { PublicGameState, StrategyRecommendation } from './types'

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

function totalSymbol(hand: HandView, dealer: number, decks: number): string {
  // A-A without a split is soft 12, below the first soft chart row.
  if (hand.isSoft && hand.total < 13) return 'H'
  // Differences from the one-deck chart under S17, DAS and no surrender.
  // Columns are indexed from dealer 2 through ace.
  if (decks > 1) {
    if (!hand.isSoft) {
      if (hand.total === 8 || (decks > 2 && ((hand.total === 9 && dealer === 0) ||
          (hand.total === 11 && dealer === 9)))) return 'H'
    } else {
      if (hand.total === 19) return 'S'
      if (hand.total === 18 && dealer === 9) return 'H'
      if (hand.total === 17 && dealer === 0) return 'H'
      if (dealer === 2 && (hand.total === 13 || (decks > 2 && hand.total === 14))) return 'H'
    }
  }
  const chart = hand.isSoft ? softChart : hardChart
  const offset = hand.isSoft ? 13 : 7
  const row = Math.max(0, Math.min(chart.length - 1, hand.total - offset))
  return chart[row]?.[dealer] ?? 'H'
}

export function recommendBasicStrategy(publicState: PublicGameState, hand: HandView): StrategyRecommendation {
  const classified = classifyHand(hand)
  const dealer = dealerIndex(publicState.dealerUpcard?.rank ?? null)
  const legal = legalPlayActions(hand, hand.betCents, publicState.bankrollCents)
  const decks = publicState.rules.deckCount
  let symbol = totalSymbol(hand, dealer, decks)
  let constraint = ''

  if (classified.classification === 'pair') {
    const pairValue = rankValue(hand.cards[0].rank ?? '')
    let pairSymbol = pairChart[pairValue - 2]?.[dealer] ?? 'H'
    if (decks > 1 && pairValue === 4 && dealer === 2) pairSymbol = 'H'
    if (decks > 2 && ((pairValue === 6 && dealer === 5) || (pairValue === 7 && dealer === 6))) pairSymbol = 'H'
    if (pairSymbol.startsWith('P') && !legal.includes('split')) {
      constraint = hand.allowSplit && publicState.bankrollCents < hand.betCents
        ? 'Splitting requires another full wager, and your remaining balance is too low.'
        : 'Splitting is unavailable for this hand.'
    } else {
      symbol = pairSymbol
    }
  }

  let action: 'hit' | 'stand' | 'double' | 'split' = 'hit'
  if (symbol.startsWith('P')) action = 'split'
  else if (symbol === 'S' || symbol === 'Ds') action = 'stand'
  if (symbol === 'Dh' || symbol === 'Ds') {
    if (legal.includes('double')) action = 'double'
    else if (!constraint) constraint = 'Doubling is unavailable for this hand.'
  }

  const alternatives = legal.filter((candidate) => candidate !== action)
  const source = `${decks}-deck basic strategy with S17, double after split and no surrender.`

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
      detailed = `The pair chart selects split for ${classified.type} against dealer ${publicState.dealerUpcard?.rank ?? 'unknown'} using the ${decks}-deck S17/DAS chart.`
      break
    default:
      concise = `Hit ${classified.type}. The expected net gain from improving the hand is higher than standing.`
      detailed = `For a ${classified.type} against dealer ${publicState.dealerUpcard?.rank ?? 'unknown'}, the S17/DAS chart selects hit. Bust risk is considered together with the payoff of completed hands.`
  }

  if (constraint) {
    const total = (hand.isSoft ? 'soft ' : 'hard ') + hand.total
    concise = constraint + ' ' + (action === 'hit' ? 'Hit' : action === 'stand' ? 'Stand' : 'Double') + ' on ' + total + '.'
    detailed = hand.isSoft && hand.total === 12
      ? 'One ace counts as 11 and the other as 1. Taking one more card cannot bust this hand.'
      : 'Use the total and the dealer upcard to choose among the available moves.'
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
