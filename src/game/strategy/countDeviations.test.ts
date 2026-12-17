import { describe, expect, it } from 'vitest'
import type { HandView, TableSnapshot } from '../blackjack'
import { calculateCount, createShoeObservationState } from './exposedCardLedger'
import { createPublicGameState } from './publicGameState'
import { countMeetsDeviationThreshold, evaluateCountDeviations, ILLUSTRIOUS_18_REFERENCE } from './countDeviations'

function hand(): HandView {
  return {
    id: 'deviation-hand', betCents: 1000,
    cards: [
      { id: 'ten', faceUp: true, rank: 'T', suit: 'h' },
      { id: 'six', faceUp: true, rank: '6', suit: 'd' },
    ],
    total: 16, isSoft: false, blackjack: false, busted: false,
    allowDouble: true, allowSplit: false, allowSurrender: false,
    splitCount: 0, fromSplit: false, fromAceSplit: false, hasAces: false,
    winner: null, isFocused: true,
  }
}

function table(): TableSnapshot {
  return {
    stage: 'playing',
    dealerCards: [
      { id: 'hole', faceUp: false, rank: null, suit: null },
      { id: 'up', faceUp: true, rank: 'T', suit: 's' },
    ],
    dealerTotal: 10, dealerBlackjack: false, dealerBusted: false,
    hands: [hand()], balanceCents: 100000, cardsRemaining: 52, focusedHandIndex: 0,
  }
}

describe('count deviation foundation', () => {
  it('does not apply the canonical six-deck reference to one-deck S17/DAS/3:2', () => {
    const publicState = createPublicGameState(table())
    const count = calculateCount(createShoeObservationState(), 'hilo')

    expect(evaluateCountDeviations(publicState, count, hand())).toEqual({
      status: 'no-rule-matched-table',
      tableId: null,
      message: 'No count-deviation table is verified for this table’s one-deck S17/DAS/3:2 rules. The Illustrious 18 reference is not applied.',
    })
  })

  it('requires Hi-Lo for the Hi-Lo reference evaluation', () => {
    const publicState = createPublicGameState(table())
    const count = calculateCount(createShoeObservationState(), 'ko')

    expect(evaluateCountDeviations(publicState, count, hand()).status).toBe('count-unavailable')
  })

  it('implements threshold comparison conventions without activating the table', () => {
    const sixteenVsTen = ILLUSTRIOUS_18_REFERENCE.indices.find((index) => index.id === '16-v-10')
    const twelveVsFive = ILLUSTRIOUS_18_REFERENCE.indices.find((index) => index.id === '12-v-5')

    expect(sixteenVsTen && countMeetsDeviationThreshold(0, sixteenVsTen)).toBe(true)
    expect(sixteenVsTen && countMeetsDeviationThreshold(-1, sixteenVsTen)).toBe(false)
    expect(twelveVsFive && countMeetsDeviationThreshold(-2, twelveVsFive)).toBe(true)
    expect(twelveVsFive && countMeetsDeviationThreshold(-1, twelveVsFive)).toBe(false)
  })

  it('labels the reference set as six-deck S17 and leaves blackjack payout unspecified', () => {
    expect(ILLUSTRIOUS_18_REFERENCE.rules.deckCount).toBe(6)
    expect(ILLUSTRIOUS_18_REFERENCE.rules.hitSoft17).toBe(false)
    expect(ILLUSTRIOUS_18_REFERENCE.rules.blackjackPayout).toBe('unspecified')
    expect(ILLUSTRIOUS_18_REFERENCE.status).toBe('reference-only')
  })
})
