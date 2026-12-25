import { useEffect, useState } from 'react'
import { Eye, Pause } from 'lucide-react'
import './watch.css'

type Props={
  count:number|null
  cut:boolean
  rounds:number
  last:string
  next:()=>void
  running:boolean
  setRunning:(running:boolean)=>void
  locked:boolean
}
export function WatchPanel({count,cut,rounds,last,next,running,setRunning,locked}:Props){
  const [threshold,setThreshold]=useState(2)
  const ready=count!==null && count>=threshold
  useEffect(()=>{
    if(!running)return
    if(locked||ready||cut||count===null){setRunning(false);return}
    const timer=setTimeout(next,1050)
    return ()=>clearTimeout(timer)
  },[running,locked,ready,cut,count,next,setRunning])
  return <section className="bc-panel" aria-label="Back-counting">
    <div className="bc-line">
      <div className="bc-title"><Eye size={17} aria-hidden="true"/> Back-counting</div>
      <span>{rounds} watched</span>
      {count!==null && <b className={ready?'bc-ready':''}>{cut?'New shoe next':('Next Hi-Lo TC '+(count>0?'+':'')+count)}</b>}
    </div>
    <div className="bc-controls">
      <button type="button" className="bc-watch" disabled={running||locked} onClick={next}>Sit out one round</button>
      {count!==null && <>
        <label>Pause at <select value={threshold} disabled={running} onChange={e=>setThreshold(Number(e.target.value))}>
          {[1,2,3,4,5].map(n=><option key={n} value={n}>+{n}</option>)}
        </select></label>
        <button type="button" disabled={!running&&(locked||ready)} onClick={()=>{setRunning(!running); if(!running&&cut)next()}}>
          {running?<><Pause size={13}/> Stop watching</>:ready?'Threshold reached':'Auto watch'}
        </button>
      </>}
    </div>
    <p aria-live="polite">{last && <strong>Guest moves · {last}. </strong>}
      {running?'Watching up to the threshold or cut.':ready?'Watch threshold reached. Check the current edge before deciding.':
        'A guest takes your seat. Your balance stays the same. Watching counts toward the session limit.'}</p>
    {count!==null && <small>Auto watch uses your Hi-Lo threshold independently of the coach. It stops at the threshold, cut or session limit and never bets.</small>}
  </section>
}
