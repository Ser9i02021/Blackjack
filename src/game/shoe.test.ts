import { describe, expect, it } from 'vitest'
import { Event } from '@blackjacktrainer/blackjack-simulator'
import { createGame, playAction, prepareNextHand, snapshotGame } from './blackjack'
import { countExamples, createPracticeRound, presets, validateDeal, type PracticeDeal } from './practice'
import { possibleCounts } from './practiceCount'
import { deckOptions, practiceBounds, shoePresets, standardShoe, validShoe, type ShoeRules } from './shoe'
import { recommendBasicStrategy } from './strategy/basicStrategy'
import { analyzeObservableActions, composeRemainingDeck, limitedAnalysis } from './strategy/expectedValue'
import { calculateCount, createShoeObservationState, observePublicCards } from './strategy/exposedCardLedger'
import { analyzeInsuranceOpportunity } from './strategy/insuranceAnalysis'
import { createPublicGameState, publicExposedCards } from './strategy/publicGameState'
import { analyzeShoePenetration } from './strategy/tableAnalysis'
import { compareStrategies } from './simulation/strategyComparison'

const custom: PracticeDeal = { ...presets[0], bankroll: 10000, cards: ['Th','Tc','6s','9d','',''] }
const profiles = [...shoePresets, { deckCount: 4, penetration: 0.8, name: 'Experimental' }]

function start(deal: PracticeDeal, shoe: ShoeRules) {
  const { game, history } = createPracticeRound(deal, shoe)
  const state = createPublicGameState(snapshotGame(game))
  state.exposedCards = [...history, ...publicExposedCards(state)]
  const n = 52 * shoe.deckCount
  const ledger = observePublicCards(createShoeObservationState(n, n), state.exposedCards, state.cardsRemaining)
  return { game, state, ledger }
}

describe('multi-deck tables', () => {
  it.each(profiles)('deals every physical card once and reports the $name cut', (shoe) => {
    const game = createGame(undefined, shoe)
    const cards = game.shoe.cards.map((card) => card.attributes())
    const total = shoe.deckCount * 52
    expect(new Set(cards.map((c) => c.id)).size).toBe(total)
    expect(cards.filter((c) => c.rank === 'A' && c.suit === 's')).toHaveLength(shoe.deckCount)
    const state = createPublicGameState(snapshotGame(game))
    expect(state.deckPenetration).toBe(0)
    expect(state.rules.deckCount).toBe(shoe.deckCount)
    expect(state.rules.shufflePenetration).toBe(shoe.penetration)
    const cut = [26, 68, 234, 312, 260, 166][profiles.indexOf(shoe)]
    expect(analyzeShoePenetration(shoe.deckCount, total, shoe.penetration).cardsUntilCutCard).toBe(cut)
    expect(practiceBounds(shoe).max).toBe(total - 4)
    expect(possibleCounts(custom.cards, total - 4, shoe)).toEqual([-1])
  })

  it.each(profiles)('finishes the hand and shuffles at the exact $name cut', (shoe) => {
    const total = 52 * shoe.deckCount
    const atCut = total - Math.round(total * shoe.penetration)
    for (const remaining of [atCut + 1, atCut, atCut - 1]) {
      const { game } = start({ ...custom, target: { remaining, running: 0 } }, shoe)
      let shuffles = 0
      game.on(Event.Shuffle, () => shuffles++)
      playAction(game, 'stand')
      expect(snapshotGame(game).stage).toBe('settled')
      expect(snapshotGame(game).cardsRemaining).toBe(remaining)
      expect(shuffles).toBe(0)
      createGame(undefined, { deckCount: 8, penetration: 0.25 })
      prepareNextHand(game)
      expect(shuffles).toBe(remaining <= atCut ? 1 : 0)
      expect(snapshotGame(game).cardsRemaining).toBe(shuffles ? total : remaining)
    }
  })

  it.each(profiles)('reproduces counts and compares 16 vs 10 in $name', (shoe) => {
    for (const deal of countExamples(shoe)) {
      const { state, ledger } = start(deal, shoe)
      const target = deal.target!
      const high = target.running > 0
      expect(calculateCount(ledger, 'hilo')).toMatchObject({
        trueCount: high ? 6 : -6, runningCount: target.running,
        observedCards: shoe.deckCount * 52 - target.remaining - 1,
      })
      expect(composeRemainingDeck(state).reduce((a, b) => a + b)).toBe(target.remaining + 1)
      const result = limitedAnalysis(() => analyzeObservableActions(state, state.hands[0]))
      expect(result?.recommended).toBe(high ? 'stand' : 'hit')
    }
  })

  it('keeps same-suit duplicates distinct in insurance, counting and replay', () => {
    const deal: PracticeDeal = { ...custom, cards: ['Th','Ac','Th','Th','Th','Th'] }
    expect(validateDeal(deal, shoePresets[1])).toContain('only 2')
    const { game, state, ledger } = start(deal, standardShoe)
    expect(state.hands[0].cards[0].id).not.toBe(state.hands[0].cards[1].id)
    expect(calculateCount(ledger, 'hilo')).toMatchObject({ observedCards: 3, runningCount: -3 })
    expect(analyzeInsuranceOpportunity(state, state.hands[0])).toMatchObject({ tenCardsRemaining: 94, unknownCards: 309 })
    const order = (g: typeof game) => g.shoe.cards.map((c) => c.attributes().rank + c.attributes().suit)
    expect(order(game)).toEqual(order(start(deal, standardShoe).game))
    playAction(game, 'declineInsurance')
    expect(snapshotGame(game).dealerBlackjack).toBe(true)
  })

  it.each(deckOptions)('reserves repeats and forced draws at reachable extremes with %i decks', (deckCount) => {
    const shoe = { deckCount, penetration: 0.75 }
    const { min, max } = practiceBounds(shoe)
    const cards: PracticeDeal['cards'] = ['Th','Tc',deckCount > 1 ? 'Th' : 'Ts','9d','4h','8d']
    for (const remaining of [min, max - 4, max]) {
      const options = possibleCounts(cards, remaining, shoe)
      for (const running of [options[0], options.at(-1)!]) {
        const { game, ledger } = start({ ...custom, cards, target: { remaining, running } }, shoe)
        expect(calculateCount(ledger, 'hilo').runningCount).toBe(running)
        expect(game.shoe.cards[remaining - 1].attributes()).toMatchObject({ rank: '4', suit: 'h' })
        expect(game.shoe.cards[remaining - 2].attributes()).toMatchObject({ rank: '8', suit: 'd' })
      }
    }
  })

  it('uses the correct S17 chart for 11 against an ace, soft 14 against 4, and paired sixes against 7', () => {
    const move = (cards: PracticeDeal['cards'], deckCount: number) => {
      const { game } = start({ ...custom, cards }, { deckCount, penetration: 0.75 })
      if (cards[1] === 'Ac') playAction(game, 'declineInsurance')
      const state = createPublicGameState(snapshotGame(game))
      return recommendBasicStrategy(state, state.hands[0]).action
    }
    for (const d of deckOptions) {
      expect(move(['6h','Ac','5d','9s','',''], d)).toBe(d <= 2 ? 'double' : 'hit')
      expect(move(['Ah','4c','3d','9s','',''], d)).toBe(d === 1 ? 'double' : 'hit')
      expect(move(['6h','7c','6d','9s','',''], d)).toBe(d <= 2 ? 'split' : 'hit')
    }
  })

  it('uses the deck count for unbalanced starting counts and keeps true count unavailable', () => {
    const empty = createShoeObservationState(312, 312)
    expect(calculateCount(empty, 'ko')).toMatchObject({ runningCount: -20, trueCount: null })
    expect(calculateCount(empty, 'red-seven')).toMatchObject({ runningCount: -12, trueCount: null })
    expect(calculateCount(empty, 'hilo')).toMatchObject({ runningCount: 0, trueCount: 0 })
  })

  it('permits a zero-card endgame only at an extreme cut and then restores a full shoe', () => {
    const shoe = { deckCount: 1, penetration: 1 }
    const deal = { ...custom, target: { remaining: 0, running: 0 } }
    expect(validateDeal(deal, standardShoe)).toContain('reachable')
    const { game, ledger } = start(deal, shoe)
    expect(calculateCount(ledger, 'hilo').trueCount).toBeNull()
    playAction(game, 'hit')
    expect(snapshotGame(game).hands[0].winner).toBe('push')
    prepareNextHand(game)
    expect(snapshotGame(game).cardsRemaining).toBe(52)
  })

  it('limits large searches without losing basic strategy or poisoning subsequent calculations', () => {
    const { state } = start(presets[0], standardShoe)
    expect(limitedAnalysis(() => analyzeObservableActions(state, state.hands[0]), 100)).toBeNull()
    expect(recommendBasicStrategy(state, state.hands[0]).action).toBe('split')
    const next = start(custom, standardShoe).state
    expect(limitedAnalysis(() => analyzeObservableActions(next, next.hands[0]))).toBeTruthy()
  })

  it('validates the experimental range', () => {
    expect(validShoe({ deckCount: 3, penetration: 0.5 })).toBe(false)
    expect(validShoe({ deckCount: 8, penetration: 1.1 })).toBe(false)
    expect(validShoe({ deckCount: 4, penetration: 0.24 })).toBe(false)
  })

  it('uses the selected shoe for both comparison policies', async () => {
    const result = await compareStrategies({ shoe: standardShoe, shoes: 30, seed: 95, openingWagerCents: 1000 })
    expect(result.rules).toContain('6 decks')
    expect(result.basicStrategy.roundsPlayed).toBeGreaterThan(900)
    expect(result.hitBelow17.roundsPlayed).toBeGreaterThan(900)
  }, 15000)
})
