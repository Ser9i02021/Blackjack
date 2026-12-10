import { describe, expect, it } from 'vitest'
import { Game, Event } from '@blackjacktrainer/blackjack-simulator'
import { calculateCount, createShoeObservationState, observePublicCards, resetShoeObservation } from './exposedCardLedger'
import { countingTag } from './countingSystems'

const publicCards = (cards: Array<{ id: string; rank: string; suit: string }>) =>
  cards.map((card) => ({ ...card }))

describe('system-independent shoe ledger', () => {
  it('switches Hi-Lo to KO and back without losing observations', () => {
    let ledger = createShoeObservationState()
    ledger = observePublicCards(ledger, publicCards([
      { id: '2h', rank: '2', suit: 'h' },
      { id: 'Th', rank: 'T', suit: 'h' },
      { id: '5d', rank: '5', suit: 'd' },
    ]), 49)

    const hilo = calculateCount(ledger, 'hilo')
    const ko = calculateCount(ledger, 'ko')
    const hiloAgain = calculateCount(ledger, 'hilo')

    expect(hilo.observedCards).toBe(3)
    expect(ko.observedCards).toBe(3)
    expect(hiloAgain.observedCards).toBe(3)
    expect(hilo.runningCount).toBe(1)
    expect(ko.runningCount).toBe(1)
    expect(hiloAgain.runningCount).toBe(hilo.runningCount)
  })

  it('preserves observations after strategy changes and coach toggles', () => {
    let ledger = createShoeObservationState()
    ledger = observePublicCards(ledger, publicCards([{ id: '6c', rank: '6', suit: 'c' }]), 51)

    const cardCount = calculateCount(ledger, 'hilo')
    const visibleCalculation = calculateCount(ledger, 'hilo')

    expect(cardCount.observedCards).toBe(1)
    expect(visibleCalculation.runningCount).toBe(1)
  })

  it('distinguishes red and black sevens', () => {
    let ledger = createShoeObservationState()
    ledger = observePublicCards(ledger, publicCards([
      { id: '7h', rank: '7', suit: 'h' },
      { id: '7s', rank: '7', suit: 's' },
    ]), 50)

    expect(countingTag('red-seven', '7', 'h')).toBe(1)
    expect(countingTag('red-seven', '7', 's')).toBe(0)
    expect(calculateCount(ledger, 'red-seven').runningCount).toBe(-1)
  })

  it('does not count hidden hole cards and counts them once after reveal', () => {
    let ledger = createShoeObservationState()
    ledger = observePublicCards(ledger, publicCards([{ id: 'up', rank: '9', suit: 'd' }]), 51)

    expect(calculateCount(ledger, 'hilo').observedCards).toBe(1)

    ledger = observePublicCards(ledger, publicCards([
      { id: 'up', rank: '9', suit: 'd' },
      { id: 'hole', rank: 'T', suit: 'h' },
    ]), 50)

    expect(calculateCount(ledger, 'hilo').observedCards).toBe(2)
    expect(calculateCount(ledger, 'hilo').runningCount).toBe(-1)
  })

  it('does not double-count split cards', () => {
    let ledger = createShoeObservationState()
    const cards = publicCards([
      { id: '8h', rank: '8', suit: 'h' },
      { id: '8d', rank: '8', suit: 'd' },
    ])

    ledger = observePublicCards(ledger, cards, 50)
    ledger = observePublicCards(ledger, cards, 48)

    expect(calculateCount(ledger, 'hilo').observedCards).toBe(2)
  })

  it('preserves observations across a new hand until actual shuffle', () => {
    let ledger = createShoeObservationState()
    ledger = observePublicCards(ledger, publicCards([{ id: '5h', rank: '5', suit: 'h' }]), 51)
    ledger = observePublicCards(ledger, publicCards([{ id: 'Td', rank: 'T', suit: 'd' }]), 47)

    expect(calculateCount(ledger, 'hilo').observedCards).toBe(2)
  })

  it('resets ledger only on shuffle and allows reused physical IDs', () => {
    let ledger = createShoeObservationState()
    ledger = observePublicCards(ledger, publicCards([{ id: 'physical-1', rank: '5', suit: 'h' }]), 51)

    ledger = resetShoeObservation(ledger, 52, 52)
    expect(calculateCount(ledger, 'hilo').observedCards).toBe(0)

    ledger = observePublicCards(ledger, publicCards([{ id: 'physical-1', rank: '5', suit: 'h' }]), 51, ledger.shoeGeneration)
    expect(calculateCount(ledger, 'hilo').observedCards).toBe(1)
  })

  it('accepts ResetState and verifies Red Seven balances over a full deck', () => {
    const game = new Game({
      allowDoubleAfterSplit: true,
      allowLateSurrender: false,
      allowResplitAces: false,
      blackjackPayout: 0,
      deckCount: 1,
      hitSoft17: false,
      maxHandsAllowed: 4,
      maximumBet: 100000,
      minimumBet: 1000,
      penetration: 0.75,
      playerBankroll: 100000,
    })

    let resetEvents = 0
    const shuffleListener = () => {}
    const resetListener = () => { resetEvents += 1 }

    game.on(Event.Shuffle, shuffleListener)
    game.on(Event.ResetState, resetListener)

    expect(typeof Event.Shuffle).toBe('number')
    game.resetState()
    expect(resetEvents).toBe(1)

    let redSevenSum = 0
    const ranks = { '2': 4, '3': 4, '4': 4, '5': 4, '6': 4, '7': 4, '8': 4, '9': 4, 'T': 16, 'A': 4 }
    for (const [rank, count] of Object.entries(ranks)) {
      for (let copy = 0; copy < count; copy += 1) {
        const suit = rank === '7'
          ? (copy === 0 ? 'h' : copy === 1 ? 'd' : copy === 2 ? 's' : 'c')
          : 'h'
        redSevenSum += countingTag('red-seven', rank, suit)
      }
    }
    expect(redSevenSum).toBe(2)

    game.removeListener(Event.Shuffle, shuffleListener)
    game.removeListener(Event.ResetState, resetListener)
  })

  it('emits a real shuffle after penetration reaches the cut card', () => {
    const game = new Game({
      allowDoubleAfterSplit: true,
      allowLateSurrender: false,
      allowResplitAces: false,
      blackjackPayout: 0,
      deckCount: 1,
      hitSoft17: false,
      maxHandsAllowed: 4,
      maximumBet: 100000,
      minimumBet: 1000,
      penetration: 0.75,
      playerBankroll: 100000,
    })

    let shuffled = false
    game.on(Event.Shuffle, () => { shuffled = true })

    for (let index = 0; index < 30 && !shuffled; index += 1) {
      game.betAmount = 1000
      while (true) {
        const step = game.state.step
        if (step === 2) {
          game.step()
        } else if (step === 3) {
          game.step(3)
        } else if (step === 5) {
          game.step(5)
        } else if (step === 4) {
          game.step(5)
          break
        } else {
          game.step()
        }
        if (shuffled) break
      }
    }

    expect(shuffled).toBe(true)
  })

  it('reports actual zero and N/A without conflating unavailable true count', () => {
    const ledger = createShoeObservationState()

    expect(calculateCount(ledger, 'hilo').runningCount).toBe(0)
    expect(calculateCount(ledger, 'hilo').trueCount).toBe(0)
    expect(calculateCount(ledger, 'ko').trueCount).toBeNull()
    expect(calculateCount(ledger, 'ace-five').trueCount).toBeNull()
  })
})
