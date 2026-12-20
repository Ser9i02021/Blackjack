import { describe, expect, it } from 'vitest'
import { availableActions, playAction, snapshotGame } from '../blackjack'
import { standardRules } from '../casinoRules'
import { createPracticeRound, deviationExamples, type PracticeDeal } from '../practice'
import { shoePresets } from '../shoe'
import { calculateCount, createShoeObservationState, observePublicCards } from './exposedCardLedger'
import { createPublicGameState, publicExposedCards } from './publicGameState'
import { depthAdvice } from './countDeviations'
import { optimizeCount, type RecursiveQuery } from './recursiveDepth'
import { analyzeJoint } from './jointStrategy'

const deep=shoePresets[4]
const drills=deviationExamples(deep)
const names=['15 vs 10 · plan the hit','10 vs 10 · two hits','14 vs 10 · 156 left','14 vs 10 · 52 left']
function round(deal:PracticeDeal,casino=standardRules){
  const {game,history}=createPracticeRound(deal,{...deep,casino})
  function view(){
    const state=createPublicGameState(snapshotGame(game))
    state.exposedCards=[...history,...publicExposedCards(state)]
    const ledger=observePublicCards(createShoeObservationState(312,312),state.exposedCards,state.cardsRemaining)
    const count=calculateCount(ledger,'hilo')
    const legal=availableActions(game).map(x=>x==='declineInsurance'?'decline-insurance':x)
    const result=depthAdvice(state,count,state.hands[state.focusedHandIndex],legal)!
    expect(result.rows.map(r=>r.action).sort()).toEqual(legal.sort())
    return {state,result,count}
  }
  return {game,view}
}

describe('recursive Hi-Lo decisions',()=>{
  it.each(names)('optimizes %s and reconciles the next public state with its branch',(name)=>{
    const {view,game}=round(drills.find(d=>d.title===name)!,{...standardRules,lateSurrender:name.startsWith('14')})
    const {result}=view()
    expect(result.rows[0].action).toBe('hit')
    expect(result.previous?.action).toBe(name.startsWith('15')?'stand':name.startsWith('10')?'double':'surrender')
    expect(result.limited).toBe(false)
    expect(result.branches.reduce((s,b)=>s+b.probability,0)).toBeCloseTo(1,13)
    expect(result.branches.reduce((s,b)=>s+b.probability*b.ev,0)).toBeCloseTo(result.rows[0].ev,13)
    const first=result.branches.find(b=>b.rank===(name.startsWith('10')?2:1))!
    playAction(game,'hit')
    const later=view()
    expect(later.state.cardsRemaining).toBe(first.left)
    expect(later.count.runningCount).toBe(first.running)
    expect(later.result.index).toBeUndefined()
    expect(later.result.rows[0].action).toBe(first.move.toLowerCase())
    expect(later.result.rows[0].ev).toBeCloseTo(first.ev,13)
    expect(later.result.rows).toHaveLength(2)
    if(first.move==='Hit'){
      playAction(game,'hit')
      const final=view()
      expect(final.state.hands[0].total).toBe(16)
      expect(final.result.rows[0].action).toBe('stand')
    }
  })
  it('ignores a prescribed next draw and the hidden dealer card',()=>{
    const deal=drills.find(x=>x.title===names[0])!
    const a=round(deal).view()
    const b=round({...deal,seed:374,cards:['5h','Tc','Ts','4d','Th','']}).view()
    expect(a.result).toEqual(b.result)
    expect(a.result.branches.find(x=>x.rank===10)?.move).toBe('Bust')
  })
  it.each([[false,'6','3','2'],[true,'5','6','A'],[true,'5','T','T']] as const)('matches fresh-shoe composition with H17 %s and %s + %s against %s',(h17,a,b,u)=>{
    const deal:PracticeDeal={...drills[0],target:undefined,cards:[a+'h',u+'c',b+'s','7d','','']}
    const {game,view}=round(deal,{...standardRules,hitSoft17:h17})
    if(u==='A')playAction(game,'declineInsurance')
    const {result,state}=view()
    const other=analyzeJoint(state)!
    expect(other.method).toBe('exact')
    for(const row of result.rows)expect(row.ev).toBeCloseTo(other.actions.find(x=>x.action===row.action)!.ev,11)
  })
  it('retains both split draws and respects the remaining bankroll',()=>{
    const deal:PracticeDeal={...drills[6],cards:['Th','6c','Ts','7d','Td','8d'],bankroll:2000}
    const {game,view}=round(deal)
    playAction(game,'split')
    const {result,count}=view()
    expect(count.runningCount).toBe(17)
    expect(result.hands).toBe(2)
    expect(result.split).toBe(true)
    expect(result.rows.map(r=>r.action).sort()).toEqual(['hit','stand'])
    playAction(game,'stand')
    expect(view().result.hands).toBe(1)
  })
  it('compares a complete two-hand tree with the explicitly limited split forecast',()=>{
    const q:RecursiveQuery={rules:{...standardRules,deckCount:6,maxSplitHands:2,shufflePenetration:.75,hitSplitAces:false,insurancePayout:'2:1'},
      left:154,running:16,up:6,cards:[[10,6],[10,2]],active:0,choices:['hit','stand','double'],spare:1}
    const full=optimizeCount(q)!
    const restricted=optimizeCount(q,1)!
    expect(full.limited).toBe(false)
    expect(restricted.limited).toBe(true)
    for(const row of full.rows)expect(row.weight>=restricted.rows.find(x=>x.action===row.action)!.weight).toBe(true)
  })
})
