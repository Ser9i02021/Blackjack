import { describe, expect, it } from 'vitest'
import { availableActions, playAction, snapshotGame } from '../blackjack'
import { compositionExamples, createPracticeRound, presets, ruleExamples } from '../practice'
import { standardRules } from '../casinoRules'
import { standardShoe } from '../shoe'
import { createPublicGameState, publicExposedCards } from './publicGameState'
import { calculateCount, createShoeObservationState, observePublicCards } from './exposedCardLedger'
import { analyzeJoint } from './jointStrategy'

const shoe = { ...standardShoe, casino: standardRules }
function shared(bankroll: number, rules = standardRules) {
  const deal = ruleExamples.find(d => d.title === 'One double left')!
  const { game } = createPracticeRound({ ...deal, bankroll }, { ...shoe, casino: rules })
  playAction(game,'split')
  return game
}
const read = (game: ReturnType<typeof shared>) => createPublicGameState(snapshotGame(game))

describe('live composition and joint play', () => {
  it('uses exposed ranks when the hand, upcard, count and depth are identical', () => {
    const results = compositionExamples(shoe).map(deal => {
      const { game, history } = createPracticeRound(deal, shoe)
      const s = read(game)
      s.exposedCards = [...history,...publicExposedCards(s)]
      const ledger = observePublicCards(createShoeObservationState(312,312),s.exposedCards,s.cardsRemaining)
      expect(calculateCount(ledger,'hilo')).toMatchObject({runningCount:0,trueCount:0})
      expect(s.cardsRemaining).toBe(156)
      const r = analyzeJoint(s)!
      expect(r.unseen.reduce((a,b)=>a+b)).toBe(157)
      expect(r.method).toBe('exact')
      return r.actions[0].action
    })
    expect(results).toEqual(['stand','hit'])
  })

  it('reserves a single extra wager for 11 instead of 10', () => {
    const r = analyzeJoint(read(shared(3000)))!
    expect(r).toMatchObject({method:'exact',hands:2,spare:1,slots:2})
    expect(r.actions[0].action).toBe('hit')
    expect(r.actions[0].ev).toBeCloseTo(0.97041245446,9)
    expect(r.actions[1].action).toBe('double')
    expect(r.actions[1].ev).toBeCloseTo(0.92482516143,9)
  })

  it('can double both hands when two spare wagers remain', () => {
    const g = shared(4000)
    expect(analyzeJoint(read(g))!.actions[0].action).toBe('double')
    playAction(g,'double')
    const r = analyzeJoint(read(g))!
    expect(r).toMatchObject({hands:1,spare:1,slots:2})
    expect(r.actions[0].action).toBe('double')
  })

  it('applies DAS and funds before comparing legal moves', () => {
    for (const g of [shared(2999), shared(4000,{...standardRules,doubleAfterSplit:false})]) {
      const r = analyzeJoint(read(g))!
      expect(r.actions.map(a=>a.action).sort()).toEqual(availableActions(g).sort())
      expect(r.actions.some(a=>a.action==='double')).toBe(false)
    }
  })

  it('uses the fully funded optimal hand after a negative peek without seeing the hole', () => {
    const results = ['2d','9d'].map(hole => {
      const {game} = createPracticeRound({...presets[0],cards:['Th','Tc','6s',hole,'3h','4h']},shoe)
      const s = read(game)
      const before = analyzeJoint(s)!
      s.exposedCards = [...publicExposedCards(s),...publicExposedCards(s)]
      expect(analyzeJoint(s)).toEqual(before)
      return before
    })
    expect(results[0]).toEqual(results[1])
  })

  it('honors the one-card split ace rule and values each 21 at even money', () => {
    const result = analyzeJoint(read(createPracticeRound(presets[0],shoe).game))!
    expect(result.actions[0].action).toBe('split')
    expect(result.actions[0].ev).toBeCloseTo(0.5331817,6)
    const alternate = {...shoe,casino:{...standardRules,blackjackPayout:'6:5' as const}}
    expect(analyzeJoint(read(createPracticeRound(presets[0],alternate).game))).toEqual(result)
  })

  it('keeps the shared hand cap after splitting', () => {
    const {game} = createPracticeRound({...presets[0],bankroll:8000,cards:['8h','Tc','8s','7d','8d','5d']},
      {...shoe,casino:{...standardRules,maxSplitHands:2}})
    playAction(game,'split')
    const r = analyzeJoint(read(game))!
    expect(r.slots).toBe(0)
    expect(r.actions.map(a=>a.action)).not.toContain('split')
  })

  it('labels a bounded search and still compares every legal action', () => {
    const g = shared(3000)
    const r = analyzeJoint(read(g),0)!
    expect(r.method).toBe('limited')
    expect(r.actions.map(a=>a.action).sort()).toEqual(availableActions(g).sort())
  })

  it('updates bust risk after a dealer ten rules out an ace in the hole', () => {
    const {game} = createPracticeRound({...presets[0], cards:['Th','Tc','6s','7d','','']},shoe)
    const result = analyzeJoint(read(game))!
    // Four ranks 6 through 9 plus tens, less the two tens and six shown.
    const busting = 4*24 + 96 - 3
    expect(result.bustOnHit).toBeCloseTo(busting*(285-1)/(285*308),12)
  })

  it('declines short shoes and pre-peek decisions', () => {
    const s = read(shared(4000))
    expect(analyzeJoint({...s,cardsRemaining:9})).toBeNull()
    expect(analyzeJoint({...s,stage:'insurance'})).toBeNull()
  })
})
