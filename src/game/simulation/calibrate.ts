import { standardRules } from '../casinoRules'
import { shuffleAt } from '../shoe'
import { benchmark } from '../strategy/countBenchmark'
import { fraction, hiLo, positive, progression, score, settings, signal, stake, type Calibration, type Input, type Output, type Score, type Signal } from '../strategy/hybrid'
import { buildRound, simulateOpening } from './opening'
import { stream } from './session'
import { calibratedFractions } from './sessionChart'

const tag=(r:number)=>r===1||r===10?-1:r<=6?1:0
const group=(tc:number)=>Math.max(0,Math.min(6,tc+1))
export function calibrate(q:Input,initial:Signal,pathsOverride?:number):Calibration {
  const {pool,limits,plan}=q
  const shoe=pool.shoe,rules=shoe.casino??standardRules,c=settings(limits)
  const rounds=plan.rounds-plan.done
  const paths=pathsOverride??Math.min(12000,Math.max(128,Math.floor(380000/rounds)))
  if(rounds<1||c.bank<c.min)throw Error('No funded rounds')
  const size=shoe.deckCount*52,cut=shuffleAt(shoe),play=buildRound(pool)
  const full=Uint8Array.from({length:size},(_,i)=>Math.min(10,1+Math.floor(i/(size/13))))
  const start=Uint8Array.from(pool.counts.flatMap((n,i)=>Array(n).fill(i+1)))
  const cards=new Uint8Array(size)
  const bounds=Float64Array.from({length:size+1},(_,i)=>i?4294967296-4294967296%i:0)
  let random=stream(1993,0),left=0,rc=0
  function load(source:Uint8Array,count:number){
    cards.set(source);left=source.length;rc=count
  }
  function draw(){
    if(left<=0)throw new RangeError('Short shoe')
    let x=random()
    while(x>=bounds[left])x=random()
    const j=x%left,v=cards[j]
    cards[j]=cards[--left];rc+=tag(v)
    return v
  }
  // Future shoes use pre-deal Hi-Lo bands. Refit on rule changes, independent of evaluation paths.
  const groups:{edge:number,f:number}[]=benchmark[rules.blackjackPayout].map(([edge],i)=>({edge,f:calibratedFractions[rules.blackjackPayout][i]}))
  const standard=shoe.deckCount===6&&shoe.penetration===.75&&!rules.hitSoft17&&!rules.resplitAces&&
    rules.doubleAfterSplit&&rules.maxSplitHands===4&&rules.doubleRule==='any'&&!rules.lateSurrender
  if(!standard && rounds>1){
    const counts=groups.map(()=>new Uint32Array(161))
    for(let j=0;j<1000000;j++){
      if(size-left>=cut)load(full,0)
      const i=group(Math.trunc(52*rc/left))
      counts[i][80+play(draw)]++
    }
    counts.forEach((hist,i)=>{
      const sample=Array.from(hist,(n,k):[number,number]=>[k-80,n]).filter(x=>x[1]>0)
      const n=sample.reduce((s,x)=>s+x[1],0)
      groups[i]={edge:n?sample.reduce((s,[t,w])=>s+t*w,0)/n/10:0,f:n?fraction(sample):0}
    })
  }
  const initialRc=pool.counts.reduce((v,n,i)=>v-tag(i+1)*n,0)
  if(hiLo(pool.counts)!==initial.tc)throw Error('Count mismatch')
  const down=plan.down==='auto'?'watch':plan.down
  const options=plan.up==='auto'?positive:[plan.up]
  const results:Score[]=[]
  for(const up of options){
    let loss=0,growth=0,drop=0,ruin=0,mean=0
    for(let path=0;path<paths;path++){
      random=stream(572701,path)
      let cash=c.bank,peak=cash,dd=0,next=plan.next
      load(start,initialRc)
      for(let j=0;j<rounds&&cash>=c.min;j++){
        if(size-left>=cut)load(full,0)
        const tc=Math.trunc(52*rc/left)
        const band=groups[group(tc)]
        const edge=j?band.edge:initial.edge
        const rule=edge>0?up:down
        if(rule==='watch'){
          // A guest consumes the cards and one unit of time, with no player exposure.
          play(draw)
          continue
        }
        const bet=stake(rule,cash,c,tc,j?band.f:initial.kelly,next,rounds-j)
        const spare=Math.floor(cash/bet)-1
        const net=play(draw,spare)*bet/10
        // Smooth noisy dollar returns with conditional EV in fully funded rounds.
        mean+=spare>=7?edge*bet:net
        cash+=net
        if(cash<0||!Number.isSafeInteger(cash))throw Error('Settlement')
        next=!progression(rule)||net>0?c.min:net<0?2*bet:bet
        if(next>cash||next>c.max)next=c.min
        peak=Math.max(peak,cash);dd=Math.max(dd,1-cash/peak)
      }
      loss+=Math.max(0,c.bank-cash);growth+=Math.log(Math.max(1,cash)/c.bank)
      drop+=dd;ruin+=Number(cash<c.min)
    }
    results.push({up,down,mean:mean/paths,loss:loss/paths,growth:growth/paths,drop:drop/paths,ruin:ruin/paths})
  }
  results.sort((a,b)=>score(b,plan.profile)-score(a,plan.profile))
  return {choice:results[0],results,paths,rounds}
}
export function evaluate(q:Input):Output {
  const sample=simulateOpening(q.pool)
  const s=signal(sample,q.pool)
  if(q.previous)return {signal:s,check:sample.check,calibration:q.previous}
  try{return {signal:s,check:sample.check,calibration:calibrate(q,s)}}catch{return {signal:s,check:sample.check,calibration:null}}
}
