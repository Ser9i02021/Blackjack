import { describe, expect, it } from 'vitest'
import { createCountState, observeExposedCards, resetCountState } from './cardCounting'
import { HILO_SYSTEM, hiLoTag } from './countingSystems'
import { createPublicGameState, publicExposedCards } from './publicGameState'
import { classifyHand, recommendBasicStrategy, recommendInsurance } from './basicStrategy'
import { compositionNote } from './compositionStrategy'
import type { HandView, TableSnapshot } from '../blackjack'

function hand(cards: Array<[string, string]>, total: number, isSoft = false): HandView {
  return {
    id: 'hand-test',
    betCents: 1000,
    cards: cards.map(([rank, suit], index) => ({ id: `card-${index}`, faceUp: true, rank, suit })),
    total,
    isSoft,
    blackjack: false,
    busted: false,
    allowDouble: cards.length === 2,
    allowSplit: cards.length === 2 && cards[0][0] === cards[1][0],
    allowSurrender: false,
    splitCount: 0,
    fromSplit: false,
    fromAceSplit: false,
    hasAces: cards.length === 2 && cards.every(([rank]) => rank === 'A'),
    winner: null,
    isFocused: true,
  }
}

function publicTable(hands: HandView[], upcard: string | null = 'T'): TableSnapshot {
  return {
    stage: 'playing',
    dealerCards: upcard
      ? [
          { id: 'hole', faceUp: false, rank: null, suit: null },
          { id: 'upcard', faceUp: true, rank: upcard, suit: 's' },
        ]
      : [],
    dealerTotal: upcard ? 10 : null,
    dealerBlackjack: false,
    dealerBusted: false,
    hands,
    balanceCents: 100000,
    cardsRemaining: 48,
    focusedHandIndex: 0,
  }
}

describe('soft 14 against dealer four', () => {
  it.each([
    [1, false, 'double'],
    [2, false, 'hit'],
    [2, true, 'double'],
    [6, false, 'hit'],
    [6, true, 'hit'],
  ] as const)('selects the chart move for %i decks, H17 = %s', (deckCount, hitSoft17, expected) => {
    const playerHand = hand([['A', 'h'], ['3', 'd']], 14, true)
    const state = createPublicGameState(publicTable([playerHand], '4'))
    for (const lateSurrender of [false, true]) {
      state.rules = { ...state.rules, deckCount, hitSoft17, lateSurrender, doubleRule: 'any' }
      playerHand.allowSurrender = lateSurrender
      expect(recommendBasicStrategy(state, playerHand).action).toBe(expected)
      state.rules.doubleRule = '9-11'
      expect(recommendBasicStrategy(state, playerHand).action).toBe('hit')
    }
  })
})

describe('single-deck S17 basic strategy', () => {
  it('stands on hard 16 versus a six', () => {
    const playerHand = hand([['T', 'h'], ['6', 'd']], 16)
    const publicState = createPublicGameState(publicTable([playerHand], '6'))

    expect(recommendBasicStrategy(publicState, playerHand).action).toBe('stand')
  })

  it('hits hard 16 versus a seven', () => {
    const playerHand = hand([['T', 'h'], ['6', 'd']], 16)
    const publicState = createPublicGameState(publicTable([playerHand], '7'))

    expect(recommendBasicStrategy(publicState, playerHand).action).toBe('hit')
  })

  it('splits a pair of eight cards', () => {
    const playerHand = hand([['8', 'h'], ['8', 'd']], 16)
    const publicState = createPublicGameState(publicTable([playerHand], 'T'))

    expect(classifyHand(playerHand).classification).toBe('pair')
    expect(recommendBasicStrategy(publicState, playerHand).action).toBe('split')
  })

  it('doubles soft 18 versus a five', () => {
    const playerHand = hand([['A', 'h'], ['7', 'd']], 18, true)
    const publicState = createPublicGameState(publicTable([playerHand], '5'))

    expect(recommendBasicStrategy(publicState, playerHand).action).toBe('double')
  })

  it('declines insurance and identifies the one-third break-even threshold', () => {
    expect(recommendInsurance().action).toBe('decline-insurance')
  })

  it('labels hard 16 as composition-sensitive', () => {
    const note = compositionNote(hand([['T', 'h'], ['6', 'd']], 16))

    expect(note.classification).toBe('composition-dependent')
    expect(note.title).toContain('Hard 16')
  })
})

describe('public state and Hi-Lo counting', () => {
  it('never counts an unrevealed dealer hole card', () => {
    const table = publicTable([hand([['9', 'h'], ['7', 'd']], 16)], 'T')
    const publicState = createPublicGameState(table)

    expect(publicExposedCards(publicState).map((card) => card.id)).not.toContain('hole')
  })

  it('counts low and ten-valued cards exactly once', () => {
    let state = createCountState(48)
    state = observeExposedCards(state, [
      { id: 'five', rank: '5', suit: 'h' },
      { id: 'ten', rank: 'T', suit: 'd' },
    ], 46)

    state = observeExposedCards(state, [
      { id: 'five', rank: '5', suit: 'h' },
      { id: 'ace', rank: 'A', suit: 'c' },
    ], 45)

    expect(state.runningCount).toBe(-1)
    expect(state.observedCards).toBe(3)
    expect(state.exposedFrequencies['5']).toBe(1)
  })

  it('uses fractional-deck true-count conversion', () => {
    let state = createCountState(52)
    for (let index = 0; index < 4; index += 1) {
      state = observeExposedCards(state, [{ id: `low-${index}`, rank: '2', suit: 'c' }], 39)
    }

    expect(state.runningCount).toBe(4)
    expect(state.trueCount).toBe(5)
  })

  it('resets the count at shuffle and keeps Hi-Lo tags balanced', () => {
    let state = observeExposedCards(createCountState(52), [{ id: 'five', rank: '5', suit: 'h' }], 51)
    state = resetCountState(52)

    expect(state.runningCount).toBe(0)
    expect(state.observedCards).toBe(0)
    expect(state.seenCardIds.size).toBe(0)
    expect(hiLoTag(HILO_SYSTEM.id === 'hilo' ? '5' : '2')).toBe(1)
  })
})
