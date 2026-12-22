import { useState } from 'react'
import data from './backData.json'
import type { BackConfig, backStudy } from './game/simulation/backStudy'

type Trial={label:string,config:BackConfig,rows:ReturnType<typeof backStudy>}
const studies=data as Trial[]
const titles=['One seat · $1,000 · 3:2','Repeat · second seed','Guest stays · two seats when playing','Reduced payout · 6:5','Larger balance · $2,500']
const amounts=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
const cash=(n:number)=>amounts.format(n)
const int=(n:number)=>Math.round(n).toLocaleString('en-US')
const pct=(n:number,d=2)=>(100*n).toFixed(d)+'%'
const policy=(id:number)=>id===1?'Fixed 1%':studies[0].rows.find(x=>x.id===id)!.name
function save(){
  const rows=studies.flatMap(s=>s.rows.map(r=>({scenario:s.label,initialUSD:s.config.start/100,payout:s.config.payout,seed:s.config.seed,paths:s.config.paths,guestStays:s.config.guestStays,...r})))
  const csv=[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(a=>a.join(',')).join('\r\n')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}))
  link.download='back-counting-results.csv'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1500)
}
export function BackReport({back,close}:{back:()=>void,close?:()=>void}){
  const [study,choose]=useState(0)
  const [rounds,horizon]=useState(5000)
  const [id,select]=useState(7)
  const {config:c,rows}=studies[study]
  const line=rows.filter(x=>x.id===id)
  const r=line.find(x=>x.rounds===rounds)!
  const shown=rows.filter(x=>x.rounds===rounds)
  return <div className="sl bc-report">
    <header><div className="sl-wrap sl-line">
      <div><small>HOUSE 21　 /　 SESSION STUDY</small><h1>Back-counting</h1></div>
      <div className="sl-line"><button onClick={save}>Export all CSV ↓</button><button onClick={back}>Session lab</button>
        {close&&<button onClick={close}>Back to table ×</button>}</div>
    </div></header>
    <div className="sl-wrap">
      <div className="sl-tools">
        <label>Scenario<select value={study} onChange={e=>choose(+e.target.value)}>
          {titles.map((title,i)=><option value={i} key={title}>{title}</option>)}</select></label>
        <label>Table rounds<select value={rounds} onChange={e=>horizon(+e.target.value)}>
          {line.map(x=><option key={x.rounds} value={x.rounds}>{int(x.rounds)}</option>)}</select></label>
        <label>Policy<select value={id} onChange={e=>select(+e.target.value)}>
          {shown.map(x=><option key={x.id} value={x.id}>{policy(x.id)}</option>)}</select></label>
      </div>
      <p className="sl-meta">{int(c.paths)} sessions per policy · {cash(c.start/100)} start · $10–$500 · {c.payout} · 6 decks · 75% cut · S17 · Basic play · No insurance · Seed {c.seed}</p>
      <div className="sl-kpi" aria-live="polite">
        <div><span>Mean net</span><strong>{cash(r.mean)}</strong><span>95% CI {cash(r.lo)} to {cash(r.hi)}</span></div>
        <div><span>Finish ahead</span><strong>{pct(r.ahead)}</strong><span>Median net {cash(r.median)}</span></div>
        <div><span>Risk of ruin</span><strong>{pct(r.ruin,3)}</strong><span>{int(r.ruined)} below $10 · 95% CI {pct(r.ruinLo,3)}–{pct(r.ruinHi,3)}</span></div>
        <div><span>Mean rounds played</span><strong>{int(r.played)}</strong><span>{int(r.watched)} watched · {int(rounds-r.played-r.watched)} after ruin</span></div>
      </div>
      <section className="sl-block">
        <div className="sl-line"><h2>Equal round limits</h2><span>Choose a policy to see its risk and return</span></div>
        <p>{c.guestStays?'A guest plays every round. When you join, both hands share the dealer.':'A guest plays the single seat while you wait. You take the seat when you enter.'} Waiting counts toward the round limit. Ruin stops play.</p>
        <div className="sl-scroll"><table><thead><tr><th>Strategy</th><th>Mean net</th><th>Median net</th><th>Ahead</th><th>Ruin</th><th>Played</th><th>Watched</th><th>Mean max drop</th></tr></thead><tbody>
        {shown.map(x=><tr key={x.id} className={id===x.id?'sl-active':''} onClick={()=>select(x.id)}>
          <td><button aria-pressed={id===x.id} onClick={()=>select(x.id)}>{policy(x.id)}</button></td>
          <td>{cash(x.mean)}</td><td>{cash(x.median)}</td><td>{pct(x.ahead)}</td>
          <td>{pct(x.ruin,3)}</td><td>{int(x.played)}</td><td>{int(x.watched)}</td><td>{pct(x.avgDrop,1)}</td></tr>)}
        </tbody></table></div>
        <p>The first seven policies play every funded round. The last five watch until the pre-deal Hi-Lo true count reaches the stated level. Zero observed ruins still allows a positive risk.</p>
      </section>
      <div className="sl-plots">
        <section className="sl-block">
          <h2>Finish ahead · {policy(id)}</h2>
          {line.map(x=><button key={x.rounds} className={'sl-bar '+(rounds===x.rounds?'sl-chosen':'')} onClick={()=>horizon(x.rounds)}>
            {int(x.rounds)}<span style={{width:'100%'}}><i style={{width:pct(x.ahead),background:'#24735b'}}/></span>{pct(x.ahead)}</button>)}
        </section>
        <section className="sl-block"><h2>Range of outcomes</h2>
          <p>From the 5th to 95th percentile, session net results ranged from <b>{cash(r.p05)} to {cash(r.p95)}</b>. The average largest drop from a previous peak was <b>{pct(r.avgDrop,1)}</b>.</p>
          <p>Mean total wagered {cash(r.staked)}. Net per dollar staked {pct(r.returnPerStaked,3)}. Mean profit per 100 scheduled table rounds {cash(100*r.mean/rounds)}.</p>
          <p>Matched mean difference versus always playing the 1–8 ramp <b>{cash(r.vsRamp)}</b> (95% CI {cash(r.rampLo)} to {cash(r.rampHi)}).</p>
        </section>
      </div>
      <section className="sl-block"><h2>How to read the study</h2>
        <p>Flat bets are $10. The +2 and +3 rules sit out as soon as the count falls below their threshold. “To shuffle” stays in after entry. “To negative” exits when the truncated count falls below zero. Every shuffle resets entry. The 1–8 version uses the original ramp on qualifying rounds.</p>
        <p>True counts truncate toward zero. All players follow basic strategy and decline insurance. The dealer peeks, stands on soft 17 and finishes the round crossing the cut. Double any two, including after splits. Four hands at most, one card per split ace, no ace resplits or surrender.</p>
        <p>Previous policies use the original Phase 6 stake rules. Kelly rows use the historical count groups and must bet at least $10. The live Wager Coach is a separate calculation. The session study assumes immediate entry, complete public observations and no costs.</p>
        <p>Means include sessions that went broke. Ruin means ever falling below $10. Ahead means strictly above the starting balance at the checkpoint. Intervals describe simulation error for each estimate separately. CSV money is in dollars and rates are fractions.</p>
      </section>
    </div>
  </div>
}
