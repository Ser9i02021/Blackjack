import {useEffect, useMemo, useState} from 'react'
import RiskWorker from './game/simulation/progression.worker?worker&inline'
import type {Forecast, ForecastInput} from './game/simulation/progression'
import {publicPool, type Limits} from './game/strategy/wagerCoach'
import type {CountingResult} from './game/strategy/exposedCardLedger'
import './risk.css'

type Props=Limits & {
  next:number, horizon:number, setHorizon:(n:number)=>void, message:string
  left:number, seen:CountingResult, visible:boolean, money:(v:number)=>string
  selected:number|null, apply:(n:number|null)=>void
}
type Reply=Forecast|'short'|'error'

function useRisk(q:ForecastInput|null){
  const [last,save]=useState<{input:ForecastInput,reply:Reply}|null>(null)
  useEffect(()=>{
    if(!q)return
    let live=true,worker:Worker|undefined
    const finish=(reply:Reply)=>{
      if(!live)return
      live=false
      clearTimeout(timeout)
      worker?.terminate()
      save({input:q,reply})
    }
    const timeout=setTimeout(()=>finish('error'),30000)
    try {
      worker=new RiskWorker()
      worker.onmessage=({data}:MessageEvent<Reply>)=>finish(data)
      worker.onerror=()=>finish('error')
      worker.postMessage(q)
    }catch{finish('error')}
    return ()=>{live=false;clearTimeout(timeout);worker?.terminate()}
  },[q])
  return last?.input===q?last.reply:null
}

function Results({data,money}:{data:Forecast,money:Props['money']}){
  const {flat:f,martingale:m,paths}=data
  const pc=(x:number)=>(100*x/paths).toFixed(2)+'%'
  const usd=(x:number)=>money(Math.round(x*100))
  const ruin=(x:typeof f)=>x.ruins===0?'0 seen':pc(x.ruins)
  const ci=(x:typeof f)=>x.ruinCI.map(r=>(100*r).toFixed(3)+'%').join(' – ')
  return <>
    <table><thead><tr><th>Forecast</th><th>Flat</th><th>Martingale</th></tr></thead>
      <tbody>
        <tr><th>Ruin</th><td>{ruin(f)}</td><td>{ruin(m)}</td></tr>
        <tr><th>Finish ahead</th><td>{pc(f.ahead)}</td><td>{pc(m.ahead)}</td></tr>
        <tr><th>Mean net</th><td>{usd(f.mean)}</td><td>{usd(m.mean)}</td></tr>
        <tr><th>5th percentile</th><td>{usd(f.p05)}</td><td>{usd(m.p05)}</td></tr>
      </tbody></table>
    <div className="risk-warning">The next doubled stake is blocked at least once in <b>{pc(m.blocked)}</b> of sessions.
      <div>By the table limit <b>{pc(m.table)}</b></div>
      <div>By the balance <b>{pc(m.funds)}</b></div>
      <small>These events can overlap. A blocked increase resets the stake.</small>
    </div>
    <p>Ruin means falling below the table minimum. Zero observed cases still allow a positive risk.</p>
    <details><summary>Uncertainty &amp; assumptions</summary>
      <p>95% ruin intervals<br/>Flat {ci(f)}<br/>Martingale {ci(m)}</p>
      <p>95% mean net intervals<br/>Flat {usd(f.mean-f.margin)} to {usd(f.mean+f.margin)}<br/>
      Martingale {usd(m.mean-m.margin)} to {usd(m.mean+m.margin)}</p>
      <p>Each policy plays every round with basic strategy, declines insurance and uses the current public shoe, rules and cut. Splits and doubles require available funds. The 5th percentile marks the lower tail of session results.</p>
      <p>Intervals measure sampling uncertainty. Consecutive forecasts overlap. They do not estimate lifetime risk.</p>
    </details>
  </>
}

export function RiskPanel({bank:live,shoe,left,seen,visible,min,max,next:pending,horizon,message,setHorizon,money,selected,apply}:Props){
  const [example,setExample]=useState(0)
  const bank=example||live
  const next=example?min:pending
  const input=useMemo(()=>{
    const pool=visible && horizon && bank>=min ? publicPool(shoe,left,seen):null
    return pool?{pool,bank,min,max,next,horizon}:null
  },[bank,shoe,left,seen,visible,min,max,next,horizon])
  const data=useRisk(input)
  return <section className="risk-panel" aria-label="Martingale comparison">
    <label><input type="checkbox" checked={!!horizon} onChange={e=>{setExample(0);setHorizon(e.target.checked?100:0)}}/>
      Compare Martingale</label>
    {!horizon?<p>See the risk of doubling after losses.</p>:<>
      <p>Experimental alternative · virtual chips only. Doubling cannot turn a negative edge positive.</p>
      <label>Next rounds <select value={horizon} onChange={e=>setHorizon(+e.target.value)}>
        {[25,100,250].map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Bankroll <select aria-label="Forecast bankroll" value={example} onChange={e=>setExample(+e.target.value)}>
        <option value={0}>Live</option>
        {[1000,2500,10000,50000].map(n=><option key={n} value={n*100}>{money(n*100)}</option>)}
      </select></label>
      {example>0 && <p className="risk-note">Preview from the base stake. Your game balance is unchanged. Return to Live for the current sequence.</p>}
      <p>Balance {money(bank)} · Base {money(min)} · Limit {money(max)}</p>
      {!example && message && <p className="risk-note">{message}</p>}
      <div aria-live="polite">
      {!input?<p>{bank<min?'Balance below minimum.':!visible?'Reveal shoe counts for a forecast.':'Incomplete public card history. Wait for a shuffle.'}</p>:
       !data?<p>Simulating 10,000 sessions…</p>:
       typeof data==='string'?<p>{data==='short'?'A simulated shoe ran out. Use an earlier cut.':'Forecast unavailable. Check worker support.'}</p>:<>
        <div className="risk-next">Next simulated stake <b>{money(next)}</b></div>
        <p>{data.paths.toLocaleString('en-US')} sessions per policy{input.pool.shuffle?' · Fresh shoe after cut':''}</p>
        <Results data={data} money={money}/>
        <p>The sequence doubles the opening stake after a net loss, holds on a push and resets on a win. Splits and doubles can prevent recovery even after a win.</p>
        <p>Only matching wagers advance the sequence. A different stake resets it. Watching pauses it. Nothing is placed automatically.</p>
        {!example && (selected===null?<button type="button" onClick={()=>apply(next)}>Try {money(next)} once in game</button>:
         <button type="button" onClick={()=>apply(null)}>Clear {money(selected)} selection</button>)}
       </>}
      </div>
    </>}
  </section>
}
