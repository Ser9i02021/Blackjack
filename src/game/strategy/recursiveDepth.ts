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
export function optimizeCount(q: RecursiveQuery, budget=q.rules.maxSplitHands===2 ? 150000 : 4000) {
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
      coeff=dealer.map(d=>history(key+d.code)*BigInt(d.orders))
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
  let limited=false,work=0
  function check(){
    if(++work>budget)throw new Limit()
  }
  // A stand can be booked immediately. Future player draws are from an
  // exchangeable suffix and do not change its present expected payoff.
  function stand(t:number,m:bigint){
    if(t>21)return -m
    const k=signature()
    let pay=dealers.get(k)
    if(!pay){
      check()
      if(draws+longest>horizon)throw new TooShort()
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
  function play(queue:Hand[],funds:number,room:number,m:bigint,root=false):bigint{
    if(!queue.length)return 0n
    const [h,...rest]=queue
    const t=score(h)
    const k=signature()+'|'+queue.map(encode).join('.')+'|'+funds+'|'+room
    const old=memo.get(k)
    if(old!==undefined&&!root)return old
    check()
    const later=(spent=0)=>play(rest,funds-spent,room,m)
    let best=-100n*m
    function record(action:Choice,value:bigint){
      if(root)rows.push({action,weight:2n*value,ev:Number(value)/Number(base)})
      best=max(best,value)
    }
    const future=later()
    const s=stand(t,m)
    record('stand',s+future)
    if(t<21){
      const dbl=h.two&&funds>0&&(root?choices.includes('double'):rules.doubleAfterSplit)&&
        canDoubleTotal(rules.doubleRule,t,t!==h.low)
      if(!rest.length||limited){
        const upper=hitUpper(h.low,m)
        if(root||upper>s)record('hit',draw((x,w)=>{
          const next=after(h,x)
          const value=finish(next,w)
          if(root&&!rest.length){
            const total=score(next)
            const move=total>21?'Bust':total===21?'21':value===stand(total,w)?'Stand':'Hit'
            const running=q.running+(x===10||x===1?-1:x<=6?1:0)
            branches.push({rank:x,total,move,running,left:left-1,probability:Number(BigInt(counts[x]+1)*w)/Number(base),ev:Number(value)/Number(w)})
          }
          return value
        })+future)
        if(dbl&&(root||2n*upper>s))
          record('double',2n*draw((x,w)=>stand(score(after(h,x)),w))+later(1))
      }else{
        record('hit',draw((x,w)=>play([after(h,x),...rest],funds,room,w)))
        if(dbl)record('double',draw((x,w)=>2n*stand(score(after(h,x)),w)+play(rest,funds-1,room,w)))
      }
      if(h.pair&&room>0&&funds>0&&(!root||choices.includes('split'))){
        record('split',draw(x=>draw((y,w)=>play([hand([10,x]),...rest,hand([10,y])],funds-1,room-1,w))))
      }
    }
    if(root&&choices.includes('surrender'))rows.push({action:'surrender',weight:-base,ev:-.5})
    memo.set(k,best)
    return best
  }
  const run=()=>play(cards.slice(active).map(hand),q.spare,rules.maxSplitHands-cards.length,base,true)
  try{
    try{run()}catch(err){
      if(!multiple||(!(err instanceof Limit)&&!(err instanceof TooShort)))throw err
      // A feasible restricted policy. Resplits, both visible draws and shared
      // funds still enter the tree. Future hands ignore intervening hits and
      // doubles on previous hands. Recompute every root move consistently.
      limited=true
      budget=300000;work=0
      for(let x=1;x<=10;x++)counts[x]+=removed[x]
      removed.fill(0)
      id=key=draws=wide=0
      memo.clear()
      rows.length=0;branches.length=0
      run()
    }
  }catch(err){
    if(err instanceof TooShort||err instanceof Limit)return null
    throw err
  }
  if(rows.length!==choices.length||rows.some(r=>!choices.includes(r.action)))return null
  rows.sort((a,b)=>a.weight>b.weight?-1:a.weight<b.weight?1:0)
  return {rows,mass:base,limited,states:dealers.size,branches}
}
