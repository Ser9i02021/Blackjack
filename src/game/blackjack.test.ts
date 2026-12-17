import { describe, expect, it } from 'vitest'
import { GameStep } from '@blackjacktrainer/blackjack-simulator'
import { createPublicGameState } from './strategy/publicGameState'
import { recommendBasicStrategy } from './strategy/basicStrategy'
import { analyzeObservableActions } from './strategy/expectedValue'
import { availableActions, beginHand, cardView, createGame, playAction, snapshotGame } from './blackjack'

function arrangeTopCards(game: ReturnType<typeof createGame>, cards: Array<{ rank: string; suit: string }>) {
  const shoe = game.shoe.cards
  const usedIds = new Set<string>()

  cards.forEach((target, offset) => {
    const sourceIndex = shoe.findIndex((card, index) => {
      const attributes = card.attributes()
      return index <= game.shoe.currentCardIndex
        && !usedIds.has(attributes.id)
        && attributes.rank === target.rank
        && attributes.suit === target.suit
    })

    expect(sourceIndex).toBeGreaterThanOrEqual(0)
    usedIds.add(shoe[sourceIndex].attributes().id)
    const drawIndex = game.shoe.currentCardIndex - offset
    ;[shoe[drawIndex], shoe[sourceIndex]] = [shoe[sourceIndex], shoe[drawIndex]]
  })
}

describe('blackjack table adapter', () => {
  it('creates a single 52-card deck with stand-on-17 and 3:2 rules', () => {
    const game = createGame()

    expect(game.shoe.cards).toHaveLength(52)
    expect(game.settings.deckCount).toBe(1)
    expect(game.settings.hitSoft17).toBe(false)
    expect(game.settings.blackjackPayout).toBe(0)
    expect(snapshotGame(game).cardsRemaining).toBe(52)
    expect(snapshotGame(game).dealerTotal).toBeNull()
  })

  it('never includes the hidden hole card in a public snapshot', () => {
    const game = createGame()
    game.step()

    const snapshot = snapshotGame(game)
    const hiddenCards = snapshot.dealerCards.filter((card) => !card.faceUp)

    expect(snapshot.dealerCards).toHaveLength(2)
    hiddenCards.forEach((card) => {
      expect(card.rank).toBeNull()
      expect(card.suit).toBeNull()
    })
  })

  it('keeps hidden card identity out of the card view', () => {
    const game = createGame()
    const hiddenCard = game.shoe.cards[0]
    hiddenCard.showingFace = false

    expect(cardView(hiddenCard)).toEqual({
      id: hiddenCard.attributes().id,
      faceUp: false,
      rank: null,
      suit: null,
    })
  })

  it('advances through insurance and settles a stood hand', () => {
    const game = createGame()
    beginHand(game, 1_000)

    if (game.state.step === GameStep.WaitingForInsuranceInput) {
      playAction(game, 'declineInsurance')
    }

    if (game.state.step === GameStep.WaitingForPlayInput) {
      playAction(game, 'stand')
    }

    expect(snapshotGame(game).stage).toBe('settled')
  })

  it('offers split for a pair and deals one card to each new hand', () => {
    const game = createGame()
    arrangeTopCards(game, [
      { rank: '8', suit: 'h' },
      { rank: '6', suit: 'c' },
      { rank: '8', suit: 's' },
      { rank: '9', suit: 'd' },
      { rank: '4', suit: 'h' },
      { rank: '3', suit: 'c' },
    ])
    beginHand(game, 1_000)

    expect(game.state.step).toBe(GameStep.WaitingForPlayInput)
    expect(game.focusedHand.allowSplit).toBe(true)

    playAction(game, 'split')

    expect(game.player.hands).toHaveLength(2)
    expect(game.player.hands.map((hand) => hand.cards)).toHaveLength(2)
    expect(game.player.hands.every((hand) => hand.cards.length === 2)).toBe(true)
  })

  it('double-down takes exactly one card and settles the hand', () => {
    const game = createGame()
    arrangeTopCards(game, [
      { rank: '5', suit: 'h' },
      { rank: '6', suit: 'c' },
      { rank: '6', suit: 's' },
      { rank: '9', suit: 'd' },
      { rank: 'T', suit: 'h' },
    ])
    beginHand(game, 1_000)

    expect(game.focusedHand.cardTotal).toBe(11)

    playAction(game, 'double')

    expect(snapshotGame(game).stage).toBe('settled')
    expect(game.player.hands[0].cards).toHaveLength(3)
    expect(game.player.hands[0].betAmount).toBe(2_000)
  })

  it('pays a natural blackjack at three-to-two', () => {
    const game = createGame()
    arrangeTopCards(game, [
      { rank: 'A', suit: 'h' },
      { rank: '9', suit: 'c' },
      { rank: 'T', suit: 's' },
      { rank: '7', suit: 'd' },
    ])
    beginHand(game, 1_000)

    const snapshot = snapshotGame(game)

    expect(snapshot.stage).toBe('settled')
    expect(snapshot.hands[0].blackjack).toBe(true)
    expect(snapshot.hands[0].winner).toBe('player')
    expect(snapshot.balanceCents).toBe(101_500)
  })

  it('settles insurance separately when the dealer has blackjack', () => {
    const game = createGame()
    arrangeTopCards(game, [
      { rank: '9', suit: 'h' },
      { rank: 'A', suit: 'c' },
      { rank: '7', suit: 's' },
      { rank: 'T', suit: 'd' },
    ])
    beginHand(game, 1_000)

    expect(game.state.step).toBe(GameStep.WaitingForInsuranceInput)

    playAction(game, 'insure')

    const snapshot = snapshotGame(game)
    expect(snapshot.stage).toBe('settled')
    expect(snapshot.dealerBlackjack).toBe(true)
    expect(snapshot.hands[0].winner).toBe('dealer')
    expect(snapshot.balanceCents).toBe(100_000)
  })
})

describe('split-ace decisions on the live table', () => {
  function dealAces(upcard: string, bankroll: number, drawAce = false) {
    const game = createGame(bankroll)
    arrangeTopCards(game, [
      { rank: 'A', suit: 'h' }, { rank: upcard, suit: 'c' },
      { rank: 'A', suit: 's' }, { rank: '9', suit: 'd' },
      { rank: '8', suit: 'h' }, { rank: drawAce ? 'A' : '6', suit: 'd' },
      { rank: 'T', suit: 's' },
    ])
    beginHand(game, 1_000)
    return game
  }

  it.each(['2', '3', '4', '5', '6'])('offers the first split vs %s with exactly one extra wager', (upcard) => {
    const game = dealAces(upcard, 2_000)
    const state = createPublicGameState(snapshotGame(game))
    expect(state.stage).toBe('playing')
    expect(state.bankrollCents).toBe(1_000)
    expect(availableActions(game)).toContain('split')
    expect(recommendBasicStrategy(state, state.hands[0]).action).toBe('split')
    playAction(game, 'split')
    expect(snapshotGame(game).hands).toHaveLength(2)
  })

  it.each(['2', '3', '4', '5', '6'])('uses soft 12 vs %s when one cent short of a split', (upcard) => {
    const game = dealAces(upcard, 1_999)
    const state = createPublicGameState(snapshotGame(game))
    const advice = recommendBasicStrategy(state, state.hands[0])
    expect(availableActions(game)).toEqual(['hit', 'stand'])
    expect(advice.action).toBe('hit')
    expect(advice.legalAlternatives).toEqual(['stand'])
    expect(advice.concise).toContain('balance')
  })

  it('excludes unaffordable wagers from live mathematical analysis', () => {
    const game = dealAces('3', 1_500)
    const state = createPublicGameState(snapshotGame(game))
    const analysis = analyzeObservableActions(state, state.hands[0])
    expect(analysis.actions.map((entry) => entry.action).sort()).toEqual(availableActions(game))
  })

  it('finishes both split hands when the second ace draws another ace and resplitting is off', () => {
    const game = dealAces('3', 100_000, true)
    playAction(game, 'split')
    const table = snapshotGame(game)
    expect(table.hands.map((hand) => hand.cards.map((card) => card.rank))).toEqual([['A', '8'], ['A', 'A']])
    expect(table.stage).toBe('settled')
    expect(availableActions(game)).toEqual([])
  })
})
