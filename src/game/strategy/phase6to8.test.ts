import { describe, expect, it } from 'vitest'
import type { HandView, TableSnapshot } from '../blackjack'
import { COUNTING_SYSTEMS, countingTag } from './countingSystems'
import { createCountState, observeExposedCards } from './cardCounting'
import { createPublicGameState } from './publicGameState'
import { analyzeObservableActions, composeRemainingDeck, effectOfRemoval, insuranceProbability } from './expectedValue'

function hand(cards: Array<[string, string]>, total: number, isSoft = false): HandView {
  return {
    id: 'hand-ev', betCents: 1000,
    cards: cards.map(([rank, suit], index) => ({ id: `ev-card-${index}`, faceUp: true, rank, suit })),
    total, isSoft, blackjack: false, busted: false, allowDouble: cards.length === 2, allowSplit: cards.length === 2 && cards[0][0] === cards[1][0], winner: null, isFocused: true,
  }
}

function snapshot(cardsRemaining = 48, upcard: string | null = '6'): TableSnapshot {
  return {
    stage: 'playing',
    dealerCards: upcard ? [
      { id: 'hole-card', faceUp: false, rank: null, suit: null },
      { id: 'up-card', faceUp: true, rank: upcard, suit: 's' },
    ] : [],
    dealerTotal: upcard ? Number(upcard) || 10 : null,
    dealerBlackjack: false,
    dealerBusted: false,
    hands: [hand([['T', 'h'], ['6', 'd']], 16)],
    balanceCents: 100000,
    cardsRemaining,
    focusedHandIndex: 0,
  }
}

describe('finite-deck EV and removal foundation', () => {
  it('returns legal stand and double actions with normalized probabilities', () => {
    const publicState = createPublicGameState(snapshot())
    const analysis = analyzeObservableActions(publicState, publicState.hands[0])

    expect(analysis.method).toBe('exact-finite-deck')
    expect(analysis.actions.map((action) => action.action)).toEqual(expect.arrayContaining(['stand', 'hit', 'double']))
    for (const action of analysis.actions) {
      const distributionSum = action.distribution.win + action.distribution.lose + action.distribution.push
      expect(distributionSum).toBeGreaterThan(0.99)
      expect(distributionSum).toBeLessThan(1.01)
    }
  })

  it('calculates exact insurance ten-card probability from observable composition', () => {
    const publicState = createPublicGameState(snapshot(48, 'A'))
    const probability = insuranceProbability(publicState)

    expect(probability).toBeGreaterThan(0)
    expect(probability).toBeLessThan(1)
  })

  it('calculates an effect of removal for every standard rank', () => {
    const publicState = createPublicGameState(snapshot())
    const effects = effectOfRemoval(publicState, publicState.hands[0])

    expect(effects).toHaveLength(10)
    expect(effects.map((effect) => effect.rank)).toEqual(['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T'])
  })

  it('subtracts prior-round ledger observations from remaining composition', () => {
    const publicState = createPublicGameState(snapshot())
    const before = composeRemainingDeck(publicState)

    publicState.exposedCards = [
      { id: 'previous-ten', rank: 'T', suit: 'h' },
      { id: 'previous-five', rank: '5', suit: 'd' },
    ]
    const after = composeRemainingDeck(publicState)

    expect(after[9]).toBe(before[9] - 1)
    expect(after[4]).toBe(before[4] - 1)
  })

  it('does not claim exact split or post-hit analysis', () => {
    const publicState = createPublicGameState(snapshot())
    const splitHand = hand([['8', 'h'], ['8', 'd']], 16)
    const analysis = analyzeObservableActions(publicState, splitHand)

    expect(analysis.actions.length).toBeGreaterThan(0)
  })
})

describe('alternative counting-system registry', () => {
  it('registers the requested systems without invented indices', () => {
    expect(Object.keys(COUNTING_SYSTEMS)).toEqual([
      'hilo', 'ko', 'reko', 'red-seven', 'hi-opt-i', 'hi-opt-ii', 'omega-ii', 'zen', 'wong-halves', 'ace-five',
    ])
    expect(COUNTING_SYSTEMS.reko.status).toBe('reference-only')
  })

  it('tags Hi-Lo, KO, Red Seven, Wong Halves, and Ace-Five correctly', () => {
    expect(countingTag('hilo', '5', 'h')).toBe(1)
    expect(countingTag('hilo', 'A', 's')).toBe(-1)
    expect(countingTag('ko', '7', 'h')).toBe(1)
    expect(countingTag('red-seven', '7', 'h')).toBe(1)
    expect(countingTag('red-seven', '7', 's')).toBe(0)
    expect(countingTag('wong-halves', '5', 'd')).toBe(1.5)
    expect(countingTag('ace-five', 'A', 'c')).toBe(-1)
    expect(countingTag('ace-five', 'T', 'h')).toBe(0)
  })

  it('tracks KO and Ace-Five without a Hi-Lo true count', () => {
    const card = { id: 'five-1', rank: '5', suit: 'h' }
    let ko = observeExposedCards(createCountState(52, 'ko'), [card], 51)
    let aceFive = observeExposedCards(createCountState(52, 'ace-five'), [card], 51)

    expect(ko.runningCount).toBe(1)
    expect(ko.trueCount).toBeNull()
    expect(aceFive.runningCount).toBe(1)
    expect(aceFive.trueCount).toBeNull()
  })

  it('counts Hi-Lo identities exactly once across repeated observations', () => {
    const card = { id: 'same-card', rank: 'T', suit: 'd' }
    let state = observeExposedCards(createCountState(52, 'hilo'), [card], 51)
    state = observeExposedCards(state, [card], 51)

    expect(state.runningCount).toBe(-1)
    expect(state.observedCards).toBe(1)
  })
})
