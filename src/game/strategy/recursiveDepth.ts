import { splitFractions } from './verifiedSplits'
import { gainBound } from './gainBound'
import { dealerPaths, historyCounter, type Choice } from './depthEV'
import { canDoubleTotal } from '../casinoRules'
import type { PublicGameState } from './types'

type Rules = PublicGameState['rules']
export type RecursiveQuery = {
  rules: Rules
  left: number
  running: number
  up: number
  // Include all player ranks seen this round, including finished hands.
  cards: number[][]
  active: number
  spare: number
  choices: Choice[]
}
type Hand = {low:number; ace:boolean; two:boolean; pair:boolean}
const hand = (cards:number[]):Hand => ({
  low:cards.reduce((a,b)=>a+b,0), ace:cards.includes(1), two:cards.length===2,
  pair:cards.length===2 && cards.every(x=>x===10),
})
const score = (h:Hand) => h.low + (h.ace && h.low<=11 ? 10 : 0)
const after = (h:Hand,x:number):Hand => ({low:h.low+x,ace:h.ace||x===1,two:false,pair:false})
const encode = (h:Hand) => h.low + 64*(+h.ace+2*(+h.two+2*+h.pair))
const category = (x:number) => x===1||x===10 ? 1 : x>=7 ? 128 : 16384
const max = (a:bigint,b:bigint) => a>b ? a:b
class Limit extends Error {}
class TooShort extends Error {}

// All action values are signed integer path sums, in units of one main bet
// until the root. One denominator covers every possible path length. The
// maximum is taken inside each public information state, never per hole.
export function optimizeCount(q: RecursiveQuery, budget=Infinity, useTable=false, useBounds=true) {
  const {rules,up,cards,active,left,choices}=q
  const decks=rules.deckCount
  const shown=[up,...cards.flat()]
  const n=left+1
  if(!Number.isInteger(q.running)||!Number.isInteger(left)||n<2||
     n+shown.length>52*decks||!cards[active]||!choices.length||
     shown.some(x=>!Number.isInteger(x)||x<1||x>10))return null
  const counts=Array.from({length:11},(_,x)=>x===0?0:decks*(x===10?16:4))
  for(const x of shown)if(--counts[x]<0)return null
  const ban=up===1 ? 10 : up===10 ? 1 : 0
  const multiple=choices.includes('split')||cards.length-active>1
  // The hard-total bounds apply only to the two Phase 4 pair deviations.
  if(!Number.isInteger(q.spare)||q.spare<0||active<0||cards.length>rules.maxSplitHands||
      (multiple&&(![5,6].includes(up)||cards.some(c=>c.length<2||c[0]!==10)))||
      (choices.includes('split')&&(!hand(cards[active]).pair||!q.spare||cards.length>=rules.maxSplitHands))||
      (choices.includes('double')&&!q.spare))return null
  const horizon=Math.min(n,multiple?64:32)
  const counter=historyCounter({decks,left,running:q.running},shown,horizon)
  const history=(k:number)=>counter(k%128,(k>>7)%128,k>>14)
  const dealer=dealerPaths(up,rules.hitSoft17).map(d=>({
    ...d,code:d.cards.reduce((s,x)=>s+category(x),0),
    repeat:d.cards.map((x,i)=>i-d.cards.indexOf(x)),
  }))
  // Cache coefficients by the three tag multiplicities, and multiply the
  // small rank factors in safe integer blocks before promoting to BigInt.
  const coefficients=new Map<number,bigint[]>()
  function distribution(){
    let coeff=coefficients.get(key)
    if(!coeff){
      coeff=dealer.map(d=>draws+d.cards.length>horizon ? 0n : history(key+d.code)*BigInt(d.orders))
      coefficients.set(key,coeff)
    }
    const probs=Array<bigint>(6).fill(0n)
    for(let i=0;i<dealer.length;i++){
      const d=dealer[i]
      let scale=coeff[i],prod=1
      for(let j=0;j<d.cards.length;j++){
        // A shoe has at most 128 tens. Every product stays below 2^53.
        if(prod>=2**46){scale*=BigInt(prod);prod=1}
        prod*=counts[d.cards[j]]-d.repeat[j]
      }
      if(prod)probs[d.total-16]+=scale*BigInt(prod)
    }
    return probs
  }
  const longest=Math.max(...dealer.map(d=>d.cards.length))
  const digits=counts.map((_,x)=>32**(x-1))
  const removed=counts.map(()=>0)
  let id=0,key=0,draws=0,wide=0
  const signature=()=>wide?removed.join(','):id
  function take(x:number){
    draws++;counts[x]--;key+=category(x);id+=digits[x]
    if(++removed[x]===32)wide++
  }
  function undo(x:number){
    draws--;counts[x]++;key-=category(x);id-=digits[x]
    if(removed[x]--===32)wide--
  }
  // History mass conditions the unobserved discards on their total tag.
  // Subtract paths with the forbidden hole after a negative peek.
  function mass(k=key,forbidden=counts[ban]){
    return history(k)-(forbidden?BigInt(forbidden)*history(k+1):0n)
  }
  const base=mass()
  if(base<=0n)return null
  const dealers=new Map<string|number,bigint[]>()
  const singles=new Map<string,bigint>()
  const memo=new Map<string,bigint>()
  let work=0,pruned=0
  let cached=false
  function check(){
    if(++work>budget)throw new Limit()
    // Bound retained memory in long, low-count searches. Evicting values
    // can cost time but never substitutes an estimate for a decision.
    if(dealers.size>=120000)dealers.clear()
    if(memo.size>=350000)memo.clear()
    if(singles.size>=120000)singles.clear()
    if(delta.size>=100000)delta.clear()
  }
  // A stand can be booked immediately. Future player draws are from an
  // exchangeable suffix and do not change its present expected payoff.
  function stand(t:number,m:bigint){
    if(t>21)return -m
    const k=signature()
    let pay=dealers.get(k)
    if(!pay){
      check()
      if(draws+longest>horizon){
        // Long dealer paths can require aces that the player already used.
        // Prove that even the smallest available cards reach hard 17.
        let left=horizon-draws,low=up
        for(let x=1;x<=10&&left>0;x++){
          const n=Math.min(counts[x],left)
          low+=x*n
          left-=n
        }
        if(low<17)throw new TooShort()
      }
      const probs=distribution()
      pay=[m-2n*probs.reduce((a,b)=>a+b,0n)]
      for(let i=1;i<=5;i++)pay.push(pay[i-1]+probs[i-1]+probs[i])
      dealers.set(k,pay)
    }
    return pay[Math.max(0,t-16)]
  }
  function draw(f:(x:number,m:bigint)=>bigint){
    if(draws>=horizon-1)throw new TooShort()
    let sum=0n
    for(let x=1;x<=10;x++)if(counts[x]){
      const ways=BigInt(counts[x])
      take(x)
      const m=mass()
      if(m>0n)sum+=ways*f(x,m)
      undo(x)
    }
    return sum
  }
  // Even if all non-busting draws won, hitting may fail to beat standing.
  // Apply this bound only to the last hand, with no remaining two-card rights.
  function hitUpper(low:number,m:bigint){
    if(low<12)return m
    let safe=0n
    for(let x=1;x<=21-low;x++)if(counts[x]){
      safe+=BigInt(counts[x])*mass(key+category(x),counts[ban]-Number(x===ban))
    }
    return 2n*safe-m
  }
  function finish(h:Hand,m:bigint):bigint{
    const t=score(h)
    if(t>21)return -m
    const k=signature()+'|'+encode(h)
    const prev=singles.get(k)
    if(prev!==undefined)return prev
    let value=stand(t,m)
    if(t<21 && hitUpper(h.low,m)>value)
      value=max(value,draw((x,w)=>finish(after(h,x),w)))
    singles.set(k,value)
    return value
  }
  const branches:{rank:number;total:number;probability:number;move:string;running:number;left:number;ev:number}[]=[]
  const rows:{action:Choice;weight:bigint;ev:number}[]=[]
  const open=cards.slice(active).map(hand)
  const maySplit=choices.includes('split')||(q.spare>0&&cards.length<rules.maxSplitHands&&open.slice(1).some(h=>h.pair))
  const easy=!maySplit&&open.reduce((s,h)=>s+Math.max(0,21-score(h)),0)<=14
  const bound=multiple && useBounds && !easy ? gainBound([...counts],up,rules.hitSoft17,history,horizon) : null
  // Book standing on every pending hand as a baseline. G is the optimal
  // additional payoff beyond that baseline. Each observation is retained.
  const delta=new Map<number|string,bigint[]>()
  function change(t:number,m:bigint){
    const k=signature()
    let table=delta.get(k)
    if(!table){table=[];delta.set(k,table)}
    if(table[t]!==undefined)return table[t]
    const single=draw((x,w)=>stand(t+x,w))
    table[t]=single-stand(t,m)
    return table[t]
  }
  // Request the immediate move only for the ten rows of the hit preview.
  // Re-evaluate that node if its value alone has already been cached.
  let preview:Choice='stand'
  function gain(queue:Hand[],funds:number,room:number,m:bigint,report=false):bigint{
    if(report)preview='stand'
    if(!queue.length)return 0n
    const [h,...rest]=queue
    const t=score(h)
    if(t>=21)return gain(rest,funds,room,m,report)
    if(!funds||!queue.some(v=>v.pair))room=0
    funds=Math.min(funds,room*2+queue.length)
    const idx=signature()+'|'+queue.map(encode).join('.')+'|'+funds+'|'+room
    const old=report?undefined:memo.get(idx)
    if(old!==undefined)return old
    check()
    const mask=room?rest.reduce((s,v,i)=>s+(+v.pair<<i),0):0
    const free=bound ? bound.bound(key,queue.length,mask,room)[h.pair?10:t-12]:null
    if(free===0n){pruned++;return 0n}
    let best=gain(rest,funds,room,m)
    function consider(a:Choice,v:bigint){
      if(v>best){
        best=v
        if(report)preview=a
      }
    }
    const dbl=h.two&&funds>0&&rules.doubleAfterSplit&&canDoubleTotal(rules.doubleRule,t,false)
    if(h.pair&&room>0&&funds>0){
      consider('split',split(rest,funds,room,m))
    }
    if(!rest.length){
      const s=stand(t,m)
      const upper=hitUpper(t,m)
      if(upper>s+best)consider('hit',finish(h,m)-s)
      if(dbl&&2n*upper>s+best)consider('double',2n*change(t,m)+s)
    }else if(free===null || free>best){
      const h0=change(t,m)
      const d0=dbl?2n*h0+stand(t,m):0n
      if(bound){
        const hi=draw((x)=>{
          const extra=t+x<21?bound.bound(key,queue.length,mask,mask?room:0)[t+x-12]:bound.bound(key,rest.length,mask>>1,mask?room:0)[mask&1?10:9]
          return extra
        })
        if(h0+hi<=best&&(!dbl||d0+hi<=best)){pruned++;memo.set(idx,best);return best}
      }
      const hit=draw((x,w)=>gain(t+x>=21?rest:[after(h,x),...rest],funds,room,w))
      consider('hit',h0+hit)
      if(dbl && d0+hit>best)consider('double',d0+draw((_,w)=>gain(rest,funds-1,room,w)))
    }
    memo.set(idx,best)
    return best
  }
  function split(rest:Hand[],funds:number,room:number,m:bigint){
    const direct=2n*draw((x,w)=>stand(x===1?21:10+x,w))-stand(20,m)
    return direct+draw(x=>draw((y,w)=>gain([hand([10,x]),...rest,hand([10,y])],funds-1,room-1,w)))
  }
  function run(){
    const queue=open
    const [h,...rest]=queue
    const funds=q.spare,room=rules.maxSplitHands-cards.length
    const baseline=queue.reduce((s,v)=>s+stand(score(v),base),0n)
    const add=(action:Choice,value:bigint)=>rows.push({action,weight:2n*value,ev:Number(value)/Number(base)})
    const waiting=baseline-stand(score(h),base)
    add('stand',baseline+gain(rest,funds,room,base))
    if(choices.includes('split')){
      const fraction=useTable&&cards.length===1&&!rules.hitSoft17&&
        rules.doubleAfterSplit&&rules.doubleRule==='any'&&room===3&&funds>=7
        ? splitFractions[[decks,up,left,q.running].join('/')] : undefined
      if(fraction && (fraction[0]*base)%fraction[1]===0n){
        cached=true
        add('split',fraction[0]*base/fraction[1])
      }else add('split',baseline+split(rest,funds,room,base))
    }
    if(choices.includes('double'))add('double',waiting+draw((x,w)=>2n*stand(score(after(h,x)),w)+gain(rest,funds-1,room,w)))
    if(choices.includes('hit'))add('hit',waiting+draw((x,w)=>{
      const next=after(h,x),total=score(next)
      const value=rest.length ? stand(total,w)+gain([next,...rest],funds,room,w,true) : finish(next,w)
      const offset=total<21?0:rest.findIndex(v=>score(v)<21)+1
      const move=rest.length ? (total>=21&&!offset?'Done':'#'+(active+offset+1)+' '+preview) : total>21?'Bust':total===21?'21':value===stand(total,w)?'Stand':'Hit'
      const running=q.running+(x===10||x===1?-1:x<=6?1:0)
      const waitingMass=rest.reduce((s,v)=>s+stand(score(v),w),0n)
      branches.push({rank:x,total,move,running,left:left-1,probability:Number(BigInt(counts[x]+1)*w)/Number(base),ev:Number(value+waitingMass)/Number(w)})
      return value
    }))
    if(choices.includes('surrender'))rows.push({action:'surrender',weight:-base,ev:-.5})
  }
  try{
    run()
  }catch(err){
    if(err instanceof TooShort||err instanceof Limit)return null
    throw err
  }
  if(rows.length!==choices.length||rows.some(r=>!choices.includes(r.action)))return null
  rows.sort((a,b)=>a.weight>b.weight?-1:a.weight<b.weight?1:0)
  return {rows,mass:base,limited:false,cached,states:dealers.size,work,pruned,branches}
}
