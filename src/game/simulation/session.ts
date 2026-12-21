import type { Payout } from '../casinoRules'
import { calibratedFractions,sessionChart } from './sessionChart'

export const policies=['Flat','Fixed fraction','1–4 ramp','1–8 ramp','Full Kelly','Half Kelly','Quarter Kelly'] as const
export type SessionConfig={
  start:number; min:number; max:number; percent:number; rounds:number; paths:number
  seed:number; payout:Payout; insurance:'decline'|'index'|'tens'
}
export const defaults:SessionConfig={start:100000,min:1000,max:50000,percent:1,rounds:1000,paths:2000,seed:62026,payout:'3:2',insurance:'decline'}
export function validate(c:SessionConfig){
  const int=(v:number,a:number,b:number)=>Number.isSafeInteger(v)&&v>=a&&v<=b
  if(!int(c.min,1000,50000)||!int(c.max,c.min,50000)||c.min%100||c.max%100||
    !int(c.start,c.min,1e9)||!int(c.rounds,1,10000)||!int(c.paths,2,100000)||
    !int(c.seed,0,4294967295)||!int(c.percent,1,10)||!['3:2','6:5'].includes(c.payout)||
    !['decline','index','tens'].includes(c.insurance))throw new RangeError('Check the bankroll, limits, rounds, paths and seed.')
}

// xoshiro128** with a deterministic state for each independent session.
export function stream(seed:number,index:number){
  function mix(x:number){
    x=Math.imul(x^(x>>>16),0x7feb352d)
    x=Math.imul(x^(x>>>15),0x846ca68b)
    return (x^(x>>>16))>>>0
  }
  const s=mix(seed)^mix(index+1)
  let a=mix(s+1),b=mix(s+2),c=mix(s+3),d=mix(s+4)
  return ()=>{
    const x=Math.imul(b,5),r=Math.imul((x<<7)|(x>>>25),9)>>>0,t=b<<9
    c^=a;d^=b;b^=c;a^=d;c^=t;d=(d<<11)|(d>>>21)
    return r
  }
}
const tag=(x:number)=>x===1||x===10?-1:x<=6?1:0
const total=(low:number,ace:boolean)=>low+(ace&&low<=11?10:0)
const pack=Uint8Array.from({length:312},(_,i)=>Math.min(10,1+Math.floor(i/24)))
const limits=Float64Array.from({length:313},(_,i)=>i?4294967296-(4294967296%i):0)
export function shuffle(cards:Uint8Array,random:()=>number){
  cards.set(pack)
  for(let i=312;i>1;i--){
    let r=random()
    while(r>=limits[i])r=random()
    const j=r%i,x=cards[i-1];cards[i-1]=cards[j];cards[j]=x
  }
}
export function wager(c:SessionConfig,id:number,balance:number,tc:number){
  if(balance<c.min)return 0
  const step=c.payout==='3:2'?2:10
  let desired=c.min,limit=Math.min(balance,c.max)
  if(id===1)desired=Math.floor(balance*c.percent/100)
  if(id>=2){
    limit=Math.min(limit,Math.max(c.min,Math.floor(balance*2/17)))
    if(id===2)desired*=Math.min(4,Math.max(1,tc))
    else if(id===3)desired*=tc<2?1:tc===2?2:tc===3?4:8
    else desired=Math.floor(balance*calibratedFractions[c.payout][Math.min(6,Math.max(0,tc+1))]/(1<<(id-4)))
  }
  return Math.floor(Math.min(limit,Math.max(c.min,desired))/step)*step
}

export type Deal={end:number;net10:number;stake10:number;splits:number;doubles:number;insured:number}
const emptyDeal=():Deal=>({end:0,net10:0,stake10:0,splits:0,doubles:0,insured:0})
// An immutable rank sequence is shared by policy replicas. Caches only
// apply at identical shoe positions when all legal moves can be funded.
export class SessionShoe{
  cards=new Uint8Array(312)
  rc=new Int16Array(313)
  tens=new Int16Array(313)
  cached=Array.from({length:234},emptyDeal)
  private cachedPayout?:SessionConfig['payout']
  private cachedInsurance?:SessionConfig['insurance']
  scratch=emptyDeal()
  private first=new Uint8Array(4)
  private second=new Uint8Array(4)
  private totals=new Uint8Array(4)
  private stakes=new Uint8Array(4)
  reset(random:()=>number){
    shuffle(this.cards,random)
    this.prepare()
  }
  prepare(){
    this.tens[0]=96
    for(let i=0;i<312;i++){
      const x=this.cards[i]
      this.rc[i+1]=this.rc[i]+tag(x)
      this.tens[i+1]=this.tens[i]-Number(x===10)
      if(i<234)this.cached[i].end=0
    }
  }
  play(k:number,c:SessionConfig,balance:number,bet:number):Deal{
    const funded=balance*2>=17*bet
    const out=funded?this.cached[k]:this.scratch
    if(funded && (this.cachedPayout!==c.payout || this.cachedInsurance!==c.insurance)){
      for(const entry of this.cached)entry.end=0
      this.cachedPayout=c.payout
      this.cachedInsurance=c.insurance
    }
    if(funded&&out.end)return out
    const deck=this.cards
    const a=deck[k++],up=deck[k++],b=deck[k++]
    // The insurance decision sees exactly three public cards.
    const buy=up===1&&balance*2>=3*bet&&(
      c.insurance==='tens'?3*this.tens[k]>312-k:
      c.insurance==='index'&&52*this.rc[k]>=3*(311-k))
    const hole=deck[k++]
    const dealerBJ=total(up+hole,up===1||hole===1)===21
    const natural=total(a+b,a===1||b===1)===21
    out.insured=Number(buy);out.splits=out.doubles=0
    out.stake10=buy?15:10
    out.net10=buy?(dealerBJ?10:-5):0
    if(natural||dealerBJ){
      out.net10+=dealerBJ?(natural?0:-10):c.payout==='3:2'?15:12
      out.end=k
      return out
    }
    let spare=Math.floor((balance-(buy?bet/2:0))/bet)-1
    const {first,second,totals,stakes}=this
    first[0]=a;second[0]=b
    let size=1,live=false
    for(let j=0;j<size;j++){
      const x=first[j],y=second[j]
      let p=x+y,ace=x===1||y===1
      const phase=size===1?0:size===4?2:1
      const idx=(((phase*5+Math.min(4,spare))*10+up-1)*10+x-1)*10+y-1
      const act=sessionChart[idx]
      if(act==='P'){
        if(!spare||size>=4||x!==y)throw new Error('Illegal split')
        second[j]=deck[k++];first[size]=y;second[size++]=deck[k++]
        spare--;out.splits++;out.stake10+=10;j--
        continue
      }
      stakes[j]=1
      if(act==='D'){
        if(!spare)throw new Error('Illegal double')
        const z=deck[k++];p+=z;ace||=z===1
        stakes[j]=2;spare--;out.doubles++;out.stake10+=10
      }else if(act==='H'){
        for(;;){
          const z=deck[k++];p+=z;ace||=z===1
          const t=total(p,ace)
          if(ace&&p<=11?t>18||(t===18&&up>=2&&up<=8):t>=(up===1||up>=7?17:up<=3?13:12))break
        }
      }
      totals[j]=total(p,ace);live||=totals[j]<=21
    }
    let d=up+hole,ace=up===1||hole===1
    while(live&&total(d,ace)<17){const z=deck[k++];d+=z;ace||=z===1}
    d=total(d,ace)
    for(let j=0;j<size;j++){
      const t=totals[j]
      out.net10+=10*stakes[j]*(t>21?-1:d>21||t>d?1:t===d?0:-1)
    }
    out.end=k
    return out
  }
}

export type Outcome={
  balance:number; played:number; maxDD:number; reached:boolean; staked:number; opening:number
  insured:number; splits:number; doubles:number; shoes:number; reserveLow:number
}
export type Trace=(shoe:SessionShoe,position:number,bet:number,bankroll:number,deal:Deal,round:number)=>void

// Each policy gets its own position in a common ordered set of shoes.
// A decision forced by limited funds can change all later deal boundaries.
export function sessionRunner(c:SessionConfig,checkpoints:number[]){
  validate(c)
  if(checkpoints.some((x,i)=>!Number.isInteger(x)||x<1||x>(c.rounds)||x<=(checkpoints[i-1]??0))||
    checkpoints.at(-1)!==c.rounds)throw new Error('Invalid session checkpoints')
  const shoes:SessionShoe[]=[]
  return (path:number,record:(id:number,at:number,o:Outcome)=>void,trace?:Trace,only?:number)=>{
    const random=stream(c.seed,path)
    let available=0
    for(let id=only??0;id<=(only??policies.length-1);id++){
      const o:Outcome={balance:c.start,played:0,maxDD:0,reached:false,staked:0,opening:0,
        insured:0,splits:0,doubles:0,shoes:0,reserveLow:0}
      let peak=c.start,pos=234,shoe=shoes[0]
      for(let at=0;at<checkpoints.length;at++){
        while(o.played<checkpoints[at]&&o.balance>=c.min){
          if(pos>=234){
            if(o.shoes>=available){
              shoe=shoes[available]??(shoes[available]=new SessionShoe())
              shoe.reset(random);available++
            }else shoe=shoes[o.shoes]
            o.shoes++;pos=0
          }
          const tc=Math.trunc(52*shoe.rc[pos]/(312-pos))
          const bet=wager(c,id,o.balance,tc)
          const deal=shoe.play(pos,c,o.balance,bet)
          if(trace)trace(shoe,pos,bet,o.balance,deal,o.played)
          if(o.balance*2<17*bet)o.reserveLow++
          o.balance+=bet*deal.net10/10
          if(o.balance<0||!Number.isSafeInteger(o.balance))throw new Error('Invalid settlement')
          o.played++;pos=deal.end
          o.staked+=bet*deal.stake10/10;o.opening+=bet
          o.splits+=deal.splits;o.doubles+=deal.doubles;o.insured+=deal.insured
          peak=Math.max(peak,o.balance)
          if(o.balance>=2*c.start)o.reached=true
          o.maxDD=Math.max(o.maxDD,(peak-o.balance)/peak)
        }
        record(id,at,o)
      }
    }
  }
}

function interval(rate:number,n:number){
  const z=1.959963984540054,d=1+z*z/n,m=(rate+z*z/(2*n))/d
  const w=z*Math.sqrt(rate*(1-rate)/n+z*z/(4*n*n))/d
  return [rate===0?0:m-w,rate===1?1:m+w]
}
const quantile=(values:Float64Array,q:number)=>values[Math.max(0,Math.ceil(q*values.length)-1)]
export function sessionStudy(c:SessionConfig,checkpoints:number[],progress?:(n:number)=>void){
  const run=sessionRunner(c,checkpoints)
  const cells=policies.map(()=>checkpoints.map(()=>({
    final:new Float64Array(c.paths),dd:new Float64Array(c.paths),doubled:0,ruined:0,loss:0,
    rounds:0,opening:0,staked:0,splits:0,doubles:0,insured:0,shoes:0,reserveLow:0
  })))
  let i=0
  function record(id:number,at:number,o:Outcome){
    const s=cells[id][at]
    s.final[i]=o.balance;s.dd[i]=o.maxDD
    s.doubled+=+o.reached;s.ruined+=Number(o.balance<c.min);s.loss+=Number(o.balance<c.start)
    s.rounds+=o.played;s.staked+=o.staked;s.opening+=o.opening
    s.splits+=o.splits;s.doubles+=o.doubles;s.insured+=o.insured;s.shoes+=o.shoes;s.reserveLow+=o.reserveLow
  }
  for(;i<c.paths;i++){
    run(i,record)
    if(progress&&i%Math.max(1,Math.floor(c.paths/100))===0)progress(i)
  }
  const n=c.paths
  return cells.map((line,id)=>line.map((s,at)=>{
    // Use paired differences before sorting any final balances.
    const flat=cells[0][at].final
    let profit=0,ss=0,diff=0,ds=0,drawdown=0
    for(let j=0;j<n;j++){
      const p=s.final[j]-c.start,d=s.final[j]-flat[j]
      profit+=p;ss+=p*p;diff+=d;ds+=d*d;drawdown+=s.dd[j]
    }
    const halfWidth=(sum:number,squares:number)=>1.96*Math.sqrt(Math.max(0,squares-sum*sum/n)/(n*(n-1)))
    const final=s.final.slice().sort(),dd=s.dd.sort()
    const histogram=Array<number>(12).fill(0)
    for(const f of final)histogram[f<c.min?0:Math.min(11,1+Math.floor(f*5/c.start))]++
    return {id,at:checkpoints[at],played:s.rounds,ruined:s.ruined,ruin:s.ruined/n,ruinCI:interval(s.ruined/n,n),
      loss:s.loss/n,lossCI:interval(s.loss/n,n),target:s.doubled/n,targetCI:interval(s.doubled/n,n),
      mean:profit/n,margin:halfWidth(profit,ss),paired:diff/n,pairedMargin:halfWidth(diff,ds),
      p5:quantile(final,.05),median:quantile(final,.5),p95:quantile(final,.95),avgDD:drawdown/n,dd95:quantile(dd,.95),
      meanBet:s.opening/s.rounds,netPerStaked:profit/s.staked,staked:s.staked,opening:s.opening,
      shoes:s.shoes,splits:s.splits,doubles:s.doubles,insured:s.insured,reserveLow:s.reserveLow,histogram}
  }))
}
export type SessionResults=ReturnType<typeof sessionStudy>
