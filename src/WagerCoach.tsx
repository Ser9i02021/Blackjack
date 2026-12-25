import { useEffect, useMemo, useState } from 'react'
import OpeningWorker from './game/simulation/opening.worker?worker&inline'
import { chooseOpening, funding, publicPool, type Estimate, type Limits, type Pool } from './game/strategy/wagerCoach'
import type { CountingResult } from './game/strategy/exposedCardLedger'
import { standardRules } from './game/casinoRules'
import './wager.css'

type Props = Limits & {
  left: number
  seen: Pick<CountingResult,'observedCards'|'exposedFrequencies'>
  visible: boolean
  money: (cents:number)=>string
  apply?: (cents:number|null)=>void
  selected?: number|null
}
type Reply = Estimate|'short'|'error'
const percent = (x:number, digits=2) => (100*x).toFixed(digits)+'%'

function useSample(pool: Pool|null) {
  const [last,setLast] = useState<{pool:Pool, reply:Reply}|null>(null)
  useEffect(()=>{
    if (!pool) return
    let worker: Worker|undefined
    let active=true
    const timeout=setTimeout(()=>finish('error'),30000)
    function finish(reply:Reply){
      if(active && pool) setLast({pool,reply})
      clearTimeout(timeout)
      worker?.terminate()
    }
    const timer=setTimeout(()=>{
      try {
        worker=new OpeningWorker()
        worker.onmessage=({data}:MessageEvent<Reply>)=>finish(data)
        worker.onerror=()=>finish('error')
        worker.postMessage(pool)
      } catch { finish('error') }
    },60)
    return ()=>{ active=false; clearTimeout(timer); clearTimeout(timeout); worker?.terminate() }
  },[pool])
  return last?.pool===pool?last.reply:null
}

export function WagerCoach(props:Props) {
  const {shoe,visible,seen,left,money,apply,selected} = props
  const [exampleBalance,setExampleBalance] = useState(false)
  const bank = !apply && exampleBalance ? 100000 : props.bank
  const limits = {shoe,bank,min:props.min,max:props.max}
  const {eligible,floor,cap,step,exposure} = funding(limits)
  const snapshot=useMemo(()=>publicPool(shoe,left,seen),[shoe,left,seen])
  const pool=visible && eligible?snapshot:null
  const estimate = useSample(pool)
  const result = estimate && typeof estimate==='object' ? chooseOpening(estimate,limits) : null
  const rules = shoe.casino??standardRules
  const status = !eligible ? bank<floor ? 'Balance below the minimum.' : 'The minimum leaves too little to fund every allowed follow-up.'
    : !visible ? 'Reveal the count to enable wager estimates.'
    : !pool ? 'The exposed cards do not account for the shoe. Using the minimum.'
    : estimate==='short' ? 'A simulated deal ran out of cards. Using the minimum.'
    : estimate==='error' ? 'Simulation unavailable. Check browser worker support.'
    : 'Checking possible wagers…'
  return <section className="opening-coach" aria-label="Wager coach">
    <header><span>Wager coach</span><small>{apply?'Next deal':'Practice replay'}</small></header>
    <p>Constrained full Kelly · one round</p>
    {!apply && <p>Before the scripted deal, using only prior observations. The practice wager stays fixed.</p>}
    {!apply && props.bank!==100000 && <label className="opening-bank">
      <input type="checkbox" checked={exampleBalance} onChange={e=>setExampleBalance(e.target.checked)}/>
      Test a $1,000 balance
    </label>}
    <div aria-live="polite">
      {!result ? <>{bank>=floor && <strong className="opening-result">{money(floor)}</strong>}<p>{status}</p></> : <>
        <strong className="opening-result">{money(result.cents)}</strong>
        <p>{!result.reason?'This amount gave the highest estimated log growth and passed the second check.':'The growth check did not support an increase. Use the table minimum.'}</p>
        {pool?.shuffle && <p>The cut was reached. This estimate starts with a fresh shoe.</p>}
        <div className="opening-stat">Estimated return <b>{percent(result.edge.mean)}</b></div>
        <p>95% interval {percent(result.edge.low)} to {percent(result.edge.high)} per opening wager.</p>
        {apply && (selected != null ?
          <button type="button" onClick={()=>apply(null)}>Undo one-time wager</button> :
          <button type="button" onClick={()=>apply(result.cents)}>Use {money(result.cents)} once</button>)}
      </>}
    </div>
    <details>
      <summary>How this works</summary>
      <p>Virtual balance {money(bank)} · {shoe.deckCount} {shoe.deckCount===1?'deck':'decks'} · {rules.blackjackPayout} · {rules.hitSoft17?'H17':'S17'}.
        {pool && ' '+pool.counts.reduce((a,b)=>a+b,0)+' cards before dealing.'}</p>
      <p>Assumes basic strategy and declining insurance in every mode. Changes in play can change the result. The simulation uses exposed ranks and table rules, regardless of counting system.</p>
      <p>We reserve up to {exposure}× the opening amount for the whole round, including possible splits, doubles and any insurance option.
        {eligible && ' Search range '+money(floor)+' to '+money(cap)+' in '+step+'¢ steps.'}</p>
      <p>Two million simulated rounds select the amount that maximizes expected log growth of the balance. Another two million check it. A raise requires that the estimated growth beats zero and the lower 95% confidence bound in the check is positive.</p>
      {result && <p>Tested {money(result.candidate)} · log growth per round in the check {percent(result.growth.mean,4)} (95% interval {percent(result.growth.low,4)} to {percent(result.growth.high,4)}).</p>}
      <p>Intervals measure sampling error for this decision. The estimate is for one round and does not guarantee a profit.</p>
    </details>
  </section>
}
