import { describe, expect, it } from 'vitest'
import { availableActions, snapshotGame } from '../blackjack'
import { createPracticeRound, deviationExamples, type PracticeDeal } from '../practice'
import { standardRules } from '../casinoRules'
import { standardShoe } from '../shoe'
import { calculateCount, convertTrueCount, createShoeObservationState, observePublicCards } from './exposedCardLedger'
import { createPublicGameState, publicExposedCards } from './publicGameState'
import { countMeetsDeviationThreshold, depthAdvice, drills, ILLUSTRIOUS_18_REFERENCE } from './countDeviations'
import { scoreDepth } from './depthEV'

const examples=deviationExamples(standardShoe)
function start(deal:PracticeDeal, casino=standardRules, decks=6) {
  const {game,history}=createPracticeRound(deal,{...standardShoe,deckCount:decks,casino})
  const state=createPublicGameState(snapshotGame(game))
  const ledger=observePublicCards(createShoeObservationState(52*decks,52*decks),[...history,...publicExposedCards(state)],state.cardsRemaining)
  const count=calculateCount(ledger,'hilo')
  const legal=availableActions(game).map(x=>x==='declineInsurance'?'decline-insurance':x)
  const result=depthAdvice(state,count,state.hands[0],legal)
  return {result,count,state,legal,ledger}
}

describe('Hi-Lo opening comparisons',()=>{
  it('keeps the reference separate and compares 22 distinct decisions at the boundary',()=>{
    expect(ILLUSTRIOUS_18_REFERENCE.status).toBe('reference-only')
    expect(ILLUSTRIOUS_18_REFERENCE.rules).toMatchObject({deckCount:6,hitSoft17:false,blackjackPayout:'unspecified'})
    expect(new Set(drills.map(d=>d.id)).size).toBe(22)
    for(const d of drills){
      expect(d.baseAction).not.toBe(d.deviationAction)
      expect(countMeetsDeviationThreshold(d.threshold-1,d)).toBe(false)
      expect(countMeetsDeviationThreshold(d.threshold,d)).toBe(true)
      expect(countMeetsDeviationThreshold(d.threshold+1,d)).toBe(true)
    }
  })
  it('uses whole cards for exact boundaries and distinguishes floor and truncation',()=>{
    expect(convertTrueCount(-4,1.5)).toBe(-2)
    expect(convertTrueCount(-4,1.5,'floor')).toBe(-3)
    for(let left=1;left<=416;left++)expect(convertTrueCount(left,left/52)).toBe(52)
  })
  it.each(['hit','hit','stand','hit','stand','hit','split','insure','surrender'].map((best,i)=>({best,i})))('drill $i recommends a legal $best',({best,i})=>{
    const {result,legal,count}=start(examples[i],{...standardRules,lateSurrender:i===8})
    expect(result?.rows[0].action).toBe(best)
    expect(result?.rows.map(row=>row.action).sort()).toEqual(legal.sort())
    expect(count.runningCount).toBe(examples[i].target?.running)
    if(i===3||i===4)expect(count.trueCount).toBe(0)
    if(i===5)expect(result?.reference).toBe('stand')
    if(i===8)expect(result?.family).toBe('Fab 4')
  })
  it('never recommends an unaffordable move',()=>{
    const broke=start({...examples[6],bankroll:1000})
    expect(broke.result?.rows.map(r=>r.action).sort()).toEqual(['hit','stand'])
    expect(broke.result?.reference).toBeNull()
    expect(start({...examples[7],bankroll:1000}).result).toBeNull()
  })
  it('safely limits the chart to fresh opening decisions with a complete Hi-Lo history',()=>{
    const {state,count,ledger,legal}=start(examples[3])
    const hand=state.hands[0]
    expect(depthAdvice(state,calculateCount(ledger,'ko'),hand,legal)).toBeNull()
    expect(depthAdvice(state,{...count,observedCards:3},hand,legal)).toBeNull()
    expect(depthAdvice(state,count,{...hand,fromSplit:true},legal)).toBeNull()
    expect(depthAdvice(state,count,{...hand,cards:[...hand.cards,hand.cards[0]]},legal)).toBeNull()
    expect(start(examples[3],{...standardRules,hitSoft17:true}).result?.reference).toBeNull()
    expect(start(deviationExamples({...standardShoe,deckCount:1})[0],standardRules,1).result?.reference).toBeNull()
    expect(start({...examples[3],target:{remaining:156,running:2},cards:['8h','Tc','8s','7d','','']}).result).toBeNull()
  })
  it('ignores the actual hole and the individual prior ranks',()=>{
    const before=start(examples[3])
    const after=start({...examples[3],seed:722,cards:['Th','Tc','6s','4d','','']})
    expect(before.ledger.exposedFrequencies).not.toEqual(after.ledger.exposedFrequencies)
    expect(before.result).toEqual(after.result)
    expect(before.result?.rows[0].ev).toBeCloseTo(-0.536750487352,10)
  })
  it('values insurance before the peek from the exact remaining ten count on a fresh shoe',()=>{
    const q={a:10,b:6,up:1,left:308,running:-1,decks:6,hitSoft17:false,choices:['insure' as const]}
    expect(scoreDepth(q)?.rows[0].ev).toBeCloseTo((3*95/309-1)/2,13)
    expect(scoreDepth({...q,running:4})).toBeNull()
    expect(scoreDepth({...q,left:22})).not.toBeNull()
    expect(scoreDepth({...q,left:22,choices:['hit']})).toBeNull()
  })
})

it('recovers fresh-shoe EV exactly when the past count is marginalized out',()=>{
  for(const q of [
    {a:6,b:10,up:10,running:-1,choices:['stand','hit','double'] as const},
    {a:10,b:10,up:6,running:-1,choices:['stand','split'] as const},
    {a:2,b:5,up:1,running:1,choices:['insure','decline-insurance'] as const},
  ]){
    const fresh={...q,choices:[...q.choices],decks:6,hitSoft17:false,left:308}
    const baseline=scoreDepth(fresh)!
    let mass=0n
    const totals=new Map<string,bigint>()
    for(let offset=-10;offset<=10;offset++){
      const next=scoreDepth({...fresh,left:298,running:q.running+offset})!
      mass+=next.mass
      for(const row of next.rows)totals.set(row.action,(totals.get(row.action)??0n)+row.weight)
    }
    for(const row of baseline.rows)expect(totals.get(row.action)!*baseline.mass).toBe(mass*row.weight)
  }
})
