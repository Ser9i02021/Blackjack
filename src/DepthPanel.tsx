import type { depthAdvice } from './game/strategy/countDeviations'
import type { CountingResult } from './game/strategy/exposedCardLedger'
import { signed } from './game/practiceCount'

type Advice = NonNullable<ReturnType<typeof depthAdvice>>
const label = (s: string) => s === 'decline-insurance' ? 'decline' : s
const pct = (x:number) => (x*100).toFixed(3)+'%'

export function DepthPanel({result,count,basic,bet}:{
  result:Advice; count:CountingResult; basic:string; bet:number
}) {
  const {index,reference,rows,insurance,family}=result
  const insuranceEV=rows.find(row=>row.action==='insure')?.ev
  return <section className="joint-panel depth-panel" aria-label="Hi-Lo comparison">
    <div className="joint-title">Hi-Lo · {signed(count.runningCount)} ÷ {count.decksRemaining.toFixed(2)} decks ≈ {(count.runningCount/count.decksRemaining).toFixed(2)}</div>
    <p>Index count {signed(count.trueCount!)} after truncating toward zero. The calculation uses the full running count.</p>
    <div className="joint-values">
      <span>Action</span><span>Mean net</span><span>Of wager</span>
      {rows.map((r,i)=><div key={r.action} className={i===0?'joint-best':''}>
        <span>{label(r.action)}</span><span>{r.ev<0?'−':''}${(Math.abs(r.ev)*bet/100).toFixed(2)}</span><span>{pct(r.ev)}</span>
      </div>)}
    </div>
    <p>Basic strategy · <b>{label(basic).toUpperCase()}</b></p>
    {index && reference && <>
      <p>{family} · <b>{label(reference).toUpperCase()}</b> · {label(index.deviationAction)} at {signed(index.threshold)} or higher, otherwise {label(index.baseAction)}.</p>
      {reference!==rows[0].action && <p className="joint-limit">The index groups hands by whole true count. The full count, cards in play and future choices favor a different move.</p>}
    </>}
    {!insurance && <>
      <div className="joint-title">{result.limited?'Recursive estimate':'Recursive play'} · {result.hands>1 ? result.hands+' open hands' : result.split ? 'Split hand' : result.opening ? 'Opening' : 'After hit'}</div>
      {result.previous && result.previous.action!==rows[0].action && <p className="joint-limit">
        Phase 4 chose {result.previous.action}. Planning later moves raises the estimated return by {pct(rows[0].ev-result.previous.ev)} of the opening wager.
      </p>}
      {result.hands>1 && <p>Returns combine all unfinished hands and account for shared funds and split limits.</p>}
      {result.limited && <p className="joint-limit">Large split tree. The forecast respects the split limit and budget. When planning later hands it ignores extra cards drawn by hits and doubles on earlier hands. The live coach recalculates with each exposed card.</p>}
      {result.branches.length>0 && <details className="hit-plan">
        <summary>If you hit next</summary>
        <p>Each row shows the next decision after one possible draw. Ten includes J, Q and K.</p>
        <table><thead><tr><th>Draw</th><th>Chance</th><th>Total</th><th>TC</th><th>Then</th></tr></thead>
          <tbody>{result.branches.map(b=><tr key={b.rank}>
            <td>{b.rank===1?'A':b.rank}</td><td>{(100*b.probability).toFixed(1)}%</td><td>{b.total}</td>
            <td>{(52*b.running/b.left).toFixed(2)}</td><td>{b.move}</td>
          </tr>)}</tbody>
        </table>
      </details>}
    </>}
    {insurance && insuranceEV!==undefined && <p>Insurance alone pays 2 to 1. It breaks even when one third of the hidden cards are worth ten. The estimated chance is {pct((1+2*insuranceEV)/3)} before the peek. The main hand is excluded.</p>}
  </section>
}
