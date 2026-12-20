import type { HandView } from '../blackjack'

export interface CompositionNote {
  classification: 'total-dependent' | 'composition-dependent'
  title: string
  explanation: string
  ranks: string[]
}

export function compositionNote(hand: HandView): CompositionNote {
  const ranks = hand.cards
    .filter((card) => card.rank)
    .map((card) => card.rank as string)

  if (hand.total === 16 && !hand.isSoft) {
    return {
      classification: 'composition-dependent',
      title: 'Hard 16 composition matters',
      explanation: 'With a hard 16, a six or higher busts your hand. Removing high and low cards changes the relative value of hitting and standing.',
      ranks,
    }
  }

  if (hand.cards.some((card) => card.rank === 'A')) {
    return {
      classification: 'composition-dependent',
      title: 'Soft hand composition',
      explanation: 'An ace counts as 11 whenever possible. If a draw would bust a soft hand, that ace can count as 1 instead.',
      ranks,
    }
  }

  return {
    classification: 'total-dependent',
    title: 'Conventional total classification',
    explanation: 'Basic Strategy uses your total and the dealer upcard. Composition mode also accounts for the ranks already seen.',
    ranks,
  }
}
