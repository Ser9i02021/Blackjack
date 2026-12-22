import { BackReport } from './BackReport'
import { RareLab } from './RareLab'
import { CoachReport } from './CoachReport'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import presets from './sessionBench.json'
import { defaults, policies, validate, type SessionConfig, type SessionResults } from './game/simulation/session'
import Simulation from './game/simulation/session.worker?worker&inline'
import './sessionLab.css'

type Trial = { config: SessionConfig; checkpoints: number[]; results: SessionResults }
const studies = presets as unknown as Trial[]
const labels = { decline: 'Decline insurance', index: 'Hi-Lo +3 insurance', tens: 'Exact tens insurance' }
const integer = (x: number) => x.toLocaleString('en-US', {maximumFractionDigits:0})
const money = (x: number) => (x/100).toLocaleString('en-US', {style:'currency', currency:'USD',minimumFractionDigits:x%100===0?0:2})
const pct = (x: number) => x>0&&x<.00005?'<0.01%':x<0&&x>-.00005?'−<0.01%':(x*100).toFixed(2)+'%'
const range = (x: number, m: number) => money(x-m)+' to '+money(x+m)
const description = (c: SessionConfig) => [money(c.start),c.payout,labels[c.insurance]].join(' · ')

function download({config, results}:Trial) {
  const rows = results.flat().map(r => {
    const {ruinCI, lossCI, targetCI, histogram, ...stats} = r
    return {...config, policy:policies[r.id], ...stats, ruinLo:ruinCI[0], ruinHi:ruinCI[1],
      lossLo:lossCI[0], lossHi:lossCI[1], targetLo:targetCI[0], targetHi:targetCI[1], histogram:histogram.join('|')}
  })
  const csv = [Object.keys(rows[0]), ...rows.map(r=>Object.values(r))].map(row=>row.join(',')).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}))
  a.download = 'blackjack-sessions-cents-'+config.seed+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

export function SessionLauncher({pause}:{pause?:()=>void}){
  const dialog = useRef<HTMLDialogElement>(null)
  const [open,setOpen] = useState(false)
  return <>
    <button className="sl-launch" onClick={()=>{pause?.();setOpen(true);dialog.current?.showModal()}}>Session lab ↗</button>
    <dialog className="sl-dialog" ref={dialog} aria-label="Session lab" onClose={()=>setOpen(false)}>
      {open && <SessionLab onClose={()=>dialog.current?.close()}/>}
    </dialog>
  </>
}

function Configure({initial,done,close}:{initial:SessionConfig;done:(v:Trial)=>void;close:()=>void}){
  const worker = useRef<Worker|null>(null)
  const [progress,setProgress] = useState<number|null>(null)
  const [error,setError] = useState('')
  useEffect(()=>()=>{worker.current?.terminate();worker.current=null},[])
  function start(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const num = (name:string)=>Number(data.get(name))
    const config:SessionConfig = {
      start:num('start')*100,min:num('min')*100,max:num('max')*100,
      percent:num('percent'),seed:num('seed'),paths:num('paths'),rounds:num('rounds'),
      payout:data.get('payout') as SessionConfig['payout'],insurance:data.get('insurance') as SessionConfig['insurance']
    }
    const checkpoints = [100,250,500,1000,2000,5000].filter(x=>x<config.rounds).concat(config.rounds)
    const fail=(message:string)=>{worker.current?.terminate();worker.current=null;setError(message);setProgress(null)}
    try {
      validate(config)
      setError('')
      const w = new Simulation()
      worker.current = w
      w.onerror=()=>fail('Worker interrupted. Try fewer sessions or open the file in Chrome.')
      w.onmessage=({data})=>{
        if(worker.current!==w)return
        if(data.error)fail(data.error)
        else if(data.results)done({config,checkpoints,results:data.results})
        else setProgress(Math.floor(100*data.progress/config.paths))
      }
      setProgress(0)
      w.postMessage({config,checkpoints})
    } catch(e){fail(e instanceof Error ? e.message : 'Could not start simulation')}
  }
  const field=(key:string,label:string,value:number,min:number,max:number)=>
    <label>{label}<input type="number" name={key} min={min} max={max} required defaultValue={value}/></label>
  return <form className="sl-form" onSubmit={start}>
    <fieldset disabled={progress!==null}>
      {field('start','Starting funds ($)',initial.start/100,10,10000000)}
      {field('min','Minimum ($)',initial.min/100,10,500)}
      {field('max','Maximum ($)',initial.max/100,10,500)}
      <label>Blackjack<select name="payout" defaultValue={initial.payout}><option>3:2</option><option>6:5</option></select></label>
      <label>Insurance<select name="insurance" defaultValue={initial.insurance}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      {field('percent','Fixed fraction (%)',initial.percent,1,10)}
      {field('rounds','Round limit',initial.rounds,1,10000)}
      {field('paths','Sessions per policy',initial.paths,2,100000)}
      {field('seed','Random seed',initial.seed,0,4294967295)}
      <button className="sl-go" type="submit">{progress===null?'Run simulation':'Running… '+progress+'%'}</button>
    </fieldset>
    <div className="sl-line"><span role="status">{error || (progress===null?'All seven policies run locally. Larger runs take longer.':'Previous results remain visible until this run completes.')}</span>
    <button type="button" onClick={close}>{progress===null?'Close setup':'Cancel run'}</button></div>
  </form>
}

export function SessionLab({onClose}:{onClose?:()=>void}){
  const [back,setBack]=useState(document.documentElement.hasAttribute('data-back-lab'))
  const [rare,setRare]=useState(document.documentElement.hasAttribute('data-rare-lab'))
  const [report,setReport]=useState(document.documentElement.hasAttribute('data-coach-report'))
  const [trial,setTrial]=useState(studies[0])
  const [custom,setCustom]=useState(false)
  const [at,setAt]=useState(3)
  const [id,setId]=useState(2)
  const {config:c,checkpoints:times,results}=trial
  const r=results[id][at]
  const name=(i:number)=>i===1?c.percent+'% of balance':policies[i]
  const peak=Math.max(...r.histogram)
  function load(t:Trial){
    setTrial(t)
    setAt(t.checkpoints.length-1)
    setCustom(false)
  }
  if(back)return <BackReport back={()=>setBack(false)} close={onClose}/>
  if(rare)return <RareLab back={()=>setRare(false)} close={onClose}/>
  if(report)return <CoachReport back={()=>setReport(false)} close={onClose}/>
  return <div className="sl">
    <header><div className="sl-wrap sl-line">
      <div><small>HOUSE 21　 /　 PHASE 06</small><h1>Session lab</h1></div>
      <div className="sl-line"><button disabled={custom} onClick={()=>setBack(true)}>Back-counting</button><button disabled={custom} onClick={()=>setReport(true)}>Coach comparison</button><button onClick={()=>download(trial)}>Export CSV ↓</button><button disabled={custom} onClick={()=>setRare(true)}>Rare events</button>
      {onClose&&<button onClick={onClose}>Back to table ×</button>}</div>
    </div></header>
    <div className="sl-wrap">
      <div className="sl-tools">
        <label>Scenario<select value={studies.indexOf(trial)} disabled={custom} onChange={e=>{
          const t=studies[Number(e.target.value)]
          setTrial(t);setAt(Math.max(0,t.checkpoints.indexOf(r.at)))
        }}>
          {!studies.includes(trial)&&<option value="-1">Custom · {description(c)}</option>}
          {studies.map((s,i)=><option key={i} value={i}>{description(s.config)}</option>)}
        </select></label>
        <label>Round limit<select value={at} onChange={e=>setAt(Number(e.target.value))}>{times.map((x,i)=><option key={x} value={i}>{integer(x)}</option>)}</select></label>
        <label>Betting policy<select value={id} onChange={e=>setId(Number(e.target.value))}>{policies.map((_,i)=><option key={i} value={i}>{name(i)}</option>)}</select></label>
        <button className="sl-go" disabled={custom} onClick={()=>setCustom(true)}>+ Custom run</button>
      </div>
      {custom&&<Configure initial={studies.includes(trial)?{...c,rounds:r.at,paths:defaults.paths}:c} done={load} close={()=>setCustom(false)}/>}
      <p className="sl-meta">{integer(c.paths)} sessions per policy　·　{money(c.min)}–{money(c.max)} limits　·　6 decks　·　75% penetration　·　Stand on soft 17　·　Basic strategy　·　Seed {c.seed}</p>
      <div className="sl-kpi" aria-live="polite">
        <div><span>Risk of ruin</span><strong>{pct(r.ruin)}</strong><span>{integer(r.ruined)} below {money(c.min)} · 95% CI {r.ruinCI.map(pct).join('–')}</span></div>
        <div><span>Mean net result</span><strong>{money(r.mean)}</strong><span>95% CI {range(r.mean,r.margin)}</span></div>
        <div><span>Median ending balance</span><strong>{money(r.median)}</strong><span>5th–95th percentile · {money(r.p5)}–{money(r.p95)}</span></div>
        <div><span>Mean maximum drawdown</span><strong>{pct(r.avgDD)}</strong><span>95th percentile · {pct(r.dd95)}</span></div>
      </div>
      <section className="sl-block">
        <div className="sl-line"><h2>Compare policies</h2><span>Choose a row to inspect its results</span></div>
        <div className="sl-scroll"><table><thead><tr><th>Policy</th><th>Mean bet</th><th>Mean net</th><th>Median end</th><th>Finish down</th><th>Ruin by limit</th><th>Mean max drop</th><th>Ever doubled</th></tr></thead>
        <tbody>{results.map((line,i)=>{
          const v=line[at]
          return <tr key={i} className={i===id?'sl-active':''} onClick={()=>setId(i)}>
            <td><button aria-pressed={i===id} onClick={()=>setId(i)}>{name(i)}</button></td>
            <td>{money(v.meanBet)}</td><td>{money(v.mean)}</td><td>{money(v.median)}</td><td>{pct(v.loss)}</td>
            <td><span className="sl-meter"><i style={{width:(100*v.ruin)+'%'}}/></span>{pct(v.ruin)}</td>
            <td>{pct(v.avgDD)}</td><td>{pct(v.target)}</td></tr>
        })}</tbody></table></div>
        <p>Ruin means the balance fell below {money(c.min)}. A session can finish below {money(c.start)} and still have enough to play. Doubling the starting bankroll never stops play.</p>
      </section>
      <div className="sl-plots">
        <section className="sl-block"><h2>Ruin over time</h2><p>{name(id)} · Select a round limit to update the report.</p>
          {times.map((x,i)=><button className={'sl-bar '+(at===i?'sl-chosen':'')} key={x} onClick={()=>setAt(i)}>
            {integer(x)}<span style={{width:'100%'}}><i style={{width:(100*results[id][i].ruin)+'%'}}/></span>{pct(results[id][i].ruin)}</button>)}
        </section>
        <section className="sl-block"><h2>Ending bankroll</h2><p>{name(id)} · {integer(r.at)} rounds · Bars grouped by % of starting funds</p>
          <div className="sl-hist">{r.histogram.map((n,i)=>{
            const bin=i===0?'Ruin':i===11?'≥200%':(i-1)*20+'% to <'+i*20+'% (survivors)'
            return <div key={i} title={bin+' · '+integer(n)+' sessions'}><small>{(100*n/c.paths).toFixed(1)}</small><i style={{height:125*n/peak,background:i===0?'#bb5944':i<6?'#c49b55':'#22735b'}}/><span>{i===0?'Ruin':i===11?'200+':(i-1)*20}</span></div>
          })}</div>
          <p>Top labels show the share of sessions (%). Each bin starts at its lower label and excludes the next one. Ruined sessions appear only in the first bar.</p>
        </section>
      </div>
      <section className="sl-block"><h2>{name(id)} · {integer(r.at)} rounds</h2>
        <p>Mean difference from flat betting on matched shoes <b>{money(r.paired)}</b> (95% CI {range(r.paired,r.pairedMargin)}). Mean rounds played <b>{integer(r.played/c.paths)}</b>. Net per dollar staked <b>{pct(r.netPerStaked)}</b>, including splits, doubles and insurance.</p>
        <details><summary>How to read the simulation</summary>
        <p>Sessions start with a fresh shoe. One player uses basic strategy, with no count-based changes to hits, doubles or splits. The dealer peeks, stands on soft 17 and finishes the current round before reshuffling at 234 cards. Double on any first two cards, including after splitting. Up to four hands, one card per split ace, no resplitting aces or surrender. The lab runs separately from the table.</p>
        <p>Flat stakes the minimum. The fixed fraction uses {c.percent}% of the current balance. The two ramps bet one minimum through a pre-deal Hi-Lo true count of +1. At +2, +3 and +4 or higher, they bet 2/3/4 or 2/4/8 minimums. True counts truncate toward zero. Kelly uses Phase 5 estimates for seven count groups, scaled to full, half or quarter size. These estimates stay fixed across insurance choices.</p>
        <p>All policies must play while funded. Table limits apply, including the minimum for zero Kelly estimates. Raised ramp and Kelly bets leave room for up to 8.5 stakes. Unaffordable actions are skipped. Hi-Lo insurance uses +3 after the visible deal. Exact insurance requires over one-third tens among unseen cards. Neither inspects the hole card.</p>
        <p>Maximum drawdown is the largest percentage decline from a running peak measured at round ends, including the starting balance. After ruin, the remaining funds carry forward. Sessions share shuffled shoes across policies, but funding limits can change the cards used. Each confidence interval measures Monte Carlo uncertainty for one estimate under these rules. It excludes strategy and calibration error.</p>
        <p>CSV exports every checkpoint. Money is in cents, rates are fractions, margins are 95% half-widths and the histogram lists counts from left to right. Results describe this simulation only.</p>
        </details>
      </section>
    </div>
  </div>
}
