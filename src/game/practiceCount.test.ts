import { describe, expect, it } from 'vitest'
import { availableActions, playAction, snapshotGame } from './blackjack'
import { countPresets, createPracticeRound, presets, validateDeal, type PracticeDeal } from './practice'
import { compositionAdvice, countIndex, possibleCounts } from './practiceCount'
import { recommendBasicStrategy } from './strategy/basicStrategy'
import { analyzeObservableActions, composeRemainingDeck } from './strategy/expectedValue'
import { calculateCount, createShoeObservationState, observePublicCards } from './strategy/exposedCardLedger'
import { createPublicGameState, publicExposedCards } from './strategy/publicGameState'

function start(deal: PracticeDeal) {
  const { game, history } = createPracticeRound(deal)
  const state = createPublicGameState(snapshotGame(game))
  state.exposedCards = [...history, ...publicExposedCards(state)]
  const ledger = observePublicCards(createShoeObservationState(), state.exposedCards, state.cardsRemaining)
  return { game, state, history, ledger }
}

describe('counted practice hands', () => {
  it.each([0, 1])('shows a legal composition-aware recommendation for preset %i', (i) => {
    const { game, state, history, ledger } = start(countPresets[i])
    expect(state.cardsRemaining).toBe(26)
    expect(history).toHaveLength(22)
    expect(calculateCount(ledger, 'hilo')).toMatchObject({
      runningCount: i ? 3 : -3, trueCount: i ? 6 : -6, observedCards: 25,
    })
    expect(composeRemainingDeck(state).reduce((sum, n) => sum + n)).toBe(27)
    const basic = recommendBasicStrategy(state, state.hands[0])
    expect(basic.action).toBe('hit')
    const analysis = analyzeObservableActions(state, state.hands[0])
    const advice = compositionAdvice(basic, analysis)
    expect(advice.action).toBe(i ? 'stand' : 'hit')
    expect(availableActions(game)).toContain(advice.action)
    expect(advice.legalAlternatives).not.toContain(advice.action)
    expect(compositionAdvice(basic, { ...analysis, unavailableActions: ['split'] }).action).toBe('hit')
  })

  it('reserves the complete deal at the limits of the count and shoe depth', () => {
    const deal = countPresets[0]
    for (const remaining of [10, 13, 26, 35, 44]) {
      const choices = possibleCounts(deal.cards, remaining)
      for (const running of [choices[0], 0, choices[choices.length - 1]]) {
        const { game, ledger, history, state } = start({ ...deal, target: { remaining, running } })
        expect(state.cardsRemaining).toBe(remaining)
        expect(calculateCount(ledger, 'hilo')).toMatchObject({
          runningCount: running, trueCount: countIndex({ remaining, running }), observedCards: 51 - remaining,
        })
        expect(history.map((c) => String(c.rank) + c.suit).some((code) => deal.cards.includes(code))).toBe(false)
        expect(new Set(game.shoe.cards.map((c) => c.attributes().id)).size).toBe(52)
      }
    }
  })

  it('replays random slots and counts new exposures only once across systems', () => {
    const deal: PracticeDeal = { ...countPresets[1], cards: ['Th', '6d', '6s', '', '4h', '8d'] }
    const { game, ledger } = start(deal)
    const order = (g: typeof game) => g.shoe.cards.map((c) => c.attributes().rank + c.attributes().suit)
    expect(order(start(deal).game)).toEqual(order(game))
    expect(calculateCount(ledger, 'ko')).toMatchObject({ trueCount: null, observedCards: 25 })
    expect(calculateCount(ledger, 'hilo').runningCount).toBe(3)
    playAction(game, 'hit')
    const state = createPublicGameState(snapshotGame(game))
    const cards = publicExposedCards(state)
    const after = observePublicCards(ledger, cards, state.cardsRemaining)
    expect(calculateCount(after, 'hilo')).toMatchObject({ runningCount: 4, trueCount: 8, observedCards: 26 })
    expect(observePublicCards(after, cards, state.cardsRemaining)).toBe(after)
  })

  it('only counts the dealer hole card once revealed', () => {
    const { game, ledger } = start({ ...countPresets[0], cards: ['Th', 'Ac', '6s', 'Kd', '', ''] })
    expect(snapshotGame(game).stage).toBe('insurance')
    expect(calculateCount(ledger, 'hilo').runningCount).toBe(-3)
    playAction(game, 'declineInsurance')
    const state = createPublicGameState(snapshotGame(game))
    const after = observePublicCards(ledger, publicExposedCards(state), state.cardsRemaining)
    expect(calculateCount(after, 'hilo')).toMatchObject({ runningCount: -4, trueCount: -8, observedCards: 26 })
  })

  it('still recommends splitting the practice aces when affordable', () => {
    const { state } = start({ ...presets[0], target: { running: 0, remaining: 26 } })
    const hand = state.hands[0]
    const advice = compositionAdvice(recommendBasicStrategy(state, hand), analyzeObservableActions(state, hand))
    expect(advice.action).toBe('split')
  })

  it('rejects unreachable targets and uses the game conversion for both signs', () => {
    for (const target of [{ remaining: 49, running: 0 }, { remaining: 8, running: 0 },
      { remaining: 44, running: 10 }, { remaining: 26, running: 0.5 }]) {
      expect(validateDeal({ ...presets[0], target })).toContain('reachable')
    }
    expect(countIndex({ remaining: 35, running: -3 })).toBe(-4)
    expect(countIndex({ remaining: 35, running: 3 })).toBe(4)
  })
})
