import { it } from 'vitest'
import type { HandView, TableSnapshot } from '../blackjack'
import { createPublicGameState } from './publicGameState'
import {
  analyzeComposition,
  analyzeCompositionTable,
  analyzeObservableActions,
} from './expectedValue'

function hand(ranks: string[], total: number): HandView {
  return {
    id: 'ev-benchmark-hand',
    betCents: 1000,
    cards: ranks.map((rank, index) => ({
      id: `benchmark-card-${index}`,
      faceUp: true,
      rank,
      suit: index === 0 ? 'h' : 'd',
    })),
    total,
    isSoft: false,
    blackjack: false,
    busted: false,
    allowDouble: ranks.length === 2,
    allowSplit: ranks.length === 2 && ranks[0] === ranks[1],
    allowSurrender: false,
    splitCount: 0,
    fromSplit: false,
    fromAceSplit: false,
    hasAces: false,
    winner: null,
    isFocused: true,
  }
}

function snapshot(playerHand: HandView): TableSnapshot {
  return {
    stage: 'playing',
    dealerCards: [
      { id: 'benchmark-hole', faceUp: false, rank: null, suit: null },
      { id: 'benchmark-upcard', faceUp: true, rank: '6', suit: 's' },
    ],
    dealerTotal: 6,
    dealerBlackjack: false,
    dealerBusted: false,
    hands: [playerHand],
    balanceCents: 100000,
    cardsRemaining: 48,
    focusedHandIndex: 0,
  }
}

const hardSixteen = hand(['T', '6'], 16)
const hardState = createPublicGameState(snapshot(hardSixteen))
const hardTableComposition = [1, 2, 0, 1, 1, 2, 0, 1, 0, 4]
const splitEights = hand(['8', '8'], 16)
const splitState = createPublicGameState(snapshot(splitEights))
const splitComposition = [0, 0, 0, 0, 1, 0, 2, 0, 0, 1]

it('benchmarks finite-deck EV performance baselines', async ({ bench }) => {
  await bench('observable hard-16 action EV (one deck, S17)', () => {
    analyzeObservableActions(hardState, hardSixteen)
  }).run()

  await bench('hard-hand table generation (compact finite shoe)', () => {
    analyzeCompositionTable(hardTableComposition, hardState, 'hard')
  }).run()

  await bench('exact split-8 recursion (compact finite shoe)', () => {
    analyzeComposition(splitComposition, splitState, splitEights)
  }).run()
})
