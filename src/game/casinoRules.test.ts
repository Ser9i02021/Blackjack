import { describe, expect, it } from 'vitest'
import { availableActions, beginHand, playAction, snapshotGame } from './blackjack'
import { standardRules, validRules, type CasinoRules } from './casinoRules'
import { createPracticeGame, presets, ruleExamples, type PracticeDeal } from './practice'
import { standardShoe, validShoe } from './shoe'
import { recommendBasicStrategy } from './strategy/basicStrategy'
import { analyzeObservableActions } from './strategy/expectedValue'
import { analyzeInsuranceOpportunity } from './strategy/insuranceAnalysis'
import { createPublicGameState } from './strategy/publicGameState'
import { createTrainingProgress, evaluateTrainingAnswer } from './strategy/trainingProgress'
import { compareStrategies } from './simulation/strategyComparison'

function run(cards: PracticeDeal['cards'], changes: Partial<CasinoRules> = {}, deckCount = 6) {
  return createPracticeGame({ ...presets[0], cards, bankroll: 10000 },
    { ...standardShoe, deckCount, casino: { ...standardRules, ...changes } })
}

function advice(game: ReturnType<typeof run>) {
  const state = createPublicGameState(snapshotGame(game))
  const recommendation = recommendBasicStrategy(state, state.hands[state.focusedHandIndex])
  expect(availableActions(game)).toContain(recommendation.action)
  return recommendation.action
}

const [natural, soft, hard, doubles, insurance, soft18] = ruleExamples

describe('table settings and settlements', () => {
  it('reads older shoe preferences and rejects malformed table rules', () => {
    expect(validShoe(standardShoe)).toBe(true)
    expect(validRules(standardRules)).toBe(true)
    for (const invalid of [{ blackjackPayout: '2:1' }, { insurance: 1 }, { maxSplitHands: 5 }, { doubleRule: 'all' }]) {
      expect(validShoe({ ...standardShoe, casino: { ...standardRules, ...invalid } })).toBe(false)
    }
  })

  it.each(['3:2', '6:5'] as const)('settles a natural, push and split 21 at %s', (blackjackPayout) => {
    const naturalGame = run(natural.cards, { blackjackPayout })
    expect(snapshotGame(naturalGame).balanceCents).toBe(blackjackPayout === '3:2' ? 11500 : 11200)
    expect(snapshotGame(run(['Ah','Tc','Ks','Ad','',''], { blackjackPayout })).balanceCents).toBe(10000)
    const game = run(['Ah','9c','As','Td','Ks','Qs'], { blackjackPayout })
    playAction(game, 'split')
    const end = snapshotGame(game)
    expect(end.hands.map((h) => h.blackjack)).toEqual([false, false])
    expect(end.balanceCents).toBe(12000)
  })

  it('uses the right soft 17 rule even when different games are interleaved', () => {
    const stand = run(soft.cards)
    const hit = run(soft.cards, { hitSoft17: true })
    playAction(stand, 'stand')
    playAction(hit, 'stand')
    expect(snapshotGame(stand)).toMatchObject({ dealerTotal: 17, balanceCents: 11000 })
    expect(snapshotGame(hit)).toMatchObject({ dealerTotal: 21, balanceCents: 9000 })
    const hard17 = run(['Th','7c','8s','Td','4h',''], { hitSoft17: true })
    playAction(hard17, 'stand')
    expect(snapshotGame(hard17).dealerTotal).toBe(17)
  })

  it('offers late surrender after the peek and settles half a wager once', () => {
    const game = run(hard.cards, { lateSurrender: true })
    expect(advice(game)).toBe('surrender')
    playAction(game, 'surrender')
    expect(snapshotGame(game)).toMatchObject({ stage: 'settled', balanceCents: 9500, dealerTotal: 19 })
    expect(availableActions(game)).toEqual([])
    beginHand(game, 1000)
    expect(snapshotGame(game).hands[0].surrendered).toBe(false)
    expect(() => playAction(run(hard.cards), 'surrender')).toThrow(RangeError)
    const peek = run(['Th','Tc','6s','Ad','',''], { lateSurrender: true })
    expect(snapshotGame(peek)).toMatchObject({ stage: 'settled', balanceCents: 9000 })
    const afterHit = run(hard.cards, { lateSurrender: true })
    playAction(afterHit, 'hit')
    expect(availableActions(afterHit)).not.toContain('surrender')
  })

  it('keeps insurance separate and peeks even when insurance is off', () => {
    const cards: PracticeDeal['cards'] = ['Th','Ac','6s','Kd','','']
    const game = run(cards)
    playAction(game, 'insure')
    expect(snapshotGame(game).balanceCents).toBe(10000)
    expect(snapshotGame(run(cards, { insurance: false }))).toMatchObject({ stage: 'settled', balanceCents: 9000 })
    const noNatural = run(['Th','Ac','6s','9d','',''], { lateSurrender: true })
    playAction(noNatural, 'insure')
    expect(snapshotGame(noNatural).hands[0].betCents).toBe(1000)
    playAction(noNatural, 'surrender')
    expect(snapshotGame(noNatural).balanceCents).toBe(9000)
  })

  it('computes risk and payouts for an insured 6:5 natural', () => {
    const game = run(insurance.cards, { blackjackPayout: '6:5' })
    const state = createPublicGameState(snapshotGame(game))
    const analysis = analyzeInsuranceOpportunity(state, state.hands[0])!
    const p = analysis.tenCardProbability
    const ev = analyzeObservableActions(state, state.hands[0])
    expect(ev.actions[0].ev).toBeCloseTo(1.2 * (1 - p))
    expect(analysis.evenMoney?.insuranceExpectedValuePerMainWager).toBeCloseTo(p + (1 - p) * 0.7)
    expect(analysis.evenMoney?.insuranceVariancePerMainWagerSquared).toBeGreaterThan(0)
    playAction(game, 'insure')
    expect(snapshotGame(game).balanceCents).toBe(10700)
    const push = run(['Ah','Ac','Ks','Td','',''], { blackjackPayout: '6:5' })
    playAction(push, 'insure')
    expect(snapshotGame(push).balanceCents).toBe(11000)
  })
})

describe('rule-aware decisions', () => {
  it('adjusts soft 18 and the double fallback under H17', () => {
    const cards = soft18.cards
    expect(advice(run(cards))).toBe('stand')
    expect(advice(run(cards, { hitSoft17: true }))).toBe('double')
    const limited = run(cards, { hitSoft17: true, doubleRule: '9-11' })
    expect(advice(limited)).toBe('stand')
    const state = createPublicGameState(snapshotGame(run(hard.cards, { doubleRule: '9-11' })))
    expect(analyzeObservableActions(state, state.hands[0]).actions.map((a) => a.action)).not.toContain('double')
    const nine: PracticeDeal['cards'] = ['4h','6c','5s','9d','','']
    expect(advice(run(nine, { doubleRule: '9-11' }))).toBe('double')
    expect(advice(run(nine, { doubleRule: '10-11' }))).toBe('hit')
  })

  it('uses pair-specific surrender exceptions', () => {
    const eights: PracticeDeal['cards'] = ['8h','Ac','8s','9d','','']
    const rules = { lateSurrender: true, insurance: false, hitSoft17: true }
    expect(advice(run(eights, rules))).toBe('surrender')
    expect(advice(run(eights, { ...rules, hitSoft17: false }))).toBe('split')
    expect(advice(run(eights, rules, 2))).toBe('split')
    expect(advice(run(eights, { ...rules, doubleAfterSplit: false }, 2))).toBe('surrender')
    expect(advice(run(['8h','Tc','8s','9d','',''], rules))).toBe('split')
  })

  it.each([true, false])('respects double after split = %s', (doubleAfterSplit) => {
    const rules = { doubleAfterSplit, lateSurrender: true }
    expect(advice(run(['4h','6c','4s','9d','',''], rules))).toBe(doubleAfterSplit ? 'split' : 'hit')
    const game = run(doubles.cards, rules)
    playAction(game, 'split')
    expect(availableActions(game)).not.toContain('surrender')
    expect(advice(game)).toBe(doubleAfterSplit ? 'double' : 'hit')
    expect(availableActions(game).includes('double')).toBe(doubleAfterSplit)
  })

  it('enforces a round-wide hand cap on separate branches', () => {
    const game = run(['8h','6c','8s','9d','8c','8d'], { maxSplitHands: 3 })
    playAction(game, 'split')
    playAction(game, 'split')
    playAction(game, 'stand')
    expect(snapshotGame(game).hands).toHaveLength(3)
    expect(availableActions(game)).not.toContain('split')
    expect(() => playAction(game, 'split')).toThrow(RangeError)
  })

  it.each([0, 1])('offers a resplit on ace hand %i and honors the cap', (index) => {
    const cards: PracticeDeal['cards'] = ['Ah','3c','As','9d',index ? '8h' : 'Ad',index ? 'Ad' : '8h']
    const game = run(cards, { resplitAces: true, maxSplitHands: 3 })
    playAction(game, 'split')
    expect(snapshotGame(game).focusedHandIndex).toBe(index)
    expect(availableActions(game)).toEqual(['stand', 'split'])
    expect(advice(game)).toBe('split')
    playAction(game, 'split')
    expect(snapshotGame(game).stage).toBe('settled')
    expect(snapshotGame(game).hands).toHaveLength(3)
    const capped = run(cards, { resplitAces: true, maxSplitHands: 2 })
    playAction(capped, 'split')
    expect(snapshotGame(capped).stage).toBe('settled')
  })

  it('scores surrender in exam mode', () => {
    const game = run(hard.cards, { lateSurrender: true })
    const answer = evaluateTrainingAnswer(createTrainingProgress(), 'surrender', advice(game), availableActions(game))
    expect(answer).toMatchObject({ scored: true, correct: true, expectedAction: 'surrender' })
  })

  it('allows declining a resplit and blocks a resplit with insufficient chips', () => {
    const game = run(presets[2].cards, { resplitAces: true })
    playAction(game, 'split')
    playAction(game, 'stand')
    expect(snapshotGame(game).stage).toBe('settled')
    const short = createPracticeGame({ ...presets[2], bankroll: 2000 },
      { ...standardShoe, casino: { ...standardRules, resplitAces: true } })
    playAction(short, 'split')
    expect(snapshotGame(short).stage).toBe('settled')
  })

  it('runs both comparison policies under the custom profile', async () => {
    const casino = { ...standardRules, hitSoft17: true, blackjackPayout: '6:5' as const,
      doubleRule: '10-11' as const, lateSurrender: true, insurance: false, resplitAces: true }
    const comparison = await compareStrategies({ shoe: { ...standardShoe, casino },
      seed: 46, shoes: 30, openingWagerCents: 1000 })
    expect(comparison.rules).toContain('H17 · 6:5')
    expect(comparison.basicStrategy.roundsPlayed).toBeGreaterThan(0)
  })
})

describe('opening pair audit', () => {
  function opening(pair: string, up: string, bankroll: number, deckCount: number, change: Partial<CasinoRules> = {}) {
    const cards: PracticeDeal['cards'] = [pair + 's', up + 'h', pair + 'd', '9c', '', '']
    const game = createPracticeGame({ ...presets[0], cards, bankroll },
      { ...standardShoe, deckCount, casino: { ...standardRules, insurance: false, ...change } })
    return advice(game)
  }

  it('automatically finishes a later split 21 at even money', () => {
    const game = run(['Th','9c','Ks','Td','Qh','As'])
    playAction(game, 'split')
    playAction(game, 'stand')
    const end = snapshotGame(game)
    expect(end.stage).toBe('settled')
    expect(availableActions(game)).toEqual([])
    expect(end.hands[1]).toMatchObject({ total: 21, blackjack: false, winner: 'player' })
    expect(end.balanceCents).toBe(12000)
  })

  it('distinguishes enough for a split from enough for a double afterwards', () => {
    expect(opening('4', '6', 2000, 6)).toBe('hit')
    expect(opening('4', '6', 2999, 6)).toBe('hit')
    expect(opening('4', '6', 3000, 6)).toBe('split')
    expect(opening('4', '6', 3000, 6, { doubleRule: '9-11' })).toBe('hit')
    expect(opening('4', '6', 3000, 6, { doubleRule: '9-11', maxSplitHands: 2 })).toBe('split')
    expect(opening('4', '6', 2000, 1)).toBe('double')
    expect(opening('A', '3', 2000, 6)).toBe('split')
    expect(opening('A', '3', 1999, 6)).toBe('hit')
  })

  it('respects hard-only doubling on borderline pairs of fours', () => {
    for (const [deckCount, up] of [[1, '4'], [8, '5']] as const) {
      expect(opening('4', up, 8000, deckCount, { doubleRule: '10-11' })).toBe('hit')
      expect(opening('4', up, 8000, deckCount, { doubleRule: '10-11', hitSoft17: true })).toBe('split')
      expect(opening('4', up, 8000, deckCount)).toBe('split')
    }
  })

  it('allows surrender against an ace when no double can be funded after splitting', () => {
    const rules = { hitSoft17: true, lateSurrender: true }
    expect(opening('8', 'A', 2000, 2, rules)).toBe('surrender')
    expect(opening('8', 'A', 3000, 2, rules)).toBe('split')
    expect(opening('8', 'A', 8000, 2, { ...rules, doubleAfterSplit: false })).toBe('surrender')
  })

  it('checks pair fallbacks when the extra stake is unavailable', () => {
    expect(opening('6', '3', 1999, 1)).toBe('stand')
    expect(opening('8', 'A', 1999, 1, { lateSurrender: true })).toBe('hit')
    expect(opening('6', '3', 2000, 1)).toBe('split')
  })
})
