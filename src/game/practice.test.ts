import { describe, expect, it } from 'vitest'
import { availableActions, playAction, snapshotGame } from './blackjack'
import { createPracticeGame, presets, validateDeal } from './practice'
import { createPublicGameState, publicExposedCards } from './strategy/publicGameState'
import { recommendBasicStrategy } from './strategy/basicStrategy'

describe('practice hands', () => {
  it.each([0, 1, 2])('runs preset %i through the live engine and coach', (index) => {
    const game = createPracticeGame(presets[index])
    const state = createPublicGameState(snapshotGame(game))
    expect(state.hands[0].cards.map((card) => card.rank)).toEqual(['A', 'A'])
    expect(state.dealerUpcard?.rank).toBe('3')
    expect(publicExposedCards(state)).toHaveLength(3)
    expect(state.bankrollCents).toBe(presets[index].bankroll - 1000)
    const expected = index === 1 ? 'hit' : 'split'
    expect(recommendBasicStrategy(state, state.hands[0]).action).toBe(expected)
    expect(availableActions(game).includes('split')).toBe(index !== 1)
    playAction(game, expected)
    if (index !== 1) {
      const settled = snapshotGame(game)
      expect(settled.hands.map((hand) => hand.cards[1].rank)).toEqual(['8', index === 0 ? '6' : 'A'])
      expect(settled.stage).toBe('settled')
      expect(availableActions(game)).toEqual([])
    }
  })

  it('reserves specified draws before filling a random hole card, with an identical replay', () => {
    const order = () => createPracticeGame({ ...presets[0], cards: ['5c', '6d', '5s', '', 'Th', 'As'] })
      .shoe.cards.map((card) => card.attributes().rank + card.attributes().suit).reverse()
    const cards = order()
    expect(new Set(cards).size).toBe(52)
    expect(cards.slice(4, 6)).toEqual(['Th', 'As'])
    expect(order()).toEqual(cards)
  })

  it('handles insurance before normal play, with a covered hole card', () => {
    const game = createPracticeGame({ ...presets[0], cards: ['8d', 'As', '8c', '9h', '', ''] })
    expect(snapshotGame(game).stage).toBe('insurance')
    expect(snapshotGame(game).dealerCards.find((card) => !card.faceUp)?.rank).toBeNull()
    playAction(game, 'declineInsurance')
    expect(availableActions(game)).toContain('split')
  })

  it('rejects duplicate cards, invalid ranks and unaffordable opening wagers', () => {
    expect(validateDeal({ ...presets[0], cards: ['Ah', '3c', 'Ah', '', '', ''] })).toContain('only once')
    expect(validateDeal({ ...presets[0], cards: ['Ah', '3c', 'Js', '', '1s', ''] })).toBeTruthy()
    expect(validateDeal({ ...presets[0], bankroll: 999 })).toContain('cover')
  })
})
