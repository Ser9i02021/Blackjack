import { canDoubleTotal } from '../casinoRules'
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
  ['S','S','S','S','S','H','H','H','H','H'],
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
  ['P','P','P','P','P','P','Ph','H','H','H'],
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

function totalSymbol(hand: HandView, dealer: number, decks: number, h17: boolean): string {
  // A-A without a split is soft 12, below the first soft chart row.
  if (hand.isSoft && hand.total < 13) return 'H'
  if (h17) {
    if (!hand.isSoft && hand.total === 11 && dealer === 9) return 'Dh'
    if (hand.isSoft && hand.total === 18 && dealer === 9) return 'H'
    if (hand.isSoft && decks > 1 && ((hand.total === 18 && dealer === 0) ||
        (hand.total === 19 && dealer === 4))) return 'Ds'
  }
  // Differences from the one-deck chart.
  // Columns are indexed from dealer 2 through ace.
  if (decks > 1) {
    if (!hand.isSoft) {
      if (hand.total === 8 || (decks > 2 && ((hand.total === 9 && dealer === 0) ||
          (hand.total === 11 && dealer === 9)))) return 'H'
    } else {
      if (hand.total === 19) return 'S'
      if (hand.total === 18 && dealer === 9) return 'H'
      if (hand.total === 17 && dealer === 0) return 'H'
      // A+3 vs 4 is close in two decks. Hit under S17, double under H17.
      if (dealer === 2 && hand.total === 13) return 'H'
      if (dealer === 2 && hand.total === 14 && (decks > 2 || !h17)) return 'H'
    }
  }
  const chart = hand.isSoft ? softChart : hardChart
  const offset = hand.isSoft ? 13 : 7
  const row = Math.max(0, Math.min(chart.length - 1, hand.total - offset))
  return chart[row]?.[dealer] ?? 'H'
}

// Fresh-shoe exceptions for an opening pair. Derived from complete finite-shoe
// enumeration with the chart below used on subsequent hands. One unit is
// the original wager. These adjustments do not change post-split play.
function openingPairException(
  pair: number, up: number, rules: PublicGameState['rules'], spare: number,
): 'hit' | 'stand' | null {
  const { deckCount: decks, hitSoft17: h17, maxSplitHands: cap } = rules
  const tenOnly = rules.doubleRule === '10-11'
  const restricted = tenOnly || rules.doubleRule === '9-11'
  if (spare === 0) {
    if (pair === 6 && up === 3 && (decks === 1 || (decks === 2 && h17))) return 'stand'
    if (pair === 8 && up === 11 && decks === 1 && !h17) return 'hit'
    return null
  }
  if (!rules.doubleAfterSplit || spare === 1) return null
  if (pair === 4 && !h17 && tenOnly &&
      ((decks === 1 && up === 4) || (decks === 8 && up === 5))) return 'hit'
  if (spare === 2) {
    // One more wager remains after splitting. Doubling one hand can
    // prevent a re-split or a double on the other hand.
    if (pair === 3 && up === 2 && decks >= 4 && cap > 2) return 'hit'
    if (pair === 6 && up === 7 && decks === 2 && cap > 2) return 'hit'
    if (pair === 7 && up === 8 && decks === 2) return 'hit'
    if (pair === 9 && up === 11 && decks === 1 && h17 && cap === 2) return 'stand'
    if (pair === 4) {
      if (up === 4 && decks === 1 && (tenOnly || (!h17 && cap > 2))) return 'hit'
      if (up === 5 && decks >= 4 && (cap > 2 || tenOnly) &&
          (decks >= 6 || (cap > 2 && (!h17 || tenOnly)))) return 'hit'
      if (up === 6 && !h17 && ((decks >= 6 && restricted && (tenOnly || cap > 2)) ||
          (tenOnly && (decks === 4 || (decks === 2 && cap > 2))))) return 'hit'
    }
  }
  if (spare === 3 && pair === 4 && up === 5 && tenOnly &&
      ((decks === 6 && !h17 && cap > 2) || (decks === 8 && cap === 4))) return 'hit'
  return null
}

export function recommendBasicStrategy(publicState: PublicGameState, hand: HandView): StrategyRecommendation {
  const classified = classifyHand(hand)
  const dealer = dealerIndex(publicState.dealerUpcard?.rank ?? null)
  const rules = publicState.rules
  const { deckCount: decks, hitSoft17: h17, doubleAfterSplit: das } = rules
  const legal = legalPlayActions(hand, hand.betCents, publicState.bankrollCents).filter((move) => {
    if (move === 'double') return (!hand.fromSplit || das) && canDoubleTotal(rules.doubleRule, hand.total, hand.isSoft)
    if (move === 'surrender') return rules.lateSurrender && !hand.fromSplit && publicState.stage === 'playing' &&
      hand.cards.length === 2 && !hand.blackjack
    if (move === 'split') return publicState.hands.length < rules.maxSplitHands && (!hand.fromAceSplit || rules.resplitAces)
    return true
  })
  let symbol = totalSymbol(hand, dealer, decks, h17)
  let constraint = ''
  const pairValue = classified.classification === 'pair' ? rankValue(hand.cards[0].rank ?? '') : 0

  const spare = Math.floor(publicState.bankrollCents / hand.betCents)
  // If splitting consumes the last available wager, no hand can double.
  const canFundDAS = das && (hand.fromSplit || spare !== 1)
  if (pairValue) {
    let pairSymbol = pairChart[pairValue - 2]?.[dealer] ?? 'H'
    if (decks > 1) {
      if (pairValue === 2 && dealer === 1) pairSymbol = 'Ph'
      if (pairValue === 3 && dealer === 6) pairSymbol = 'H'
      if (pairValue === 4) pairSymbol = dealer === 3 || dealer === 4 ? 'Ph' : 'H'
      if (decks > 2 && pairValue === 6 && dealer === 0) pairSymbol = 'Ph'
      if (decks > 2 && ((pairValue === 6 && dealer === 5) || (pairValue === 7 && dealer === 6))) pairSymbol = 'H'
    } else {
      if (pairValue === 7 && dealer === 8) pairSymbol = 'S'
      if (pairValue === 9 && dealer === 9 && h17 && canFundDAS) pairSymbol = 'P'
    }
    if (!canFundDAS && pairSymbol === 'Ph') pairSymbol = 'H'
    if (!canFundDAS && pairSymbol === 'Pd') pairSymbol = 'Dh'
    if (pairSymbol.startsWith('P') && !legal.includes('split')) {
      constraint = hand.allowSplit && publicState.bankrollCents < hand.betCents
        ? 'Splitting requires another full wager, and your remaining balance is too low.'
        : 'Splitting is unavailable for this hand.'
    } else {
      symbol = pairSymbol
    }
  }

  let action: StrategyRecommendation['action'] = 'hit'
  if (symbol.startsWith('P')) action = 'split'
  else if (symbol === 'S' || symbol === 'Ds') action = 'stand'
  if (symbol === 'Dh' || symbol === 'Ds') {
    if (legal.includes('double')) action = 'double'
    else if (!constraint) {
      if (hand.fromSplit && !das) constraint = 'This table forbids doubling after a split.'
      else if (!canDoubleTotal(rules.doubleRule, hand.total, hand.isSoft)) {
        constraint = `This table allows doubling only on hard ${rules.doubleRule}.`
      } else constraint = 'Doubling is unavailable for this hand.'
    }
  }

  // Total-dependent late surrender, with the pair exceptions.
  // https://wizardofodds.com/games/blackjack/surrender/
  if (legal.includes('surrender') && !hand.isSoft) {
    const aceH17 = dealer === 9 && h17
    const surrender = action === 'split'
      ? pairValue === 8 && aceH17 && (decks > 2 || (decks === 2 && !canFundDAS))
      : (hand.total === 16 && (dealer >= 8 || (dealer === 7 && decks > 2))) ||
        (hand.total === 15 && ((dealer === 8 && decks > 1) || aceH17)) ||
        (hand.total === 17 && aceH17) ||
        (pairValue === 7 && decks === 1 && (dealer === 8 || aceH17))
    if (surrender) {
      action = 'surrender'
      constraint = ''
    }
  }
  const exception = !hand.fromSplit && pairValue
    ? openingPairException(pairValue, dealerColumns[dealer], rules, spare) : null
  if (exception && legal.includes(exception)) {
    action = exception
    constraint = ''
  }
  if (hand.fromAceSplit && action !== 'split') {
    action = 'stand'
    constraint = 'Split aces receive only one card.'
  }
  const alternatives = legal.filter((candidate) => candidate !== action)
  const profile = (h17 ? 'H17' : 'S17') + (das ? '/DAS' : '/no DAS')
  const source = `${decks}-deck basic strategy with ${profile} and ${rules.lateSurrender ? 'late surrender' : 'no surrender'}.`
  const upcard = publicState.dealerUpcard?.rank === 'T' ? '10' : publicState.dealerUpcard?.rank ?? 'unknown'

  let concise = ''
  let detailed = ''
  switch (action) {
    case 'surrender':
      concise = `Surrender ${classified.type} against ${upcard}. You recover half your wager.`
      detailed = 'After the dealer checks for blackjack, late surrender limits the loss to half a bet. The chart estimates a larger average loss if you play this hand out.'
      break
    case 'stand':
      concise = `Stand on ${classified.type}. The table's expected return is better by standing than taking another card against this upcard.`
      detailed = `For a ${classified.type} against dealer ${upcard}, this ${profile} chart selects stand. The chart is based on expected net return, not merely win probability.`
      break
    case 'double':
      concise = `Double on ${classified.type}. If allowed, doubling this favorable total has the highest expected net return.`
      detailed = `The chart's symbol for this position is ${symbol}. You receive one card and your wager doubles. This recommendation assumes enough bankroll and is unavailable when the rules or hand state disallow doubling.`
      break
    case 'split':
      concise = `Split the pair. Separate hands preserve more expected value in this position.`
      detailed = `The pair chart selects split for ${classified.type} against dealer ${upcard} using the ${decks}-deck ${profile} chart.`
      break
    default:
      concise = `Hit ${classified.type}. The expected net gain from improving the hand is higher than standing.`
      detailed = `For a ${classified.type} against dealer ${upcard}, the ${profile} chart selects hit. Bust risk is considered together with the payoff of completed hands.`
  }

  if (!constraint && hand.isSoft && hand.total === 18 && dealer === 0 && decks > 1 && hand.cards.length === 2) {
    detailed = h17
      ? 'The dealer must draw on soft 17. Against a two this raises the chance of a dealer bust enough for the chart to favor doubling soft 18. If doubling is unavailable, stand.'
      : 'The dealer stops on soft 17, which your 18 already beats. The chart favors keeping your 18 against a two. Switching to H17 changes the recommendation when doubling is available.'
  }

  if (pairValue && !hand.fromSplit && !constraint) {
    if (exception) {
      detailed = 'With this pair, the upcard, table rules and available wagers favor ' + action +
        ' in fresh-shoe calculations. The exact remaining cards can change a close decision.'
    } else if (das && spare === 1 && action !== 'split') {
      detailed += ' Splitting would use your last available wager, leaving no funds to double or split again.'
    }
  }

  if (constraint) {
    const total = (hand.isSoft ? 'soft ' : 'hard ') + hand.total
    concise = constraint + ' ' + (action === 'hit' ? 'Hit' : action === 'stand' ? 'Stand' : 'Double') + ' on ' + total + '.'
    detailed = hand.fromAceSplit ? constraint : hand.isSoft && hand.total === 12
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
