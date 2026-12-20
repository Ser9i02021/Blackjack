import type { JointResult } from './game/strategy/jointStrategy'
import './joint.css'

const pct = (value: number) => (value>0 ? '+' : '') + (100*value).toFixed(3)+'%'
const dollars = (v: number) => (v<0 ? '−' : '+')+'$'+Math.abs(v).toFixed(3)

export function JointPanel({result,bet}: {result: JointResult; bet:number}) {
  const limited = result.method==='limited'
  return <section className="joint-panel" aria-label="Composition analysis">
    <div className="joint-title">{result.exactTable ? 'Exact table' : limited ? 'Joint estimate' : 'Exact calculation'} · {result.hands===1 ? 'current hand' : result.hands+' open hands'}</div>
    {result.exactTable && <p>One split remains. The other pair can use it if you pass. These values include optimal play on every later hand.</p>}
    <div className="joint-values">
      <span>Move</span><span>Net EV</span><span>Per bet</span>
      {result.actions.map(a => <div key={a.action} className={result.actions[0].ev-a.ev<1e-10 ? 'joint-best' : ''}>
        <span>{a.action}</span><span>{dollars(a.ev*bet/100)}</span><span>{pct(a.ev)}</span>
      </div>)}
    </div>
    {result.exactTable && <p>Lead over {result.actions[1].action} <b>${((result.actions[0].ev - result.actions[1].ev) * bet / 100).toFixed(8)}</b> across all three starting hands.</p>}
    <p>Net EV is the average gain or loss across unfinished hands. Percentages use one opening wager.</p>
    {result.bustOnHit !== null && <p>Bust on the next hit <b>{(100*result.bustOnHit).toFixed(1)}%</b></p>}
    {(result.hands>1 || result.actions.some(a=>a.action==='split')) &&
      <p>Extra wagers available <b>{result.spare}</b> · Split slots <b>{result.slots}</b></p>}
    {limited && <p className="joint-limit">The forecast simplifies how future hits and doubles inform other hands. Every actual draw updates the calculation.</p>}
    <details>
      <summary>Unseen cards · {result.unseen.reduce((a,b)=>a+b,0)}</summary>
      <div className="joint-ranks">{result.unseen.map((n,i)=><span key={i}>{i===0 ? 'A' : i===9 ? '10+' : i+1}<b>{n}</b></span>)}</div>
      <p>Includes the unknown hole card. 10+ groups tens and face cards.</p>
    </details>
  </section>
}
