import { originalShoe, practiceBounds, type ShoeRules } from './shoe'
import { possibleCounts, priorCards, type CountTarget } from './practiceCount'
import { beginHand, cardView, createGame } from './blackjack'
import { seededRandom, shuffleCards } from './simulation/strategyComparison'

export const suits = { h: '♥', d: '♦', s: '♠', c: '♣' }
export const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K']

export interface PracticeDeal {
  title: string
  hint: string
  // Engine draw order. A blank slot takes the next unreserved card.
  cards: [string, string, string, string, string, string]
  bankroll: number
  wager: number
  seed: number
  target?: CountTarget
}

const aces: PracticeDeal = {
  title: 'Split available',
  hint: 'With $10 left, you can match the $10 wager. Look for Split in the action panel.',
  cards: ['Ah', '3c', 'As', '9d', '8h', '6d'],
  bankroll: 2000,
  wager: 1000,
  seed: 21,
}

export const ruleExamples: PracticeDeal[] = [
  {
    ...aces, title: 'Natural blackjack', bankroll: 10000,
    cards: ['Ah', '6c', 'Ks', '9d', '8s', '4h'],
    hint: 'Start with $100. A $10 blackjack leaves you with $115 at 3:2 or $112 at 6:5.',
  },
  {
    ...aces, title: 'Dealer soft 17', bankroll: 10000,
    cards: ['Th', '6c', '8s', 'Ad', '4h', '3d'],
    hint: 'Stand on 18. The dealer has A + 6. You win against S17. Under H17 the dealer draws a four for 21.',
  },
  {
    ...aces, title: 'Late surrender', bankroll: 10000,
    cards: ['Th', 'Tc', '6s', '9d', '4h', '8d'],
    hint: 'Enable late surrender. Surrender hard 16 against a ten to recover $5 of your $10 wager.',
  },
  {
    ...aces, title: 'Double after split', bankroll: 10000,
    cards: ['8h', '6c', '8s', '9d', '3h', '2d'],
    hint: 'Split the eights. On the first hand you have 11. Check whether Double is available.',
  },
  {
    ...aces, title: 'Insurance', bankroll: 10000,
    cards: ['Ah', 'Ac', 'Ks', '9d', '4h', '8d'],
    hint: 'Your blackjack beats the dealer’s 20. Compare your balance with and without insurance at each payout.',
  },
  {
    ...aces, title: 'Soft 18 vs 2', bankroll: 10000,
    cards: ['Ah', '2c', '7s', '9d', '3h', '8d'],
    hint: 'With two or more decks and doubling on any two cards, compare the coach’s advice. Stand under S17 and double under H17.',
  },
]

export const countPresets: PracticeDeal[] = [-3, 3].map((running) => ({
  title: running < 0 ? 'Low count' : 'High count',
  hint: 'Compare hard 16 against a ten in both examples. The opening cards and wager stay the same.',
  cards: ['Th', 'Tc', '6s', '9d', '4h', '8d'],
  bankroll: 10000, wager: 1000, seed: 5, target: { running, remaining: 26 },
}))

export const presets: PracticeDeal[] = [
  aces,
  {
    ...aces, title: 'One cent short', bankroll: 1999,
    hint: 'With $9.99 left, you cannot match the $10 wager. The coach should suggest Hit.',
  },
  {
    ...aces, title: 'Third ace', bankroll: 10000,
    cards: ['Ah', '3c', 'As', '9d', '8h', 'Ad'],
    hint: 'Choose Split. The second hand gets another ace. To split again, enable Resplit aces and allow at least three hands.',
  },
]

export function countExamples(shoe: ShoeRules): PracticeDeal[] {
  const remaining = Math.max(practiceBounds(shoe).min, 26 * shoe.deckCount)
  return countPresets.map((deal, i) => ({
    ...deal, seed: shoe.deckCount === 1 ? deal.seed : 1, target: { remaining, running: (i ? 1 : -1) * Math.round(6 * remaining / 52) },
  }))
}

export function validateDeal(deal: PracticeDeal, shoe = originalShoe): string | null {
  const selected = deal.cards.filter(Boolean)
  if (deal.cards.slice(0, 3).some((card) => !card)) return 'Choose two player cards and the dealer upcard.'
  if (selected.some((card) => !/^[A2-9TJQK][hdsc]$/.test(card))) return 'Choose a valid card.'
  if (selected.some((code) => selected.filter((other) => other === code).length > shoe.deckCount)) {
    return shoe.deckCount === 1 ? 'Each card can appear only once. Choose another suit or rank.'
      : `There are only ${shoe.deckCount} copies of each card in this shoe.`
  }
  if (!Number.isSafeInteger(deal.wager) || deal.wager < 1000 || deal.wager > 50000 || deal.wager % 2) {
    return 'Use a wager from $10 to $500 in even cents so half the wager is a whole number of cents.'
  }
  if (!Number.isSafeInteger(deal.bankroll) || deal.bankroll < deal.wager) return 'Your starting balance must cover the first wager.'
  if (deal.target && !possibleCounts(deal.cards, deal.target.remaining, shoe).includes(deal.target.running)) {
    return 'Choose a reachable count for these cards and shoe depth.'
  }
  return null
}

export function createPracticeGame(deal: PracticeDeal, rules = originalShoe) {
  return createPracticeRound(deal, rules).game
}

export function createPracticeRound(deal: PracticeDeal, rules = originalShoe) {
  const error = validateDeal(deal, rules)
  if (error) throw new RangeError(error)
  const game = createGame(deal.bankroll, rules)
  const shoe = game.shoe.cards
  const random = seededRandom(deal.seed)
  shuffleCards(shoe, random)
  // Reserve all requested cards before filling any unspecified slots.
  const pool = [...shoe]
  const slots = deal.cards.slice(0, 4 + (deal.target?.remaining ?? 2))
  const reserved = slots.map((code) => {
    if (!code) return null
    const index = pool.findIndex((card) => {
      const { rank, suit } = card.attributes()
      return rank + suit === code
    })
    if (index < 0) throw new Error('The requested card is missing from the shoe.')
    return pool.splice(index, 1)[0]
  })
  const previous = deal.target ? priorCards(pool, deal.cards, deal.target, random, rules) : []
  const removed = new Set(previous)
  const rest = pool.filter((card) => !removed.has(card))
  if (deal.target) shuffleCards(rest, random)
  const first = reserved.map((card) => card ?? rest.pop()!)
  shoe.splice(0, shoe.length, ...rest, ...first.reverse(), ...previous.reverse())
  const history = previous.map(() => cardView(game.shoe.drawCard()))
  beginHand(game, deal.wager)
  return { game, history }
}
