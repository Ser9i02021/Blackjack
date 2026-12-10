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
      explanation: 'Hands totaling 16 can contain different card ranks. In a single-deck game, removing 10-valued cards versus small cards can change hit/stand value; this coach currently gives the conventional S17 basic recommendation and not a composition-dependent EV result.',
      ranks,
    }
  }

  if (hand.cards.some((card) => card.rank === 'A')) {
    return {
      classification: 'composition-dependent',
      title: 'Soft hand composition',
      explanation: 'Soft totals count an ace as 11 where possible. The same numerical total can have different flexibility if additional aces are present; the conventional chart remains the correct supported strategy in this mode.',
      ranks,
    }
  }

  return {
    classification: 'total-dependent',
    title: 'Conventional total classification',
    explanation: 'This hand is evaluated primarily by its numerical total and dealer upcard. Full observable-deck composition optimization is not yet implemented.',
    ranks,
  }
}
