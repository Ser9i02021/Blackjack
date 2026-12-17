import { describe, expect, it } from 'vitest'
import type { HandView, TableSnapshot } from '../blackjack'
import { createPublicGameState } from './publicGameState'
import { analyzeInsuranceOpportunity } from './insuranceAnalysis'

function hand(blackjack = false): HandView {
  return {
    id: 'insurance-hand',
    betCents: 1000,
    cards: blackjack
      ? [
          { id: 'player-ace', faceUp: true, rank: 'A', suit: 'h' },
          { id: 'player-ten', faceUp: true, rank: 'T', suit: 'd' },
        ]
      : [
          { id: 'player-8', faceUp: true, rank: '8', suit: 'h' },
          { id: 'player-7', faceUp: true, rank: '7', suit: 'd' },
        ],
    total: blackjack ? 21 : 15,
    isSoft: false,
    blackjack,
    busted: false,
    allowDouble: true,
    allowSplit: false,
    allowSurrender: false,
    splitCount: 0,
    fromSplit: false,
    fromAceSplit: false,
    hasAces: blackjack,
    winner: null,
    isFocused: true,
  }
}

function state(playerHand = hand()) {
  const table: TableSnapshot = {
    stage: 'insurance',
    dealerCards: [
      { id: 'dealer-hole', faceUp: false, rank: null, suit: null },
      { id: 'dealer-ace', faceUp: true, rank: 'A', suit: 's' },
    ],
    dealerTotal: null,
    dealerBlackjack: false,
    dealerBusted: false,
    hands: [playerHand],
    balanceCents: 100000,
    cardsRemaining: 48,
    focusedHandIndex: 0,
  }
  return createPublicGameState(table)
}

describe('observable-composition insurance analysis', () => {
  it('calculates hidden-card probability from exposed cards, excluding the hole card', () => {
    const analysis = analyzeInsuranceOpportunity(state(), hand())

    expect(analysis?.method).toBe('exact-observable-composition')
    expect(analysis?.tenCardsRemaining).toBe(16)
    expect(analysis?.unknownCards).toBe(49)
    expect(analysis?.tenCardProbability).toBe(16 / 49)
  })

  it('declines negative-expectation insurance and recommends a composition-positive bet', () => {
    const negative = state()
    negative.exposedCards = [
      { id: 'exposed-ten', rank: 'T', suit: 'c' },
    ]
    const positive = state()
    positive.exposedCards = [
      { id: 'exposed-non-ten-1', rank: '2', suit: 'c' },
      { id: 'exposed-non-ten-2', rank: '3', suit: 'c' },
    ]

    expect(analyzeInsuranceOpportunity(negative, hand())?.action).toBe('decline-insurance')
    expect(analyzeInsuranceOpportunity(positive, hand())?.action).toBe('insure')
  })

  it('treats exactly one-third probability as break-even, not profitable', () => {
    const publicState = state()
    publicState.exposedCards = [{ id: 'exposed-low', rank: '2', suit: 'c' }]

    const analysis = analyzeInsuranceOpportunity(publicState, hand())

    expect(analysis?.tenCardProbability).toBe(1 / 3)
    expect(analysis?.isBreakEven).toBe(true)
    expect(analysis?.isProfitable).toBe(false)
    expect(analysis?.action).toBe('decline-insurance')
  })

  it('compares even money with declining insurance and distinguishes value from variance', () => {
    const negative = state(hand(true))
    const negativeAnalysis = analyzeInsuranceOpportunity(negative, hand(true))
    expect(negativeAnalysis?.evenMoney?.preferred).toBe('decline-insurance')
    expect(negativeAnalysis?.evenMoney?.insuranceVariancePerMainWagerSquared).toBe(0)
    expect(negativeAnalysis?.evenMoney?.declineVariancePerMainWagerSquared).toBeGreaterThan(0)

    const positive = state(hand(true))
    positive.exposedCards = [
      { id: 'known-low-1', rank: '2', suit: 'c' },
      { id: 'known-low-2', rank: '3', suit: 'c' },
      { id: 'known-low-3', rank: '4', suit: 'c' },
      { id: 'known-low-4', rank: '5', suit: 'c' },
      { id: 'known-low-5', rank: '6', suit: 'c' },
    ]
    expect(analyzeInsuranceOpportunity(positive, hand(true))?.evenMoney?.preferred).toBe('take-insurance')
  })

  it('does not present an insurance opportunity without an ace upcard', () => {
    const publicState = state()
    publicState.dealerUpcard = { id: 'dealer-six', rank: '6', suit: 's' }
    expect(analyzeInsuranceOpportunity(publicState, hand())).toBeNull()
  })
})
