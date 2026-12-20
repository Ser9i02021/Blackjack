import { describe, expect, it } from 'vitest'
import { availableActions, playAction, snapshotGame } from '../blackjack'
import { createPracticeGame, ruleExamples } from '../practice'
import { standardShoe } from '../shoe'
import { standardRules } from '../casinoRules'
import { analyzeJoint } from './jointStrategy'
import { createPublicGameState } from './publicGameState'
import { sharedEightsValues } from './sharedEights'
import { composeRemainingDeck } from './expectedValue'

function deal(middle: number) {
  const example = ruleExamples.find(d => d.title === 'Last split · 8 + ' + middle)!
  const g = createPracticeGame(example, { ...standardShoe, casino: standardRules })
  playAction(g, 'split')
  playAction(g, 'split')
  return g
}

describe('exact shared-eights table', () => {
  it.each([[4, 0.0008782872767521991], [5, 0.0004537672169608681]])('checks the last slot with 8 + %i waiting', (middle, margin) => {
    const g = deal(middle)
    const s = createPublicGameState(snapshotGame(g))
    const result = analyzeJoint(s)!
    expect(result).toMatchObject({ method: 'exact', exactTable: 'shared-eights', slots: 1, hands: 3 })
    expect(result.actions.map(row => row.action).sort()).toEqual(availableActions(g).sort())
    const [first, second] = result.actions
    expect([first.action, second.action]).toEqual(['split', 'stand'])
    expect(first.ev - second.ev).toBeCloseTo(margin, 13)
    playAction(g, 'split')
    expect(availableActions(g)).not.toContain('split')
    const after = createPublicGameState(snapshotGame(g))
    expect(sharedEightsValues(after, composeRemainingDeck(after))).toBeNull()
  })

  it('rejects changes in public state, resources or relevant rules', () => {
    const s = createPublicGameState(snapshotGame(deal(4)))
    const c = composeRemainingDeck(s)
    expect(sharedEightsValues(s, c)).not.toBeNull()
    for (const rules of [{ hitSoft17: true }, { doubleAfterSplit: false },
      { maxSplitHands: 3 }, { doubleRule: '10-11' as const }, { deckCount: 8 }]) {
      expect(sharedEightsValues({ ...s, rules: { ...s.rules, ...rules } }, c)).toBeNull()
    }
    expect(sharedEightsValues({ ...s, bankrollCents: 4999 }, c)).toBeNull()
    expect(sharedEightsValues({ ...s, focusedHandIndex: 1 }, c)).toBeNull()
    expect(sharedEightsValues({ ...s, hands: [s.hands[0], s.hands[2], s.hands[1]] }, c)).toBeNull()
    expect(sharedEightsValues({ ...s, cardsRemaining: 303 }, c)).toBeNull()
    expect(sharedEightsValues({ ...s, dealerUpcard: { ...s.dealerUpcard!, rank: '9' } }, c)).toBeNull()
    c[2]--
    expect(sharedEightsValues(s, c)).toBeNull()
  })
})
