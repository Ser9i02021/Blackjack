import { describe, expect, it } from 'vitest'
import type { HandView, TableSnapshot } from '../blackjack'
import { COUNTING_SYSTEMS, countingTag } from './countingSystems'
import { createCountState, observeExposedCards } from './cardCounting'
import { createPublicGameState } from './publicGameState'
import {
  analyzeComposition,
  analyzeCompositionTable,
  analyzeDealerOutcomes,
  analyzeObservableActions,
  compareDealerRules,
  composeRemainingDeck,
  compositionBeforeCurrentDeal,
  createFullComposition,
  effectOfRemoval,
  insuranceProbability,
} from './expectedValue'
import { analyzeShoePenetration } from './tableAnalysis'

function hand(cards: Array<[string, string]>, total: number, isSoft = false): HandView {
  return {
    id: 'hand-ev', betCents: 1000,
    cards: cards.map(([rank, suit], index) => ({ id: `ev-card-${index}`, faceUp: true, rank, suit })),
    total, isSoft, blackjack: false, busted: false, allowDouble: cards.length === 2, allowSplit: cards.length === 2 && cards[0][0] === cards[1][0], allowSurrender: false, splitCount: 0, fromSplit: false, fromAceSplit: false, hasAces: cards.length === 2 && cards.every(([rank]) => rank === 'A'), winner: null, isFocused: true,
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

  it('recursively values hit decisions beyond the first card', () => {
    const publicState = createPublicGameState(snapshot())
    const initialHand = publicState.hands[0]
    const composition = composeRemainingDeck(publicState)
    const analysis = analyzeObservableActions(publicState, initialHand)
    const hit = analysis.actions.find((action) => action.action === 'hit')
    if (!hit) throw new Error('Expected a hit estimate.')

    let oneCardThenStandEV = 0
    const unseenCards = composition.reduce((sum, count) => sum + count, 0)
    for (let rankIndex = 0; rankIndex < composition.length; rankIndex += 1) {
      const count = composition[rankIndex]
      if (count === 0) continue
      const rank = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T'][rankIndex]
      const cards = [...initialHand.cards.map((card) => [card.rank ?? '', card.suit ?? 's'] as [string, string]), [rank, 's'] as [string, string]]
      const childHand = hand(cards, cards.reduce((sum, [cardRank]) => (
        sum + (cardRank === 'A' ? 1 : Number(cardRank) || 10)
      ), 0))
      const nextComposition = [...composition]
      nextComposition[rankIndex] -= 1
      const childStand = analyzeComposition(nextComposition, publicState, childHand)
        .actions.find((action) => action.action === 'stand')
      if (childStand) oneCardThenStandEV += (count / unseenCards) * childStand.ev
      else oneCardThenStandEV -= count / unseenCards
    }

    expect(hit.uncertainty).toContain('recursion')
    expect(hit.ev).toBeGreaterThanOrEqual(oneCardThenStandEV - 1e-10)
  })

  it('calculates exact insurance ten-card probability from observable composition', () => {
    const publicState = createPublicGameState(snapshot(48, 'A'))
    const probability = insuranceProbability(publicState)

    expect(probability).toBeGreaterThan(0)
    expect(probability).toBeLessThan(1)
  })

  it('validates dealer outcome probabilities and compares S17 with H17', () => {
    const publicState = createPublicGameState(snapshot())
    const dealer = analyzeDealerOutcomes(publicState)
    if (!dealer) throw new Error('Expected dealer outcome analysis.')

    expect(dealer.totalProbability).toBeCloseTo(1, 12)
    expect(dealer.bust).toBeGreaterThan(0)
    const comparison = compareDealerRules(publicState, publicState.hands[0])

    expect(comparison.map((profile) => profile.rule)).toEqual(['S17', 'H17'])
    expect(comparison[0].actions.find((action) => action.action === 'stand')?.ev)
      .not.toBe(comparison[1].actions.find((action) => action.action === 'stand')?.ev)
  })

  it('pays a player natural 3:2 and pushes against dealer blackjack', () => {
    const natural = hand([['A', 'h'], ['T', 'd']], 21)
    natural.blackjack = true
    const publicState = createPublicGameState(snapshot(48, 'A'))
    publicState.stage = 'insurance'
    publicState.hands = [natural]
    const dealer = analyzeDealerOutcomes(publicState)
    const analysis = analyzeObservableActions(publicState, natural)
    if (!dealer || analysis.actions.length !== 1) throw new Error('Expected natural-blackjack analysis.')

    expect(analysis.actions[0].action).toBe('stand')
    expect(analysis.actions[0].distribution.push).toBeCloseTo(dealer.blackjack)
    expect(analysis.actions[0].ev).toBeCloseTo((1 - dealer.blackjack) * 1.5)
  })

  it('includes exact late-surrender value only when the rule is enabled', () => {
    const publicState = createPublicGameState(snapshot())
    publicState.rules = { ...publicState.rules, lateSurrender: true }
    publicState.hands[0].allowSurrender = true
    const analysis = analyzeObservableActions(publicState, publicState.hands[0])
    const beforePeek = { ...publicState, stage: 'insurance' as const }

    expect(analysis.actions.find((action) => action.action === 'surrender')?.ev).toBe(-0.5)
    expect(analyzeObservableActions(beforePeek, beforePeek.hands[0])
      .actions.some((action) => action.action === 'surrender')).toBe(false)
    expect(analyzeObservableActions(createPublicGameState(snapshot()), createPublicGameState(snapshot()).hands[0])
      .actions.some((action) => action.action === 'surrender')).toBe(false)
  })

  it('conditions active-play EV on the dealer peek ruling out blackjack', () => {
    const publicState = createPublicGameState(snapshot(48, 'A'))
    const playing = analyzeObservableActions(publicState, publicState.hands[0])
    const beforePeek = createPublicGameState(snapshot(48, 'A'))
    beforePeek.stage = 'insurance'
    const insuranceStage = analyzeObservableActions(beforePeek, beforePeek.hands[0])
    const playingStand = playing.actions.find((action) => action.action === 'stand')
    const insuranceStand = insuranceStage.actions.find((action) => action.action === 'stand')
    const dealer = analyzeDealerOutcomes(beforePeek)
    if (!playingStand || !insuranceStand || !dealer) throw new Error('Expected stand valuations.')

    expect(playingStand.distribution.lose).toBeLessThan(insuranceStand.distribution.lose)
    expect(dealer.blackjack).toBeGreaterThan(0)
  })

  it('calculates cards to the configured cut-card penetration', () => {
    expect(analyzeShoePenetration(1, 13, 0.75)).toMatchObject({
      cardsDealt: 39,
      penetration: 0.75,
      cardsUntilCutCard: 0,
      cutCardReached: true,
    })
    expect(analyzeShoePenetration(6, 300, 0.75).cardsUntilCutCard).toBe(222)
    expect(() => analyzeShoePenetration(1, 53, 0.75)).toThrow(RangeError)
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

  it('reconstructs the pre-deal shoe composition from visible current-round cards', () => {
    const publicState = createPublicGameState(snapshot())

    expect(compositionBeforeCurrentDeal(publicState)).toEqual(createFullComposition())
  })

  it('keeps prior-round exposed cards removed when reconstructing the pre-deal composition', () => {
    const publicState = createPublicGameState(snapshot())
    publicState.exposedCards = [
      { id: 'previous-five', rank: '5', suit: 'h' },
      { id: 'previous-ten', rank: 'T', suit: 'd' },
    ]
    const expected = createFullComposition()
    expected[4] -= 1
    expected[9] -= 1

    expect(compositionBeforeCurrentDeal(publicState)).toEqual(expected)
  })

  it('builds a conditional hard-hand table from one pre-deal composition', () => {
    const publicState = createPublicGameState(snapshot())
    const preDealComposition = [0, 2, 1, 0, 0, 1, 0, 0, 0, 4]
    const table = analyzeCompositionTable(preDealComposition, publicState, 'hard')
    const hardFive = table.rows.find((row) => row.label === 'Hard 5')
    const hardTwelve = table.rows.find((row) => row.label === 'Hard 12')
    const unavailableHardNineteen = table.rows.find((row) => row.label === 'Hard 19')

    expect(table.rows).toHaveLength(16)
    expect(hardFive?.analysis).not.toBeNull()
    expect(hardTwelve?.analysis).not.toBeNull()
    expect(unavailableHardNineteen).toMatchObject({
      analysis: null,
      unavailableReason: 'The pre-deal composition does not contain the dealer upcard and starting hand.',
    })

    const expectedComposition = [...preDealComposition]
    expectedComposition[5] -= 1
    expectedComposition[1] -= 1
    expectedComposition[2] -= 1
    const direct = analyzeComposition(expectedComposition, publicState, hand([['2', 'h'], ['3', 'd']], 5))
    expect(hardFive?.analysis?.actions.map((action) => [action.action, action.ev]))
      .toEqual(direct.actions.map((action) => [action.action, action.ev]))
  })

  it('can calculate a starting-hand column for a selected dealer upcard', () => {
    const publicState = createPublicGameState(snapshot())
    const preDealComposition = [0, 2, 1, 0, 0, 1, 1, 0, 0, 4]
    publicState.dealerUpcard = null
    const table = analyzeCompositionTable(preDealComposition, publicState, 'hard', '7')

    expect(table.dealerUpcard).toBe('7')
    expect(table.rows.find((row) => row.label === 'Hard 5')?.analysis).not.toBeNull()
  })

  it('matches independently enumerable EV for a deterministic hard 20 versus dealer 17', () => {
    const publicState = createPublicGameState(snapshot())
    const preDealComposition = [0, 0, 0, 0, 0, 0, 1, 0, 0, 8]
    const table = analyzeCompositionTable(preDealComposition, publicState, 'hard', '7')
    const hardTwenty = table.rows.find((row) => row.label === 'Hard 20')?.analysis

    expect(hardTwenty?.actions.find((action) => action.action === 'stand')?.ev).toBeCloseTo(1, 12)
    expect(hardTwenty?.actions.find((action) => action.action === 'hit')?.ev).toBeCloseTo(-1, 12)
    expect(hardTwenty?.actions.find((action) => action.action === 'double')?.ev).toBeCloseTo(-2, 12)
  })

  it('matches independent finite-shoe enumeration for mixed-rank hard 12 under S17 and H17', () => {
    const publicState = createPublicGameState(snapshot())
    const preDealComposition = [1, 2, 0, 1, 1, 2, 0, 1, 0, 4]
    const s17 = analyzeCompositionTable(preDealComposition, publicState, 'hard')
      .rows.find((row) => row.label === 'Hard 12')?.analysis
    publicState.rules = { ...publicState.rules, hitSoft17: true }
    const h17 = analyzeCompositionTable(preDealComposition, publicState, 'hard')
      .rows.find((row) => row.label === 'Hard 12')?.analysis

    expect(s17?.actions.find((action) => action.action === 'stand')?.ev).toBeCloseTo(-131 / 504, 12)
    expect(s17?.actions.find((action) => action.action === 'hit')?.ev).toBeCloseTo(-1061 / 3780, 12)
    expect(s17?.actions.find((action) => action.action === 'double')?.ev).toBeCloseTo(-1061 / 1890, 12)
    expect(h17?.actions.find((action) => action.action === 'stand')?.ev).toBeCloseTo(-163 / 756, 12)
    expect(h17?.actions.find((action) => action.action === 'hit')?.ev).toBeCloseTo(-2147 / 7560, 12)
    expect(h17?.actions.find((action) => action.action === 'double')?.ev).toBeCloseTo(-2147 / 3780, 12)
  })

  it('conditions ace-upcard hard-hand table EV on the peek excluding blackjack', () => {
    const publicState = createPublicGameState(snapshot(48, 'A'))
    const preDealComposition = [1, 0, 0, 0, 0, 4, 0, 0, 0, 3]
    const table = analyzeCompositionTable(preDealComposition, publicState, 'hard')
    const hardTwenty = table.rows.find((row) => row.label === 'Hard 20')?.analysis
    const remaining = [...preDealComposition]
    remaining[0] -= 1
    remaining[9] -= 2
    const noPeekStand = analyzeComposition(
      remaining,
      { ...publicState, stage: 'insurance' },
      hand([['T', 'h'], ['T', 'd']], 20),
    ).actions.find((action) => action.action === 'stand')

    expect(hardTwenty?.actions.find((action) => action.action === 'stand')?.ev).toBeCloseTo(1, 12)
    expect(noPeekStand?.ev).toBeCloseTo(3 / 5, 12)
  })

  it('conditions ten-upcard hard-hand table EV on the peek excluding an ace', () => {
    const publicState = createPublicGameState(snapshot(48, 'T'))
    const preDealComposition = [1, 0, 0, 0, 0, 0, 0, 4, 0, 3]
    const table = analyzeCompositionTable(preDealComposition, publicState, 'hard')
    const hardTwenty = table.rows.find((row) => row.label === 'Hard 20')?.analysis
    const remaining = [...preDealComposition]
    remaining[9] -= 3
    const noPeekStand = analyzeComposition(
      remaining,
      { ...publicState, stage: 'insurance' },
      hand([['T', 'h'], ['T', 'd']], 20),
    ).actions.find((action) => action.action === 'stand')

    expect(hardTwenty?.actions.find((action) => action.action === 'stand')?.ev).toBeCloseTo(1, 12)
    expect(noPeekStand?.ev).toBeCloseTo(3 / 5, 12)
  })

  it('includes exact late surrender only when enabled and the initial decision is active', () => {
    const publicState = createPublicGameState(snapshot())
    const composition = [0, 0, 0, 0, 0, 2, 0, 0, 0, 2]
    const hardSixteen = hand([['T', 'h'], ['6', 'd']], 16)
    hardSixteen.allowSurrender = true
    publicState.rules = { ...publicState.rules, lateSurrender: true }
    const activeSurrender = analyzeComposition(composition, publicState, hardSixteen)
      .actions.find((action) => action.action === 'surrender')
    publicState.stage = 'insurance'
    const beforePeekSurrender = analyzeComposition(composition, publicState, hardSixteen)
      .actions.find((action) => action.action === 'surrender')
    publicState.rules = { ...publicState.rules, lateSurrender: false }
    publicState.stage = 'playing'
    const disabledSurrender = analyzeComposition(composition, publicState, hardSixteen)
      .actions.find((action) => action.action === 'surrender')

    expect(activeSurrender?.ev).toBe(-0.5)
    expect(beforePeekSurrender).toBeUndefined()
    expect(disabledSurrender).toBeUndefined()
  })

  it('builds soft and pair tables with split outcomes kept in hand-count units', () => {
    const publicState = createPublicGameState(snapshot())
    const preDealComposition = [2, 2, 0, 0, 0, 1, 0, 0, 0, 4]
    const softTable = analyzeCompositionTable(preDealComposition, publicState, 'soft')
    const pairTable = analyzeCompositionTable(preDealComposition, publicState, 'pairs')
    const softThirteen = softTable.rows.find((row) => row.label === 'Soft 13')
    const pairTwos = pairTable.rows.find((row) => row.label === '2s')

    expect(softTable.rows).toHaveLength(8)
    expect(softThirteen?.analysis).not.toBeNull()
    expect(pairTable.rows).toHaveLength(10)
    expect(pairTwos?.analysis?.actions.some((action) => action.action === 'split')).toBe(true)
    expect(pairTwos?.analysis?.actions.find((action) => action.action === 'split')?.distributionUnit)
      .toBe('expected-hand-counts')
  })

  it('marks split EV unavailable in a table row when exact split recursion cannot proceed', () => {
    const publicState = createPublicGameState(snapshot())
    const preDealComposition = [0, 2, 0, 0, 0, 1, 0, 0, 0, 2]
    const table = analyzeCompositionTable(preDealComposition, publicState, 'pairs')
    const pairTwos = table.rows.find((row) => row.label === '2s')

    expect(pairTwos?.analysis?.unavailableActions).toContain('split')
    expect(pairTwos?.analysis?.actions.some((action) => action.action === 'split')).toBe(false)
  })

  it('keeps split valuation unavailable when exact recursion exceeds its state budget', () => {
    const publicState = createPublicGameState(snapshot())
    const splitHand = hand([['8', 'h'], ['8', 'd']], 16)
    const composition = createFullComposition()
    composition[5] -= 1
    composition[7] -= 2
    const analysis = analyzeComposition(composition, publicState, splitHand)

    expect(analysis.unavailableActions).toContain('split')
    expect(analysis.uncertainty).toContain('could not be calculated within the solver limits')
    expect(analysis.actions.some((action) => action.action === 'split')).toBe(false)
  })

  it('exactly values a split in a small finite composition and reports hand-count outcomes', () => {
    const publicState = createPublicGameState(snapshot())
    const splitHand = hand([['8', 'h'], ['8', 'd']], 16)
    const composition = [0, 0, 0, 0, 1, 0, 2, 0, 0, 1]
    const analysis = analyzeComposition(composition, publicState, splitHand)
    const split = analysis.actions.find((action) => action.action === 'split')
    if (!split) throw new Error('Expected exact split valuation for the small composition.')

    expect(split.distributionUnit).toBe('expected-hand-counts')
    expect(split.distribution.win + split.distribution.lose + split.distribution.push)
      .toBeCloseTo(2, 10)
    expect(analysis.unavailableActions).not.toContain('split')
  })

  it('respects double-after-split when valuing split hands', () => {
    const publicState = createPublicGameState(snapshot())
    const splitHand = hand([['5', 'h'], ['5', 'd']], 10)
    splitHand.fromSplit = true
    splitHand.splitCount = 1
    const composition = [0, 0, 0, 1, 1, 1, 0, 0, 0, 1]
    publicState.rules = { ...publicState.rules, maxSplitHands: 3 }
    const dasEV = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')?.ev
    publicState.rules = { ...publicState.rules, doubleAfterSplit: false }
    const noDasEV = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')?.ev

    expect(dasEV).toBeDefined()
    expect(noDasEV).toBeDefined()
    expect(dasEV).toBeGreaterThan(noDasEV ?? Infinity)
  })

  it('respects the configured resplit-depth limit', () => {
    const publicState = createPublicGameState(snapshot())
    const splitHand = hand([['8', 'h'], ['8', 'd']], 16)
    const composition = [0, 0, 0, 0, 0, 0, 0, 2, 0, 3]
    publicState.rules = { ...publicState.rules, maxSplitHands: 2 }
    const limitedEV = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')?.ev
    publicState.rules = { ...publicState.rules, maxSplitHands: 3 }
    const resplitEV = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')?.ev

    expect(limitedEV).toBeDefined()
    expect(resplitEV).toBeDefined()
    expect(resplitEV).toBeGreaterThan(limitedEV ?? Infinity)
  })

  it('only resplits aces when the rule allows it', () => {
    const publicState = createPublicGameState(snapshot())
    const splitHand = hand([['A', 'h'], ['A', 'd']], 12)
    const composition = [2, 3, 0, 0, 0, 0, 0, 0, 0, 0]
    publicState.rules = {
      ...publicState.rules,
      maxSplitHands: 3,
      hitSplitAces: false,
      resplitAces: false,
    }
    const lockedEV = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')?.ev
    publicState.rules = { ...publicState.rules, resplitAces: true }
    const resplitEV = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')?.ev

    expect(lockedEV).toBeDefined()
    expect(resplitEV).toBeGreaterThan(lockedEV ?? Infinity)
  })

  it('locks split aces after one card unless hitting them is configured', () => {
    const publicState = createPublicGameState(snapshot())
    const splitHand = hand([['A', 'h'], ['A', 'd']], 12)
    const composition = [0, 3, 0, 0, 0, 0, 0, 0, 0, 2]
    publicState.rules = { ...publicState.rules, hitSplitAces: false }
    const lockedEV = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')?.ev
    publicState.rules = { ...publicState.rules, hitSplitAces: true }
    const hitEV = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')?.ev

    expect(lockedEV).toBeDefined()
    expect(hitEV).toBeDefined()
    expect(hitEV).toBeGreaterThan(lockedEV ?? Infinity)
  })

  it('treats split 21 as an ordinary 1:1 win, not a natural', () => {
    const publicState = createPublicGameState(snapshot())
    const splitHand = hand([['T', 'h'], ['T', 'd']], 20)
    const composition = [2, 0, 0, 0, 0, 0, 0, 0, 0, 1]
    const split = analyzeComposition(composition, publicState, splitHand)
      .actions.find((action) => action.action === 'split')

    expect(split).toMatchObject({
      ev: 2,
      distribution: { win: 2, lose: 0, push: 0 },
      distributionUnit: 'expected-hand-counts',
    })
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
