import { it, expect, describe } from 'vitest'
import studies from '../../coachResults.json'
import { sessionRunner, defaults } from './session'

describe('Phase 7 matched sessions',()=>{
  it('replays every featured baseline with the original shoe seed',()=>{
    for(const d of studies.slice(0,2)){
      const run=sessionRunner({...defaults,start:d.start*100,seed:Number(d.seed),rounds:d.rounds},[d.rounds])
      for(const example of d.traces){
        const balance=[d.start]
        run(example.path,(_,__,out)=>{
          expect(balance).toEqual(example.balances[0])
          expect(balance.at(-1)).toBe(out.balance/100)
        },(_,__,bet,bank,deal)=>balance.push((bank+bet*deal.net10/10)/100),0)
      }
    }
  })
  it('accounts for every choice and keeps ruin inside each Wilson interval',()=>{
    for(const d of studies){
      for(const r of d.results){
        expect(r.played).toBeLessThanOrEqual(d.rounds*d.paths)
        expect(r.diff.net.mean).toBeCloseTo(r.net.mean-d.results[0].net.mean,9)
        expect(r.ruinCI[0]).toBeLessThanOrEqual(r.ruin.mean+1e-14)
        expect(r.ruinCI[1]).toBeGreaterThanOrEqual(r.ruin.mean-1e-14)
        if('decisions' in r){
          expect(r.exact+r.limited+r.certified+r.fallback+r.outside).toBe(r.decisions)
          expect(r.changes).toBeLessThanOrEqual(r.decisions)
        }
      }
    }
  })
  it('keeps the pooled result paired and combines variance across disjoint batches',()=>{
    const [a,b,pool]=studies.slice(3)
    expect(pool.paths).toBe(a.paths+b.paths)
    expect(a.seed).not.toBe(b.seed)
    for(const k of ['net','ruin','dd'] as const){
      const x=a.results[1].diff[k],y=b.results[1].diff[k],z=pool.results[1].diff[k]
      expect(z.mean).toBeCloseTo((x.mean+y.mean)/2,9)
      const ss=(x.variance+y.variance)*(a.paths-1)+a.paths*((x.mean-z.mean)**2+(y.mean-z.mean)**2)
      expect(z.variance).toBeCloseTo(ss/(pool.paths-1),8)
    }
  })
  it('retains the four-hand example and separates the small and large experiments',()=>{
    const d=studies[1],example=d.traces.find(t=>t.path===103)!
    expect(example.choices[4].filter(c=>c[0]===811&&c[6]==='split')).toHaveLength(3)
    expect(d.results).toHaveLength(5)
    for(const trial of studies.slice(2))expect(trial.results.map(r=>r.name)).toEqual(['Basic strategy','Hi-Lo indices'])
  })
})
