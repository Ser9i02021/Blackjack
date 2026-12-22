import { expect, it } from 'vitest'
import { createGame, snapshotGame } from './blackjack'
import { standardShoe } from './shoe'
import { calculateCount, createShoeObservationState } from './strategy/exposedCardLedger'
import { guestRound, watchCount } from './watch'

it('advances a shared shoe across cuts without charging the spectator', () => {
  const game = createGame(555, standardShoe)
  const previous = game.betAmount
  let left = 312
  let cuts = 0
  for (let i = 0; i < 100; i++) {
    expect(guestRound(game, 1000)).toBeTruthy()
    const table = snapshotGame(game)
    expect(table.stage).toBe('settled')
    expect(table.balanceCents).toBe(555)
    expect(game.betAmount).toBe(previous)
    if (left <= 78) {
      expect(table.cardsRemaining).toBeGreaterThan(left)
      cuts++
    } else {
      expect(table.cardsRemaining).toBeLessThanOrEqual(left - 4)
    }
    left = table.cardsRemaining
  }
  expect(cuts).toBeGreaterThan(0)
})

it('uses only complete public counts, truncates and discards the count at the cut', () => {
  const count = calculateCount(createShoeObservationState(104, 312), 'hilo')
  const seen = { ...count, observedCards: 208, runningCount: 5 }
  expect(watchCount(standardShoe, 104, seen)).toBe(2)
  expect(watchCount(standardShoe, 104, { ...seen, runningCount: -5 })).toBe(-2)
  expect(watchCount(standardShoe, 103, seen)).toBeNull()
  expect(watchCount(standardShoe, 78, { ...seen, observedCards: 234 })).toBe(0)
})
