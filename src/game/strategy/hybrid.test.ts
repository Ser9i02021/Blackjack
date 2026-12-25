import {describe,it,expect} from 'vitest'
import {standardShoe} from '../shoe'
import {standardRules} from '../casinoRules'
import {calibrate} from '../simulation/calibrate'
import {publicPool} from './wagerCoach'
import {fraction,negative,observe,positive,settings,signal,settle,stake,suggestion,score,type Block,type Signal} from './hybrid'

const limits={min:1000,max:50000,bank:100000,shoe:standardShoe}
const plan:Block={profile:'balanced',done:0,serial:1,next:1000,start:100000,up:'auto',down:'auto',rounds:25}
const s:Signal={edge:.02,low:.018,high:.022,tc:4,kelly:.02}
describe('Live hybrid session',()=>{
  it('uses public ranks for Hi-Lo and the separate check for the edge sign',()=>{
    expect(fraction([[10,520],[-10,480]])).toBeCloseTo(.04)
    const seen={observedCards:156,exposedFrequencies:{2:13,3:13,4:13,5:13,6:13,7:12,8:12,9:12,A:11,T:11,J:11,Q:11,K:11}}
    const selected=publicPool(standardShoe,156,seen)!
    const outcome=signal({fit:[[10,520],[-10,480]],check:[[-10,510],[10,490]]},selected)
    expect(outcome.tc).toBe(3)
    expect(outcome.edge).toBeCloseTo(-.02)
    expect(outcome.kelly).toBeCloseTo(.04)
  })
  it('honors every explicit pair and handles missing estimates',()=>{
    for(const up of positive)for(const down of negative)for(const edge of [-.05,0,.01]){
      const policy={...plan,up,down,next:4000}
      const answer=suggestion(policy,limits,{signal:{...s,edge},calibration:null})
      expect(answer.rule).toBe(edge>0?up:down)
      if(answer.rule==='watch')expect(answer.amount).toBe(0)
      else expect(answer.amount).toBeGreaterThanOrEqual(1000)
      expect(suggestion(policy,limits,null).amount).toBe(down==='watch'?0:1000)
    }
  })
  it('defaults to watching only for nonpositive or unknown estimates',()=>{
    for(const edge of [-.02,0,.00001]){
      const a=suggestion(plan,limits,{signal:{...s,edge},calibration:null})
      expect(a.rule).toBe(edge>0?'min':'watch')
      expect(a.amount).toBe(edge>0?1000:0)
    }
    expect(suggestion(plan,limits,null).rule).toBe('watch')
    expect(suggestion({...plan,down:'min'},limits,{signal:{...s,edge:0},calibration:null}).amount).toBe(1000)
  })
  it('counts guest rounds once and holds a paused progression at the session boundary',()=>{
    const a=observe({...plan,rounds:2,next:4000})
    expect(a).toMatchObject({done:1,observed:1,next:4000})
    const b=settle(a,0,4000,true,100000,1000,50000)
    expect(b).toMatchObject({done:2,observed:1,next:4000})
    expect(observe(b)).toBe(b)
  })
  it('blocks only raises that cannot leave one minimum for each later round',()=>{
    const q={...plan,down:'reserve' as const,rounds:5,next:4000}
    const live={...limits,bank:7000}
    const r={signal:{...s,edge:-.01},calibration:null}
    expect(suggestion(q,live,r).amount).toBe(1000)
    expect(suggestion({...q,done:1},live,r).amount).toBe(4000)
    expect(suggestion({...q,down:'mart'},live,r).amount).toBe(4000)
    expect(suggestion({...q,done:4},live,r).amount).toBe(4000)
  })
  it('models a watched round with no balance change and no drawdown',()=>{
    const pool=publicPool(standardShoe,312,{observedCards:0,exposedFrequencies:{}})!
    const r=calibrate({pool,limits,plan:{...plan,rounds:1}},{...s,edge:0,tc:0},100)
    expect(r.choice).toMatchObject({down:'watch',mean:0,loss:0,drop:0,ruin:0,growth:0})
  })
  it('uses the minimum when independent Kelly validation is uncertain',()=>{
    const policy={...plan,up:'kelly' as const}
    const result=suggestion(policy,limits,{signal:s,calibration:null,check:[[10,51],[-10,49]]})
    expect(result).toMatchObject({amount:1000,guarded:true})
    const valid=suggestion(policy,limits,{signal:s,calibration:null,check:[[10,520000],[-10,480000]]})
    expect(valid).toMatchObject({amount:2000,guarded:false})
  })
  it('obeys chip increments, reserves, affordability and table limits',()=>{
    for(const payout of ['3:2','6:5'] as const){
      const c=settings({...limits,shoe:{...standardShoe,casino:{...standardRules,blackjackPayout:payout}}})
      for(const rule of [...positive,...negative])for(const bank of [1000,1101,26000,103333,12500000]){
        const amount=stake(rule,bank,c,7,.11,32000)
        if(rule==='watch')expect(amount).toBe(0)
        else expect(amount).toBeGreaterThanOrEqual(c.min)
        expect(amount).toBeLessThanOrEqual(Math.min(bank,c.max))
        expect(amount%c.step).toBe(0)
      }
      expect(stake('min',999,c,4,.1,1000)).toBe(0)
      expect(stake('small',100000,c,3,.1,1000)).toBe(3000)
      expect(stake('large',100000,c,4,.1,1000)).toBe(8000)
    }
  })
  it('tracks a matching negative-edge round once, holds on pushes and resets on a blocked bet or change',()=>{
    const one=settle(plan,-2000,1000,true,98000,1000,50000)
    expect(one).toMatchObject({done:1,next:2000})
    expect(settle(one,0,2000,true,98000,1000,50000).next).toBe(2000)
    expect(settle(one,-2000,2000,true,3999,1000,50000).next).toBe(1000)
    expect(settle(one,-2000,2000,true,98000,1000,3000).next).toBe(1000)
    expect(settle(one,2000,2000,true,98000,1000,50000).next).toBe(1000)
    expect(settle(one,-2000,2000,false,98000,1000,50000).next).toBe(1000)
    expect(settle({...one,rounds:1},0,2000,true,98000,1000,50000).done).toBe(1)
  })
  it('ranks the same matched paths according to the requested objective',()=>{
    const favorable=publicPool(standardShoe,156,{observedCards:156,exposedFrequencies:{2:14,3:13,4:13,5:13,6:13,7:12,8:12,9:12,A:11,T:10,J:11,Q:11,K:11}})!
    for(const profile of ['protect','balanced','profit'] as const){
      const cal=calibrate({pool:favorable,limits,plan:{...plan,profile,done:5}},s,200)
      expect(cal.rounds).toBe(20)
      expect(cal.results).toHaveLength(7)
      expect(cal.choice.down).toBe('watch')
      expect(score(cal.choice,profile)).toBe(Math.max(...cal.results.map(row=>score(row,profile))))
      if(profile==='profit')expect(cal.choice.up).toBe('large')
    }
  })
  it('re-evaluates with different rules, deck sizes and a manual override',()=>{
    const shoe={deckCount:2,penetration:.65,casino:{...standardRules,hitSoft17:true,blackjackPayout:'6:5' as const}}
    const custom=publicPool(shoe,104,{observedCards:0,exposedFrequencies:{}})!
    const cal=calibrate({pool:custom,limits:{...limits,shoe},plan:{...plan,up:'quarter',down:'mart'}},{...s,tc:0},40)
    expect(cal.choice).toMatchObject({up:'quarter',down:'mart'})
    expect(cal.results).toHaveLength(1)
  })
})
