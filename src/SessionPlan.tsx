import {ruleSummary,standardRules} from './game/casinoRules'
import {percent,type ShoeRules} from './game/shoe'
import {useEffect,useRef,useState} from 'react'
import {ArrowRight,ShieldCheck,TrendingUp,Scale} from 'lucide-react'
import {labels,profiles,positive,negative,type Block,type Plan,type Profile,type Up,type Down} from './game/strategy/hybrid'
import type {useHybrid} from './useHybrid'
import './sessionPlan.css'

const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
const cash=(v:number)=>currency.format(v/100)
const pct=(x:number)=>(100*x).toFixed(2)+'%'
type Quote=NonNullable<ReturnType<typeof useHybrid>>
const icons={protect:ShieldCheck,balanced:Scale,profit:TrendingUp}

export function SessionPlan({prior,bank,min,max,submit,cancel,practiceURL}:{
  prior:Block|null,bank:number,min:number,max:number,submit:(p:Plan,start:number)=>void,cancel?:()=>void,practiceURL:string
}){
  const dialog=useRef<HTMLDialogElement>(null)
  const edit=!!cancel
  const broke=bank<min
  const [profile,pick]=useState<Profile|''>(edit&&prior?prior.profile:'')
  const [rounds,change]=useState(edit&&prior?String(prior.rounds-prior.done):'')
  const [up,setUp]=useState<Plan['up']>(prior?.up??'auto')
  const [down,setDown]=useState<Plan['down']>(prior?.down??'auto')
  const [start,setStart]=useState(broke?100000:bank)
  const count=Number(rounds)
  const valid=!!profile&&Number.isInteger(count)&&count>=1&&count<=10000
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog className="hp-dialog" ref={dialog} aria-labelledby="hp-title" onCancel={e=>{e.preventDefault();cancel?.()}}>
    <form onSubmit={e=>{e.preventDefault();if(valid&&profile)submit({profile,rounds:count,up,down},start)}}>
      <header>
        <div className="hp-kicker">HOUSE 21　/　STRATEGY COACH</div>
        <h1 id="hp-title">{edit?'Adjust your plan':broke?'Balance below the minimum':prior?'Session complete':'Plan your session'}</h1>
        {prior&&!edit?<p>{prior.done} of {prior.rounds} table rounds · {prior.done-(prior.observed??0)} played · {prior.observed??0} watched　·　Net {cash(bank-prior.start)}　·　Balance {cash(bank)}</p>:
          <p>Virtual chips　·　{cash(min)} to {cash(max)}　·　You can sit out and watch</p>}
      </header>
      <div className="hp-content">
        <fieldset><legend>1　What matters most to you?</legend>
          {(Object.keys(profiles) as Profile[]).map(key=>{
            const Icon=icons[key]
            return <label key={key} className={'hp-choice '+(profile===key?'hp-picked':'')}>
              <Icon size={21}/><span><b>{profiles[key][0]}</b><small>{profiles[key][1]}</small></span>
              <input type="radio" required name="priority" checked={profile===key} onChange={()=>pick(key)} value={key}/>
            </label>
          })}
        </fieldset>
        <label htmlFor="hp-rounds" className="hp-question">2　How many {edit?'more ':''}table rounds will you stay?</label>
        <div className="hp-numbers">
          <input id="hp-rounds" type="number" inputMode="numeric" min="1" max="10000" step="1" placeholder="1 – 10,000" required value={rounds} onChange={e=>change(e.target.value)}/>
          {[10,50,100,500].map(n=><button type="button" key={n} aria-pressed={count===n} onClick={()=>change(String(n))}>{n}</button>)}
        </div>
        <p className="hp-help">Played and watched rounds both count toward this limit.</p>
        <div className="hp-rules">
          <label>Positive edge<select value={up} onChange={e=>setUp(e.target.value as Up|'auto')}>
            {(['auto',...positive] as const).map(x=><option key={x} value={x}>{labels[x]}</option>)}
          </select></label>
          <label>Zero or negative edge<select value={down} onChange={e=>setDown(e.target.value as Down|'auto')}>
            {(['auto',...negative] as const).map(x=><option key={x} value={x}>{labels[x]}</option>)}
          </select></label>
        </div>
        <p className="hp-help">{up==='auto'?'The coach compares seven positive-edge strategies.':'Your positive-edge choice overrides automatic selection.'} {down==='auto'||down==='watch'?'At zero or below, the coach suggests sitting out. Choose Table minimum to keep playing.':down==='mart'?'Classic Martingale doubles after losses regardless of time left. Large losses are possible.':down==='reserve'?'Raises must leave one minimum per later round. Splits and doubles can use the reserve. Losses can still be large.':'Your choice also applies at zero edge.'}</p>
        {!prior||broke?<label className="hp-balance">{broke?'New game balance':'Starting balance'}
          <select value={start} onChange={e=>setStart(+e.target.value)}>{[1000,2500,10000,50000].map(n=><option value={100*n} key={n}>{cash(100*n)}</option>)}</select>
        </label>:<p className="hp-help">Your balance and shoe carry over. Calibration resets the progression.</p>}
        <button className="hp-submit" disabled={!valid} type="submit">{edit?'Recalibrate':prior&&!broke?'Start next session':'Start session'} <ArrowRight size={17}/></button>
        {cancel?<button type="button" className="hp-link" onClick={cancel}>Keep current plan</button>:
          <a className="hp-link" href={practiceURL} target="_blank" rel="noopener">Open Practice Hands ↗</a>}
      </div>
    </form>
  </dialog>
}

export function PlanBar({plan,locked,edit,enabled,quote,apply,selected,sitOut,prefill,follow}:{
  plan:Block,locked:boolean,edit:()=>void,enabled:boolean,quote:Quote|null,
  apply:(amount:number|null)=>void,selected:number|null,sitOut:()=>void,prefill:boolean,follow:(value:boolean)=>void
}){
  const left=plan.rounds-plan.done
  return <section className="hp-bar" aria-label="Session plan">
    <div className="hp-top"><b>{profiles[plan.profile][0]}</b><span>{plan.done} / {plan.rounds} complete · {left} left · {plan.observed??0} watched</span>
      <button type="button" onClick={edit} disabled={locked}>Edit plan</button></div>
    <progress max={plan.rounds} value={plan.done} aria-label="Completed rounds"/>
    {quote&&<div className="hp-now">{quote.loading?'Calibrating the next wager…':
      quote.rule==='watch'?<><span><b>Sit out</b> · {quote.result?'Edge at or below zero':'Edge unavailable'} · $0.00</span>
        <button className="hp-observe" type="button" disabled={locked} onClick={sitOut}>Watch this round</button></>:
      <><span>{quote.result?labels[quote.rule]:'Minimum fallback'} · <b>{cash(quote.amount)}</b></span>
        {(!prefill||selected!==null)&&<button type="button" onClick={()=>apply(selected===null?quote.amount:null)}>{selected===null?'Use once':'Clear one-time wager'}</button>}</>}
    </div>}
    {quote&&<label className="hp-follow"><input type="checkbox" checked={prefill} onChange={e=>follow(e.target.checked)}/>Prefill each wager <small>Confirm each deal or sit-out yourself.</small></label>}
    {!enabled&&<small>Wager advice is hidden. Enable the coach in a training mode to see it.</small>}
  </section>
}
export function HybridCard({quote,plan,min,bank,shoe}:{quote:Quote,plan:Block,min:number,bank:number,shoe:ShoeRules}){
  const {result,loading,rule,pair,amount}=quote
  if(loading)return <section className="opening-coach"><header>Wager coach</header><p role="status">Checking the shoe and session plan…</p></section>
  const s=result?.signal,cal=result?.calibration
  return <section className="opening-coach hp-live" aria-label="Hybrid wager coach">
    <header>Wager coach <small>{plan.rounds-plan.done} left</small></header>
    <strong className="opening-result">{rule==='watch'?'Sit out':cash(amount)}</strong>
    <b>{rule==='watch'?'No wager · Watch a guest play':labels[rule]}</b>
    {s?<><div className="opening-stat">Player edge <b>{pct(s.edge)}</b></div>
      <p>95% interval {pct(s.low)} to {pct(s.high)}. {s.low<=0&&s.high>=0?'The sign is uncertain.':''}</p>
      {quote.shuffle&&<p>Next round starts with a fresh shoe.</p>}
      <div className={'hp-pair '+(s.edge>0?'hp-on':'')}>Above zero <b>{labels[pair.up]}</b></div>
      <div className={'hp-pair '+(s.edge<=0?'hp-on':'')}>Zero or below <b>{labels[pair.down]}</b></div>
      {rule==='watch'?<p>The estimated edge is at or below zero. A guest plays one round while your balance stays unchanged. The coach checks the new shoe composition afterward.</p>:
        rule==='mart'||rule==='reserve'?<><p className="opening-note">A net loss doubles the opening bet. A win, a blocked increase, a different stake or a favorable round resets it. A push holds. Large losses are possible.</p>
        {rule==='reserve'?<p>For {plan.rounds-plan.done-1} later rounds the reserve target is {cash((plan.rounds-plan.done-1)*min)}. {amount<plan.next?'The reserve blocks the increase. Use the minimum.':bank<(plan.rounds-plan.done)*min?'There is too little to cover all remaining minimums.':'An increase must leave this amount available.'} Splits and doubles can use the reserve.</p>:
          <p>Classic Martingale uses the remaining rounds for forecasts only. Choose Martingale with reserve for a time-based limit.</p>}</>:
        rule==='small'||rule==='large'?<p>Hi-Lo true count {s.tc}. The ramp multiplies the table minimum, subject to funding limits.</p>:
        rule==='fixed'?<p>1% of the available balance, subject to the table limits.</p>:
        rule==='min'?<p>{s.edge<=0?'The estimated edge is not positive. ':''}The minimum limits exposure on this deal.</p>:
        <p>Full Kelly estimate {pct(s.kelly)} of {cash(bank)}. The selected fraction is subject to the reserve and {cash(min)} minimum.</p>}
      {quote.guarded&&<p className="opening-note">The second sample did not confirm positive log growth at the proposed stake. Use the minimum.</p>}
      {!cal&&<p>Session forecast unavailable. Automatic play uses the minimum above zero and sits out otherwise.</p>}
    </>:<p>{quote.visible?'The shoe estimate is unavailable.':'Count hidden.'} {rule==='watch'?'Sit out or reveal the shoe count to check the edge.':'The table minimum applies.'}</p>}
    <p className="opening-note">{rule==='watch'?'Use Watch this round to follow the coach. A manual Deal places a wager.':'Deal uses the wager shown at the table. Select Prefill each wager to follow this plan.'}</p>
    <details><summary>Why this plan?</summary>
      <p><b>Active table</b> · {shoe.deckCount} {shoe.deckCount===1?'deck':'decks'} · {percent(shoe.penetration)} penetration · {ruleSummary(shoe.casino??standardRules)}</p>
      <p>The wager model assumes a dealer hole card with a blackjack check, one card on split aces and no insurance bet. A different playing policy can change the edge.</p>
      {cal&&<>
        <p>{cal.results.length} candidate{cal.results.length===1?'':'s'} · {cal.paths.toLocaleString('en-US')} simulations each · {cal.rounds} rounds at last calibration.</p>
        <p>{plan.up==='auto'?profiles[plan.profile][1]:'Manual positive strategy.'} {plan.down==='auto'?'The coach sits out at zero or below.':'Manual nonpositive strategy.'}</p>
        {cal.results.map(row=><div key={row.up} className="hp-score"><b>{labels[row.up]}</b><span>{plan.profile==='profit'?cash(row.mean)+' mean':plan.profile==='protect'?cash(row.loss)+' shortfall':(row.growth-.25*row.drop).toFixed(3)+' score'}</span></div>)}
        <p>Selected plan at calibration · {pct(cal.choice.drop)} average maximum drawdown · {Math.round(cal.paths*cal.choice.ruin)} simulated balances below the minimum. Zero cases still allow risk.</p>
      </>}
      <p>Next deal uses the remaining public ranks and two samples of two million rounds. The estimated sign selects the strategy. Forecasts approximate future edges by Hi-Lo group. Basic play, insurance declined. Watching uses one table round and changes the shoe without risking the balance.</p>
      <p>Balanced score uses mean log balance growth less one quarter of mean maximum drawdown. Rankings are estimates, especially for long sessions. Your own play can differ.</p>
    </details>
  </section>
}
