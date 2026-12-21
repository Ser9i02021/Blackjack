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
  const q:RecursiveQuery={rules:{...standardRules,deckCount:6,shufflePenetration:.75,hitSplitAces:false,insurancePayout:'2:1'},
    left:156,running:18,up:6,cards:[[10,10]],active:0,choices:['hit','stand','double','split'],spare:9}
  it('matches the unpruned exact one-deck calculation at 25 cards left',()=>{
    const one={...q,rules:{...q.rules,deckCount:1},up:5,left:25,running:-2}
    const r=optimizeCount(one,undefined,true)!
    expect(r.cached).toBe(true)
    expect(r.rows[0].action).toBe('stand')
    const split=r.rows.find(row=>row.action==='split')!
    expect(split.weight*2602653209585336407500n).toBe(2n*r.mass*1037858743962801122827n)
  })
  it('returns no result if interrupted and never scores a partially explored tree',()=>{
    expect(optimizeCount(q,1)).toBeNull()
    expect(optimizeCount({...q,spare:0})).toBeNull()
    expect(optimizeCount({...q,up:2})).toBeNull()
    expect(optimizeCount({...q,cards:[[8,8]]})).toBeNull()
  })
  it('reuses only a matching full-funding opening and reproduces the exact weights',()=>{
    const raw=optimizeCount(q)!
    expect(raw.pruned).toBeGreaterThan(0)
    const fast=optimizeCount({...q,spare:7},undefined,true)!
    expect(fast.cached).toBe(true)
    expect(fast.rows).toEqual(raw.rows)
    for(const rules of [{hitSoft17:true},{maxSplitHands:3},{doubleAfterSplit:false},{doubleRule:'9-11' as const},{deckCount:8}]){
      expect(optimizeCount({...q,rules:{...q.rules,...rules}},3,true)).toBeNull()
    }
    expect(optimizeCount({...q,spare:6},3,true)).toBeNull()
    expect(optimizeCount({...q,running:19},3,true)).toBeNull()
  },30000)
  it.each([false,true])('agrees exactly with a two-hand search without the group bounds, H17 %s',(hitSoft17)=>{
    const test={...q,running:-3,rules:{...q.rules,hitSoft17,maxSplitHands:2}}
    const a=optimizeCount(test)!
    const b=optimizeCount(test,undefined,false,false)!
    expect(a.pruned).toBeGreaterThan(0)
    expect(a.rows).toEqual(b.rows)
    expect(a.mass).toBe(b.mass)
  },30000)
  it('reaches four hands, preserves a tie and reserves the final split for the later pair',()=>{
    const {game,view}=round(drills.find(d=>d.title==='Tens vs 6 · four hands')!)
    for(const [move,slots,running] of [
      ['split',3,18],['split',2,17],['stand',1,15],['stand',1,15],['split',1,15],['stand',0,15],
    ] as const){
      const {result,count,state}=view()
      expect(count.runningCount).toBe(running)
      expect(result.slots).toBe(slots)
      expect(result.rows[0].action).toBe(move)
      expect(result.cached).toBe(slots===3)
      if(slots===1&&state.focusedHandIndex===0){
        expect(result.rows[1].action).toBe('split')
        expect(result.rows[0].weight).toEqual(result.rows[1].weight)
      }
      if(!slots)expect(state.hands).toHaveLength(4)
      playAction(game,move)
    }
    expect(snapshotGame(game).stage).toBe('settled')
  },30000)
  it('updates a waiting 12 after a bust, including the information in the bust card',()=>{
    const deal=drills.find(d=>d.title==='Tens vs 6 · the waiting 12')!
    for(const move of ['hit','stand'] as const){
      const {game,view}=round(deal)
      playAction(game,'split')
      const {result}=view()
      expect(result.branches.find(b=>b.rank===10)?.move).toBe('#2 hit')
      expect(result.branches.reduce((s,b)=>s+b.ev*b.probability,0)).toBeCloseTo(result.rows.find(r=>r.action==='hit')!.ev,13)
      playAction(game,move)
      const next=view()
      expect(next.state.hands[1].total).toBe(12)
      expect(next.count.runningCount).toBe(move==='hit'?-2:-1)
      expect(next.result.rows[0].action).toBe(move)
    }
  })
  it('accounts for spending the last spare bet on a double before the second pair',()=>{
    const base:RecursiveQuery={...q,left:154,running:18,cards:[[10,8],[10,10]],choices:['hit','stand','double'],spare:1}
    const a=optimizeCount(base)!
    const b=optimizeCount({...base,rules:{...base.rules,maxSplitHands:2}})!
    const weight=(r:typeof a,move:string)=>r.rows.find(x=>x.action===move)!.weight
    expect(weight(a,'double')).toBe(weight(b,'double'))
    expect(weight(a,'stand')).toBeGreaterThan(weight(b,'stand'))
    expect(a.branches.find(x=>x.rank===10)?.move).toBe('#2 split')
  },30000)
})
