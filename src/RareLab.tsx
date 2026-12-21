import { useState } from 'react'
import data from './rareResults.json'
import './rareLab.css'

const count=(n:number)=>n.toLocaleString('en-US')
const signed=(n:number)=>n>0?'+'+n:String(n)
const usd=(n:number,d=2)=>n.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:d,maximumFractionDigits:d})
const percent=(v:number,d=2)=>(100*v).toFixed(d)+'%'
const cents=(v:number)=>(1000*v).toFixed(2)+'¢'
const play=(name:string)=>'?practice&decks=6&cut=0.75&drill='+encodeURIComponent(name)
const titles=['Two 12s','Split tens','Hard hands','Frequency & power']
function download(){
  const a=document.createElement('a')
  const rows=data.grid
  const csv=[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(row=>row.join(',')).join('\r\n')
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}))
  a.download='tens-grid-units.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

function Cards({codes}:{codes:string[]}){
  return <div className="rare-cards">{codes.map(c=><b key={c} className={/[♥♦]/.test(c)?'rare-red':''}>{c}</b>)}</div>
}

function Waiting(){
  const [hit,setHit]=useState(true)
  const [rank,setRank]=useState(10)
  const {demo,case:c,pair}=data
  const selected=demo.branches[rank-1]
  const action=hit?selected.next:'stand'
  return <>
    <section className="rare-hero">
      <div><small>AFTER A DELIBERATE SPLIT</small>
        <h2>What the first 12 tells you about the second</h2>
        <p>With two 12s against 6, the joint coach chooses Hit on the first hand. A ten busts that hand but changes the best move on the waiting 12.</p>
        <a href={play('Two 12s · shared information')} target="_blank" rel="noopener">Practice this hand ↗</a>
      </div>
      <div className="rare-table">
        <div><em>Dealer</em><Cards codes={['6♣']}/></div>
        <div><em>First hand</em><Cards codes={['10♥','2♥']}/></div>
        <div><em>Waiting hand</em><Cards codes={['10♠','2♠']}/></div>
      </div>
    </section>
    <div className="rare-note"><b>Keep the opening 20.</b> With $20 and a $10 bet, splitting the tens costs {usd(10*(demo.opening.stand-demo.opening.split))} in expected value. Split once in this drill to explore the later decision. The two 12s leave 156 cards and a running count of −2.</div>
    <div className="sl-plots">
      <section className="sl-block"><h2>Try the first move</h2>
        <div className="rare-buttons">{[false,true].map(v=><button aria-pressed={hit===v} key={String(v)} onClick={()=>setHit(v)}>{v?'Hit':'Stand'}</button>)}</div>
        <p>{hit?'Select the card drawn on hand one.':'No card is drawn. The count and remaining cards stay the same.'}</p>
        <div className="rare-ranks">{demo.branches.map(b=><button key={b.rank} disabled={!hit} aria-pressed={hit&&rank===b.rank} onClick={()=>setRank(b.rank)}>{b.rank===1?'A':b.rank}</button>)}</div>
        <div className="rare-answer" aria-live="polite"><small>SECOND HAND · 12 AGAINST 6</small><strong>{action==='hit'?'Hit':'Stand'}</strong>
          {hit?<span>First hand {selected.total}{selected.total>21?' (bust)':''} · RC {signed(selected.running)} · 155 left</span>:<span>First hand 12 · RC −2 · 156 left</span>}</div>
        <p>{hit?'Probability of this rank group '+percent(selected.probability)+'. All ten-valued cards count as 10.':'The second hand now has the same information as the first hand had.'}</p>
      </section>
      <section className="sl-block"><h2>Value of the extra information</h2>
        <p>Expected net result across both hands, before choosing the first move. Each model uses the same visible cards.</p>
        <div className="sl-scroll"><table><thead><tr><th>Model</th><th>Stand</th><th>Hit</th><th>Choice</th></tr></thead>
          <tbody>{[demo.previous,demo.joint].map((r,i)=><tr key={i}><td>{i?'Joint 4.2':'Recursive 4.1'}</td><td>{usd(10*r.stand,5)}</td><td>{usd(10*r.hit,5)}</td><td><b>{r.hit>r.stand?'Hit':'Stand'}</b></td></tr>)}</tbody></table></div>
        <p>Phase 4.1 keeps the waiting hand’s forecast fixed here. Phase 4.2 updates it after the draw. The gain over standing is <b>{cents(c.gain)}</b> per $10 opening wager. Both choices still have negative expected returns.</p>
        <p>In {count(pair.n)} paired trials, the estimated gain was <b>{cents(pair.paired.mean)}</b>. The 95% interval was {cents(pair.paired.mean-pair.paired.margin)} to {cents(pair.paired.mean+pair.paired.margin)}.</p>
      </section>
    </div>
    <section className="sl-block rare-cases"><h2>Where the move changed</h2>
      <p>Three of {data.wait} deliberately constructed split states changed the first move from Stand to Hit. Both hands held a ten and a two. These cases measure sensitivity. Their share of this grid does not estimate the probability during play.</p>
      <div className="sl-scroll"><table><thead><tr><th>Dealer</th><th>Cards left</th><th>Running count</th><th>Gain per $10</th></tr></thead><tbody>
        {data.changed.map(r=><tr key={r.left}><td>{r.up}</td><td>{r.left}</td><td>{r.running}</td><td>{cents(r.gain)}</td></tr>)}
      </tbody></table></div>
    </section>
  </>
}

function Tens(){
  const [up,setUp]=useState(6)
  const [left,setLeft]=useState(156)
  const [rc,setRC]=useState(12)
  const [funds,setFunds]=useState(7)
  const all=data.grid.filter(v=>v.up===up&&v.left===left)
  const rows=all.filter(v=>v.spare===7)
  const available=all.filter(v=>v.rc===rc)
  const r=available.find(v=>v.spare===funds)??available[0]
  const gap=r.split-r.stand
  const near=rows.find(v=>v.now==='split')!
  const scale=Math.max(...rows.map(v=>Math.abs(v.split-v.stand)))
  function reset(u:number,l:number){
    setUp(u);setLeft(l);setRC(Math.ceil((10-u)*l/52));setFunds(7)
  }
  return <>
    <div className="rare-controls">
      <label>Dealer upcard<select value={up} onChange={e=>reset(+e.target.value,left)}><option>5</option><option>6</option></select></label>
      <label>Cards left<select value={left} onChange={e=>reset(up,+e.target.value)}>{[78,104,156,208].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Running count<select value={rc} onChange={e=>{setRC(+e.target.value);setFunds(7)}}>{rows.map(v=><option key={v.rc} value={v.rc}>+{v.rc}</option>)}</select></label>
      <label>Extra bets available<select value={r.spare} onChange={e=>setFunds(+e.target.value)}>{available.map(v=><option key={v.spare} value={v.spare}>{v.spare===7?'7 · Fully funded':v.spare}</option>)}</select></label>
    </div>
    <div className="sl-kpi">
      <div><span>Joint coach</span><strong>{r.now==='split'?'Split':'Stand'}</strong><span>Index chart · {r.index}</span></div>
      <div><span>True count</span><strong>+{(52*rc/left).toFixed(2)}</strong><span>Truncated index count +{Math.trunc(52*rc/left)}</span></div>
      <div><span>Split minus stand</span><strong>{usd(10*gap,3)}</strong><span>Per $10 opening bet</span></div>
      <div><span>Resplit option</span><strong>{usd(10*r.resplitOption,3)}</strong><span>Best EV with four vs two hands</span></div>
    </div>
    <div className="sl-plots">
      <section className="sl-block"><h2>Split advantage by count</h2><p>Fully funded · Select a running count. Bars to the right favor splitting. The scale uses the largest absolute difference in this group.</p>
        {rows.map(v=><button key={v.rc} className="rare-bar" aria-pressed={v.rc===rc} onClick={()=>{setRC(v.rc);setFunds(7)}}>
          +{v.rc}<span><i style={{width:Math.abs(v.split-v.stand)*50/scale+'%',left:50+Math.min(0,v.split-v.stand)*50/scale+'%',background:v.split>v.stand?'#257056':'#b95742'}}/></span>{usd(10*(v.split-v.stand),3)}
        </button>)}
      </section>
      <section className="sl-block"><h2>Why the index can disagree</h2>
        <p>The chart starts splitting at a true count of +{10-up}. At this depth, +{near.rc} is the first running count favoring Split in the fully funded grid. The coach uses the exact running count, depth and visible ranks.</p>
        <div className="rare-answer"><small>EXPECTED NET · $10 OPENING BET</small><strong>{usd(10*r.stand,3)} standing</strong><strong>{usd(10*r.split,3)} splitting</strong></div>
        <p>Splitting spends another wager. With one extra bet left, no resplit can be funded. Smaller balances are available at selected counts in the grid.</p>
        <p>Try +12 and +14 with 156 cards left against 6. Both display an index count of +4. The best move changes.</p>
        <div className="rare-buttons">{[12,14].map(n=><a target="_blank" rel="noopener" key={n} href={play('Tens vs 6 · RC +'+n)}>Practice +{n} ↗</a>)}</div>
      </section>
    </div>
    <section className="sl-block"><h2>What the opening comparison established</h2><p>Across {data.checked} distinct opening states, Phases 4.1 and 4.2 chose the same move and assigned identical split values by integer comparison. The resplit option above measures a change in table rules. Both solvers already allowed resplits.</p></section>
  </>
}

function Hard(){
  const [which,setWhich]=useState<'indexGain'|'basicGain'>('indexGain')
  const rows=[...data.hardRows].sort((a,b)=>b[which]-a[which])
  const m=which==='indexGain'?data.hard.indexEV:data.hard.basicEV
  return <>
    <section className="sl-block">
      <div className="sl-line"><h2>Recursive play on hard totals</h2>
      <label>Compare with<select value={which} onChange={e=>setWhich(e.target.value==='basicGain'?'basicGain':'indexGain')}><option value="indexGain">Conventional Hi-Lo</option><option value="basicGain">Basic strategy</option></select></label></div>
      <p>We sampled 128 openings in each of 15 groups. The recursive coach and the index chart chose different opening moves in {rows.reduce((a,r)=>a+r.changed,0)} of 1,920 samples. Each policy plays out the hand using its own continuation rules.</p>
      <div className="rare-note">Weighting by the frequency of these openings gives <b>{usd(m.mean*10000,3)} per 1,000 reference rounds</b> at $10 per bet. Approximate 95% sampling interval {usd((m.mean-m.margin)*10000,3)} to {usd((m.mean+m.margin)*10000,3)}. This is a model estimate for the listed hands only.</div>
      <div className="sl-scroll"><table><thead><tr><th>Player vs dealer</th><th>Observed</th><th>Changes vs index</th><th>Mean gain per $10 hand</th></tr></thead><tbody>
        {rows.map(v=><tr key={v.id}><td>{v.total} vs {v.up===1?'A':v.up}</td><td>{count(v.population)}</td><td>{v.changed} / 128</td><td><span className="sl-meter"><i style={{background:'#237056',width:100*v[which]/rows[0][which]+'%'}}/></span>{cents(v[which])}</td></tr>)}
      </tbody></table></div>
      <p>A gain can occur even when the first move agrees, because later decisions change after a draw. All hands were non-pairs without aces, after any dealer blackjack was excluded.</p>
    </section>
  </>
}

function Sampling(){
  const {freq,power,tens}=data
  return <>
    <section className="sl-block"><h2>How often do the opportunities arise?</h2>
      <p>{count(data.shoes)} independent shoes · {count(data.N)} rounds under basic play · Six decks, 75% cut, S17, double after split, four hands, no insurance or surrender.</p>
      <div className="sl-scroll"><table><thead><tr><th>Opening event</th><th>Occurrences</th><th>Per million</th><th>95% interval per million</th></tr></thead><tbody>
        {[freq.hands,freq.band,freq.index,freq.extreme].map((v,i)=><tr key={i}><td>{['Tens vs 5 or 6','Sampled band','Index says split','True count ≥ +8'][i]}</td><td>{count(v.n)}</td><td>{(1e6*v.p).toFixed(1)}</td><td>{(1e6*(v.p-v.margin)).toFixed(1)}–{(1e6*(v.p+v.margin)).toFixed(1)}</td></tr>)}
      </tbody></table></div>
      <p>The four events overlap. The index starts at +5 against 5 or +4 against 6. The sampled band starts one count lower. Intervals use 1,000 batches of 1,000 shoes.</p>
    </section>
    <div className="sl-plots">
      <section className="sl-block"><h2>Why sample rare counts?</h2>
        <p>We took 64 examples per group and weighted each group by its observed size. Within this band, changing only the opening index decision and using joint play thereafter added an estimated <b>{usd(1e7*tens.gain.mean)} per million reference rounds</b> for $10 bets.</p>
        <p>Approximate 95% interval {usd(1e7*(tens.gain.mean-tens.gain.margin))} to {usd(1e7*(tens.gain.mean+tens.gain.margin))}. This excludes untested counts and holds the reference ledger fixed.</p>
      </section>
      <section className="sl-block"><h2>Power for the two-12s test</h2>
        <p>Matching dealer outcomes across the two choices reduced variance by <b>{percent(power.reduction,1)}</b>. At 80% power and a two-sided 5% test, the estimated requirement was {count(power.paired)} pairs versus {count(power.independent)} independent trials per arm.</p>
        <p>The simulation sampled unseen ranks conditional on the public count. The second hand could use only the first draw. This experiment starts after the deliberate split and measures a single decision.</p>
      </section>
    </div>
    <section className="sl-block"><h2>Eight sampling groups</h2>
      <div className="sl-scroll"><table><thead><tr><th>Dealer</th><th>Truncated count</th><th>Observed</th><th>Joint splits</th><th>Changes vs index</th></tr></thead><tbody>
        {[...data.bands].sort((a,b)=>a.up-b.up||['below','index','above','extreme'].indexOf(a.band)-['below','index','above','extreme'].indexOf(b.band)).map(v=><tr key={v.up+v.band}><td>{v.up}</td><td>{v.band==='below'?signed(9-v.up):v.band==='index'?signed(10-v.up):v.band==='above'?signed(11-v.up)+' to +7':'+8 or more'}</td><td>{count(v.pop)}</td><td>{v.split} / 64</td><td>{v.changed} / 64</td></tr>)}
      </tbody></table></div>
      <p>Estimates combine exact conditional returns with empirical frequencies. They describe selected decisions under the coach’s information model. They do not forecast session profit or establish universal optimality.</p>
    </section>
  </>
}

export function RareLab({back,close}:{back:()=>void;close?:()=>void}){
  const [tab,setTab]=useState(0)
  return <div className="sl rare">
    <header><div className="sl-wrap sl-line"><div><small>HOUSE 21　 /　 PHASE 08</small><h1>Rare decisions</h1></div>
      <div className="sl-line"><button onClick={back}>Session lab</button><button onClick={download}>Tens grid CSV ↓</button>{close&&<button onClick={close}>Back to table ×</button>}</div>
    </div></header>
    <div className="sl-wrap"><div className="rare-nav">{titles.map((s,i)=><button key={s} aria-pressed={tab===i} onClick={()=>setTab(i)}>{s}</button>)}</div>
      {tab===0?<Waiting/>:tab===1?<Tens/>:tab===2?<Hard/>:<Sampling/>}
    </div>
  </div>
}
