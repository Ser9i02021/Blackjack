import { originalShoe } from '../shoe'
import type { CardView, TableSnapshot } from '../blackjack'
import type { PublicCard, PublicGameState } from './types'

export function toPublicCard(card: CardView): PublicCard {
  return {
    id: card.id,
    rank: card.faceUp ? card.rank : null,
    suit: card.faceUp ? card.suit : null,
  }
}

export function createPublicGameState(table: TableSnapshot): PublicGameState {
  const { deckCount, penetration } = table.shoeRules ?? originalShoe
  const visibleDealerCards = table.dealerCards
    .filter((card) => card.faceUp)
    .map(toPublicCard)
  const dealerUpcard = table.dealerCards.find((card) => card.faceUp)?.rank
    ? toPublicCard(table.dealerCards.find((card) => card.faceUp) as CardView)
    : null

  return {
    rules: {
      deckCount,
      hitSoft17: false,
      blackjackPayout: '3:2',
      doubleAfterSplit: true,
      maxSplitHands: 4,
      resplitAces: false,
      hitSplitAces: false,
      lateSurrender: false,
      insurance: true,
      insurancePayout: '2:1',
      shufflePenetration: penetration,
    },
    dealerUpcard,
    dealerCardsVisible: visibleDealerCards,
    hands: table.hands,
    focusedHandIndex: table.focusedHandIndex,
    stage: table.stage,
    bankrollCents: table.balanceCents,
    cardsRemaining: table.cardsRemaining,
    deckPenetration: 1 - table.cardsRemaining / (52 * deckCount),
    exposedCards: [],
  }
}

export function publicExposedCards(publicState: PublicGameState): PublicCard[] {
  const cards = new Map<string, PublicCard>()

  for (const hand of publicState.hands) {
    for (const card of hand.cards) {
      if (card.faceUp) cards.set(card.id, toPublicCard(card))
    }
  }

  for (const card of publicState.dealerCardsVisible) {
    cards.set(card.id, card)
  }

  return Array.from(cards.values())
}
