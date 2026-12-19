import { cutPosition } from '../shoe'

export interface ShoePenetrationAnalysis {
  totalCards: number
  cardsRemaining: number
  cardsDealt: number
  penetration: number
  cutCardCardsDealt: number
  cardsUntilCutCard: number
  cutCardReached: boolean
}

export function analyzeShoePenetration(
  deckCount: number,
  cardsRemaining: number,
  shufflePenetration: number,
): ShoePenetrationAnalysis {
  if (!Number.isSafeInteger(deckCount) || deckCount <= 0) {
    throw new RangeError('Deck count must be a positive safe integer.')
  }
  const totalCards = deckCount * 52
  if (!Number.isSafeInteger(cardsRemaining) || cardsRemaining < 0 || cardsRemaining > totalCards) {
    throw new RangeError('Cards remaining must be a safe integer within the shoe size.')
  }
  if (!Number.isFinite(shufflePenetration) || shufflePenetration < 0 || shufflePenetration > 1) {
    throw new RangeError('Shuffle penetration must be between zero and one.')
  }

  const cardsDealt = totalCards - cardsRemaining
  const cutCardCardsDealt = cutPosition(totalCards, shufflePenetration)
  const cardsUntilCutCard = Math.max(0, cutCardCardsDealt - cardsDealt)

  return {
    totalCards,
    cardsRemaining,
    cardsDealt,
    penetration: totalCards > 0 ? cardsDealt / totalCards : 0,
    cutCardCardsDealt,
    cardsUntilCutCard,
    cutCardReached: cardsDealt >= cutCardCardsDealt,
  }
}
