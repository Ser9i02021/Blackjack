import { useState } from 'react'
import source from './coachResults.json'
import './coachReport.css'

type Estimate={mean:number;variance:number;margin:number}
type Metrics={net:Estimate;ruin:Estimate;dd:Estimate}
type Line=Metrics & {
  name:string;diff:Metrics;ruinCI:number[];played:number;decisions:number
  limited:number;exact:number;certified:number;outside:number;fallback:number
  changes:number;tt:number;queue:number;splits:number;resplits:number;doubles:number
}
type RecordOfPlay=[number,number[],number,number,number,string,string,string,number|null]
type Trace={path:number;balances:number[][];choices:RecordOfPlay[][]}
type Study={seed:number|string;start:number;rounds:number;paths:number;results:Line[];traces:Trace[];different:number}
const studies=source as unknown as Study[]
const options=['Five coaches · 100 rounds','Five coaches · 1,000 rounds','Hi-Lo check · 100 rounds','Hi-Lo check · 1,000 rounds · A','Hi-Lo check · 1,000 rounds · B','Hi-Lo pooled · 1,000 rounds']
const num=(n:number)=>n.toLocaleString('en-US')
const usd=(n:number)=>n.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2})
const pct=(p:number)=>(100*p).toFixed(2)+'%'
const ci=(e:Estimate,format=usd)=>format(e.mean-e.margin)+' to '+format(e.mean+e.margin)
const pts=(n:number)=>(100*n).toFixed(3)+' pp'
const rank=(n:number)=>n===1?'A':n===10?'10':String(n)

function exportTable(d:Study){
  const head='policy,seed,paths,rounds,start_usd,rounds_played,mean_net_usd,session_variance_usd2,net_difference_usd,paired_half_width_usd,ruin_rate,ruin_low,ruin_high,mean_max_drawdown,changes,limited,certified,exact,scope_default,fallback'
  const lines=d.results.map(r=>[r.name,d.seed,d.paths,d.rounds,d.start,r.played,r.net.mean,r.net.variance,r.diff.net.mean,r.diff.net.margin,r.ruin.mean,...r.ruinCI,r.dd.mean,r.changes,r.limited,r.certified,r.exact,r.outside,r.fallback].join(','))
  const a=document.createElement('a')
  a.download='coach-'+d.rounds+'-'+d.paths+'.csv'
  a.href=URL.createObjectURL(new Blob([[head,...lines].join('\r\n')],{type:'text/csv'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

function Replay({d,id}:{d:Study;id:number}){
  const [sample,setSample]=useState(0)
  const {balances,choices}=d.traces[sample]
  const a=balances[0],b=balances[id]
  const limit=Math.max(...a,...b)
  const points=(v:number[])=>v.map((value,i)=>[i*800/d.rounds,170-160*value/limit].join(',')).join(' ')
  return <section className="sl-block cr-trace">
    <div className="sl-line"><h2>Follow one session</h2>
      <label>Matched shoes <select value={sample} onChange={e=>setSample(+e.target.value)}>
        {d.traces.map((t,i)=><option value={i} key={t.path}>Path {t.path}</option>)}
      </select></label>
    </div>
    <p>These examples illustrate decisions. The table above includes every session. Different moves can change which cards are dealt next.</p>
    <div className="cr-legend"><b>Basic · {usd(a.at(-1)!)}</b><b>{d.results[id].name} · {usd(b.at(-1)!)}</b></div>
    <svg viewBox="0 0 800 180" width="100%" role="img" aria-label={'Bankroll at each round end. Basic ends at '+usd(a.at(-1)!)+', '+d.results[id].name+' ends at '+usd(b.at(-1)!)}>
      <path d="M0 10 H800 M0 50 H800 M0 90 H800 M0 130 H800 M0 170 H800" fill="none" stroke="#dee4dc"/>
      <path d={'M0 '+(170-160*d.start/limit)+' H800'} stroke="#516d5f" strokeDasharray="4 5"/>
      <polyline points={points(a)} fill="none" stroke="#bd882d" strokeWidth="2.7" strokeLinejoin="round"/>
      <polyline points={points(b)} fill="none" stroke="#12614c" strokeWidth="2" strokeLinejoin="round"/>
    </svg>
    <div className="sl-line"><span>Start · {usd(d.start)}</span><span>Round {num(d.rounds)}</span></div>
    <p>Lines end at ruin or the round limit. The dashed line marks starting funds. Each row compares the two choices on the same visible hand encountered by {d.results[id].name}.</p>
    {choices[id].length>0?<div className="sl-scroll"><table><thead><tr>
      {['Round','Cards','Dealer','Cards left','Running count','Basic move','Coach move','Model gain'].map(k=><th key={k}>{k}</th>)}
    </tr></thead><tbody>{choices[id].map(([round,cards,up,left,rc,old,act,method,gap],i)=><tr key={i}>
      <td>{round}</td><td>{cards.map(rank).join(' + ')}</td><td>{rank(up)}</td><td>{left}</td><td>{rc}</td><td>{old}</td><td><b>{act}</b></td><td>{gap===null?'—':(gap*100).toFixed(3)+'%'+(method==='limited'?' *':'')}</td>
    </tr>)}</tbody></table></div>:<p>No changes from basic strategy on this path.</p>}
    <p>Model gain compares the two moves on this decision as a percentage of the $10 opening bet. It estimates an expected difference, which can differ from the realized outcome. An asterisk marks a reduced search. The fixed index chart supplies no gain estimate.</p>
  </section>
}

export function CoachReport({back,close}:{back:()=>void;close?:()=>void}){
  const [study,setStudy]=useState(0)
  const [id,setId]=useState(4)
  const d=studies[study],r=d.results[id]
  const replay=d.traces.length>0
  const diff=r.diff.net
  const width=Math.max(...d.results.map(v=>Math.abs(v.diff.net.mean)+v.diff.net.margin),1)*1.12
  return <div className="sl cr">
    <header><div className="sl-wrap sl-line">
      <div><small>HOUSE 21　 /　 PHASE 07</small><h1>Coach comparison</h1></div>
      <div className="sl-line">
        <button onClick={back}>Session lab</button><button onClick={()=>exportTable(d)}>Export CSV ↓</button>
        {close&&<button onClick={close}>Back to table ×</button>}
      </div>
    </div></header>
    <div className="sl-wrap">
      <div className="cr-picker">
        <label>Study<select value={study} onChange={e=>{const n=+e.target.value;setStudy(n);setId(studies[n].results.length-1)}}>
          {[0,1,5,2,3,4].map(i=><option key={i} value={i}>{options[i]}</option>)}
        </select></label>
        <label>Compare with basic strategy<select value={id} onChange={e=>setId(+e.target.value)}>
          {d.results.map((v,i)=>i>0&&<option key={i} value={i}>{v.name}</option>)}
        </select></label>
        <button className="sl-go" onClick={()=>{setStudy(replay?5:0);setId(replay?1:4)}}>{replay?'See 100,000 Hi-Lo sessions':'See all five coaches'} →</button>
      </div>
      <p className="sl-meta">{num(d.paths)} matched sessions per strategy　·　${num(d.start)} starting funds　·　$10 flat bet　·　6 decks　·　75% cut　·　3:2　·　S17　·　No insurance</p>
      <div className="sl-kpi">
        <div><span>Difference vs basic</span><strong>{usd(diff.mean)}</strong><span>Paired 95% CI {ci(diff)}</span></div>
        <div><span>Mean session net</span><strong>{usd(r.net.mean)}</strong><span>{r.name} · {num(d.rounds)} rounds max</span></div>
        <div><span>Risk of ruin</span><strong>{pct(r.ruin.mean)}</strong><span>Wilson 95% CI {r.ruinCI.map(pct).join('–')}</span></div>
        <div><span>Mean maximum drawdown</span><strong>{pct(r.dd.mean)}</strong><span>From a previous bankroll peak</span></div>
      </div>
      <section className="sl-block">
        <div className="sl-line"><h2>Matched results</h2><span>Seed {d.seed} · Dollars per session</span></div>
        <div className="sl-scroll"><table><thead><tr>
          {['Strategy','Mean net','Std. deviation','Ruin','Mean max drop','Δ vs basic','95% CI for Δ'].map(k=><th key={k}>{k}</th>)}
        </tr></thead><tbody>{d.results.map((v,i)=><tr key={v.name} className={i===id?'sl-active':''} onClick={()=>i&&setId(i)}>
          <td>{i?<button aria-pressed={i===id} onClick={()=>setId(i)}>{v.name}</button>:v.name}</td>
          <td>{usd(v.net.mean)}</td><td>{usd(Math.sqrt(v.net.variance))}</td><td>{pct(v.ruin.mean)}</td><td>{pct(v.dd.mean)}</td>
          <td>{i?usd(v.diff.net.mean):'—'}</td><td>{i?ci(v.diff.net):'Reference'}</td>
        </tr>)}</tbody></table></div>
        <p>{replay?'Small replay sample. An apparent lead can come from a few unusual sessions. ':'The large simulation covers only the two policies shown. '}Each difference uses the same starting shoes for both policies. Ruin means less than $10 remains after a round.</p>
      </section>
      <div className="sl-plots">
        <section className="sl-block">
          <h2>How large is the difference?</h2><p>Mean net change and paired 95% interval. Crossing zero leaves the direction uncertain.</p>
          <div className="cr-axis"><span>Lower</span><b>$0</b><span>Higher</span></div>
          {d.results.slice(1).map((v,i)=>{
            const x=v.diff.net
            return <button className={'cr-range '+(i+1===id?'cr-on':'')} key={i} onClick={()=>setId(i+1)}>
              <span>{v.name}</span><span className="cr-track"><i style={{left:50+(x.mean-x.margin)*50/width+'%',width:x.margin*100/width+'%'}}/></span>
            </button>
          })}
          <p>Change in ruin rate <b>{pts(r.diff.ruin.mean)}</b> and in mean maximum drawdown <b>{pts(r.diff.dd.mean)}</b>. Both are percentage-point differences.</p>
        </section>
        <section className="sl-block">
          <h2>{r.name} · What changed?</h2>
          {replay?<><p>The coach chose a different action from basic strategy on <b>{num(r.changes)} of {num(r.decisions)}</b> playing decisions. It played {num(r.played)} rounds with {num(r.splits)} splits, including {num(r.resplits)} resplits.</p>
          {id!==2&&<p>{num(r.exact)} full evaluations · {num(r.certified)} proven stands · {num(r.limited)} reduced searches · {num(r.outside)} basic choices outside scope · {num(r.fallback)} failed evaluations.</p>}
          <p>Phases 4.1 and 4.2 produced different bankroll paths in <b>{d.different} of {d.paths}</b> sessions. Joint Hi-Lo covers pairs of tens against 5 or 6 and their descendants. Rare splits limit what this comparison can establish.</p></>:<>
          <p>The index policy applies the 17 playing rules from the game's Illustrious 18 chart. Insurance stays off for both players. Betting stays flat throughout.</p>
          <p>95% interval for the change in ruin rate <b>{ci(r.diff.ruin,pts)}</b>. For mean maximum drawdown the interval is <b>{ci(r.diff.dd,pts)}</b>.</p>
          <p>The pooled study combines A and B. Switching to A or B shows one half of that sample.</p></>}
        </section>
      </div>
      {replay&&<Replay d={d} id={id} key={study}/>}
      <section className="sl-block"><details><summary>Rules, methods and limits</summary>
        <p>One player, dealer peek, double on any first two cards including after splitting, four hands maximum, one card per split ace, no resplitting aces or surrender. A cut after 234 cards takes effect after settlement. There is no borrowing. Sessions keep any residual balance after ruin.</p>
        <p>Composition uses all exposed ranks. Its reduced search simplifies later split hands. Both recursive coaches condition on Hi-Lo and visible ranks this round. Phase 4.1 can simplify the split continuation. Phase 4.2 carries future observations and shared funds through the joint search. A proven stand uses a mathematical upper bound on the possible improvement.</p>
        <p>The five-way replay uses the game engine. The two-way study uses a faster simulator checked against the engine. The unit of inference is the matched session. Net intervals use paired t estimates in the replay and normal approximations at scale. Wilson intervals cover individual ruin rates. Small samples, rare events and repeated comparisons warrant caution. These fixed experiments are independent of your table settings.</p>
      </details></section>
    </div>
  </div>
}
