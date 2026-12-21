import {describe,it,expect} from 'vitest'
import {availableActions,playAction,snapshotGame} from '../blackjack'
import {createPracticeRound,deviationExamples} from '../practice'
import {standardShoe} from '../shoe'
import {standardRules} from '../casinoRules'
import {createPublicGameState,publicExposedCards} from './publicGameState'
import {calculateCount,createShoeObservationState,observePublicCards} from './exposedCardLedger'
import {depthAdvice} from './countDeviations'
import data from '../../rareResults.json'

function start(title:string){
  const shoe={...standardShoe,casino:standardRules}
  const deal=deviationExamples(shoe).find(x=>x.title===title)!
  const {game,history}=createPracticeRound(deal,shoe)
  function inspect(){
    const s=createPublicGameState(snapshotGame(game))
    const obs=observePublicCards(createShoeObservationState(312,312),[...history,...publicExposedCards(s)],s.cardsRemaining)
    const count=calculateCount(obs,'hilo')
    const moves=availableActions(game).map(x=>x==='declineInsurance'?'decline-insurance':x)
    const answer=depthAdvice(s,count,s.hands[s.focusedHandIndex],moves)!
    expect(answer.rows.map(x=>x.action).sort()).toEqual(moves.sort())
    return {s,count,action:answer.rows[0].action,rows:answer.rows}
  }
  return {game,inspect}
}

describe('rare-event study',()=>{
  it.each([['stand','stand',-2],['hit','hit',-3]] as const)('replays the two 12s after %s', (move,next,running)=>{
    const {game,inspect}=start('Two 12s · shared information')
    const open=inspect()
    expect(open.action).toBe('stand')
    expect(open.count.runningCount).toBe(-4)
    expect(open.rows.find(v=>v.action==='split')!.ev).toBeCloseTo(data.demo.opening.split,13)
    playAction(game,'split')
    const first=inspect()
    expect(first.s.hands.map(h=>h.total)).toEqual([12,12])
    expect(first.count.runningCount).toBe(-2)
    expect(first.s.cardsRemaining).toBe(156)
    expect(first.action).toBe('hit')
    expect(first.rows[0].ev-first.rows[1].ev).toBeCloseTo(data.case.gain,13)
    playAction(game,move)
    const second=inspect()
    expect(second.s.focusedHandIndex).toBe(1)
    expect(second.count.runningCount).toBe(running)
    expect(second.action).toBe(next)
  },30000)

  it.each([[12,'stand'],[14,'split']] as const)('uses the exact count +%i', (rc,action)=>{
    const {inspect}=start('Tens vs 6 · RC +'+rc)
    const initial=inspect()
    expect(initial.count.trueCount).toBe(4)
    expect(initial.action).toBe(action)
    const r=data.grid.find(v=>v.left===156&&v.up===6&&v.rc===rc&&v.spare===7)!
    expect(initial.rows.find(v=>v.action==='split')!.ev).toBeCloseTo(r.split,14)
  })
  it('accounts for every stratum and all repeated draws',()=>{
    expect(data.bands.reduce((s,v)=>s+v.pop,0)).toBe(data.freq.band.n)
    expect(data.hardRows).toHaveLength(15)
    expect(data.bands.reduce((s,v)=>s+v.pop*v.gap,0)/data.N).toBeCloseTo(data.tens.gain.mean,14)
    expect(data.hardRows.reduce((s,v)=>s+v.population*v.indexGain,0)/data.N).toBeCloseTo(data.hard.indexEV.mean,14)
    expect(data.demo.branches.reduce((s,v)=>s+v.probability,0)).toBeCloseTo(1,12)
    expect(data.demo.branches.filter(v=>v.next==='hit').map(v=>v.rank)).toEqual([10])
  })
  it('keeps the conditional comparison distinct from changing table limits',()=>{
    expect(data.grid).toHaveLength(127)
    for(const r of data.grid){
      expect(r.resplitOption).toBeGreaterThanOrEqual(0)
      if(r.spare===1)expect(r.resplitOption).toBe(0)
      expect(r.previous).toBe(r.now)
      expect(r.split>r.stand?'split':'stand').toBe(r.now)
    }
    expect(data.demo.opening.stand-data.demo.opening.split).toBeGreaterThan(data.case.gain)
    expect(Math.abs(data.pair.paired.mean-data.case.gain)).toBeLessThan(data.pair.paired.margin)
  })
})
