import {describe,expect,it} from 'vitest'
import {defaults, policies, SessionShoe, sessionRunner, sessionStudy, stream, wager, type Outcome} from './session'

describe('full session simulation',()=>{
  it('validates the table, paths and strictly increasing horizons',()=>{
    for(const changes of [{min:900},{start:999},{max:999},{seed:-1},{paths:1},{rounds:10001}]){
      expect(()=>sessionRunner({...defaults,...changes},[1000])).toThrow()
    }
    for(const times of [[],[0,1000],[100],[500,500,1000],[501,500,1000]]){
      expect(()=>sessionRunner(defaults,times)).toThrow()
    }
  })
  it('preserves exactly six decks under the seeded shuffle',()=>{
    const s=new SessionShoe()
    s.reset(stream(123,0))
    for(let x=1;x<=10;x++)expect(s.cards.filter(c=>c===x)).toHaveLength(x===10?96:24)
    expect([s.rc[312],s.tens[312]]).toEqual([0,0])
    const cards=s.cards.slice()
    s.reset(stream(123,0))
    expect(s.cards).toEqual(cards)
    s.reset(stream(123,1))
    expect(s.cards).not.toEqual(cards)
  })
  it('respects count thresholds, stakes, reserves and chip precision',()=>{
    const ramp=(id:number)=>[-3,0,1,2,3,4,7].map(tc=>wager(defaults,id,100000,tc))
    expect(ramp(2)).toEqual([1000,1000,1000,2000,3000,4000,4000])
    expect(ramp(3)).toEqual([1000,1000,1000,2000,4000,8000,8000])
    expect(wager(defaults,3,17000,6)).toBe(2000)
    expect(wager(defaults,4,100000,6)).toBe(1902)
    expect(wager({...defaults,payout:'6:5'},1,122900,2)).toBe(1220)
    for(const id of policies.keys()){
      expect(wager(defaults,id,999,5)).toBe(0)
      expect(wager(defaults,id,1000,5)).toBe(1000)
      expect(wager({...defaults,max:1000},id,200000,5)).toBe(1000)
    }
  })
  it('distinguishes blackjack payouts at the same shoe position',()=>{
    const s=new SessionShoe()
    s.cards.set([1,6,10,7]);s.prepare()
    expect(s.play(0,defaults,100000,1000).net10).toBe(15)
    expect(s.play(0,{...defaults,payout:'6:5'},100000,1000).net10).toBe(12)
    s.cards.set([1,1,10,10]);s.prepare()
    expect(s.play(0,defaults,100000,1000).net10).toBe(0)
  })
  it('insures using public cards before a peek and only when funded',()=>{
    const s=new SessionShoe()
    const c={...defaults,insurance:'tens' as const}
    s.cards.set([1,1,10,10],40);s.prepare()
    expect(s.play(40,c,100000,1000)).toMatchObject({insured:1,net10:10,stake10:15})
    expect(s.play(40,defaults,100000,1000)).toMatchObject({insured:0,net10:0})
    expect(s.play(40,c,1490,1000)).toMatchObject({insured:0,net10:0})
    s.cards[43]=8;s.prepare()
    expect(s.play(40,c,1500,1000)).toMatchObject({insured:1,net10:10})
    expect(s.play(40,{...c,payout:'6:5'},1500,1000).net10).toBe(7)
  })
  it('allows funded aces to split against 3 and falls back with one bet left',()=>{
    const s=new SessionShoe()
    s.cards.set([1,3,1,10,10,9,10]);s.prepare()
    expect(s.play(0,defaults,10000,1000)).toMatchObject({splits:1,net10:20,stake10:20,end:7})
    expect(s.play(0,defaults,1000,1000)).toMatchObject({splits:0,stake10:10})
    s.cards.set([5,6,6,10,10,10]);s.prepare()
    expect(s.play(0,defaults,2000,1000).doubles).toBe(1)
    expect(s.play(0,defaults,1000,1000).doubles).toBe(0)
  })
  it('finishes the cut round, then restarts from zero count',()=>{
    let next=0,shoes=0
    sessionRunner({...defaults,start:1e7},[1000])(0,(_,__,o)=>{
      expect(o.played).toBe(1000)
      expect(o.shoes).toBe(shoes)
      expect(shoes).toBeGreaterThan(20)
    },(shoe,pos,_,__,d)=>{
      expect(pos).toBe(next)
      if(!pos){shoes++;expect(shoe.rc[0]).toBe(0)}
      next=d.end>=234?0:d.end
    },0)
  })
  it('matches a standalone run for every policy when bets and decisions diverge',()=>{
    const c={...defaults,start:15000,insurance:'index' as const}
    const run=sessionRunner(c,[250,1000])
    for(let path=0;path<12;path++){
      const rows:Outcome[]=[]
      run(path,(_,__,o)=>rows.push({...o}))
      for(const id of policies.keys())run(path,(_,at,o)=>expect(o).toEqual(rows[id*2+at]),undefined,id)
    }
  })
  it('freezes residual funds after ruin and remembers earlier target crossings',()=>{
    const run=sessionRunner({...defaults,start:1000},[100,1000])
    let both=0,stopped=0
    for(let p=0;p<100;p++){
      let prior:Outcome
      run(p,(_,at,o)=>{
        if(at===0){prior={...o};return}
        if(prior.balance<1000){expect(o).toEqual(prior);stopped++}
        if(o.balance<1000&&o.reached)both++
      },undefined,0)
    }
    expect(stopped).toBeGreaterThan(0)
    expect(both).toBeGreaterThan(0)
  })
  it('reproduces summary statistics and paired differences before sorting',()=>{
    const c={...defaults,paths:100,rounds:100}
    const a=sessionStudy(c,[50,100])
    expect(a).toEqual(sessionStudy(c,[50,100]))
    expect(a[0][1].mean).not.toBe(sessionStudy({...c,seed:214},[100])[0][0].mean)
    for(const [first,last] of a){
      expect(last.histogram.reduce((x,y)=>x+y)).toBe(c.paths)
      expect(last.histogram[0]).toBe(last.ruined)
      expect(last.ruin).toBeGreaterThanOrEqual(first.ruin)
      expect(last.loss).toBeGreaterThanOrEqual(last.ruin)
      expect(last.avgDD).toBeGreaterThanOrEqual(first.avgDD)
      expect(last.paired).toBeCloseTo(last.mean-a[0][1].mean)
      expect(last.ruinCI[0]).toBeLessThanOrEqual(last.ruin)
      expect(last.ruinCI[1]).toBeGreaterThanOrEqual(last.ruin)
    }
    expect(a[0][1].pairedMargin).toBe(0)
  })
})
