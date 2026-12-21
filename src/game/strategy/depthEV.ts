// A shuffled shoe viewed at a fixed depth. The only information about
// previous cards is their total Hi-Lo tag. The three opening ranks are known.
// No access to a game's shuffled cards, hole card, or prior rank histogram.
export type Choice = 'hit' | 'stand' | 'double' | 'surrender' | 'split' | 'insure' | 'decline-insurance'
export type DepthQuery = {
  decks: number; hitSoft17: boolean; left: number; running: number
  a: number; b: number; up: number; choices: Choice[]
}
type Term = { high: number; middle: number; low: number; weight: bigint }
type Paths = Map<number, Term>
const ranks = [1,2,3,4,5,6,7,8,9,10]
const high = (x: number) => x === 1 || x === 10
const tag = (x: number) => high(x) ? -1 : x <= 6 ? 1 : 0
const group = (x: number) => high(x) ? 1 : x <= 6 ? 1024 : 32
const chooseCache = new Map<number,bigint>()
function choose(n: number, k: number) {
  if (k<0 || k>n) return 0n
  k=Math.min(k,n-k)
  const id=512*n+k
  const old=chooseCache.get(id)
  if (old!==undefined) return old
  let ways=1n
  for(let i=1;i<=k;i++) ways=ways*BigInt(n-i+1)/BigInt(i)
  chooseCache.set(id,ways)
  return ways
}

// For the same ordered future prefix all past histories with the same
// high/middle/low totals have identical weight. The extra factors pad
// different prefix lengths to a common denominator (N falling horizon).
export function historyCounter(q: Pick<DepthQuery,'decks'|'left'|'running'>,
  shown:number[], horizon=24) {
  const n=q.left+1, prior=52*q.decks-shown.length-n
  const H=20*q.decks-shown.filter(high).length
  const L=20*q.decks-shown.filter(x=>tag(x)===1).length
  const M=52*q.decks-shown.length-H-L
  const delta=q.running-shown.reduce((s,x)=>s+tag(x),0)
  const pad=[1n]
  for(let j=1;j<=horizon;j++)pad.push(pad[j-1]*BigInt(n-horizon+j))
  const memo=new Map<number,bigint>()
  return (h:number,m:number,l:number) => {
    const key=h+128*m+16384*l
    const cached=memo.get(key)
    if (cached!==undefined) return cached
    let sum=0n
    const start=Math.max(0,-delta,Math.ceil((prior-delta-M+m)/2))
    const end=Math.min(H-h,L-l-delta,Math.floor((prior-delta)/2))
    for(let i=start;i<=end;i++){
      sum+=choose(H-h,i)*choose(L-l,i+delta)*choose(M-m,prior-2*i-delta)
    }
    const value=sum*pad[horizon-h-m-l]
    memo.set(key,value)
    return value
  }
}

type DealerPath = { cards:number[]; total:number; orders:number; key:number }
const dealerCache = new Map<number,DealerPath[]>()
export function dealerPaths(up:number,h17:boolean) {
  const id=up+16*Number(h17)
  const old=dealerCache.get(id)
  if(old) return old
  const paths=new Map<string,DealerPath>()
  const cards:number[]=[]
  function visit(low:number, ace:boolean, key:number) {
    const soft=ace && low<=11
    const total=low+(soft?10:0)
    if(total>21)return
    if(total>17 || (total===17 && !(soft && h17))) {
      const sorted=[...cards].sort((a,b)=>a-b)
      const k=sorted.join(',')
      const path=paths.get(k)
      if(path) path.orders++
      else paths.set(k,{cards:sorted,total,orders:1,key})
      return
    }
    for (const x of ranks) {
      if(!cards.length && ((up===1 && x===10)||(up===10 && x===1)))continue
      cards.push(x)
      visit(low+x,ace||x===1,key+group(x))
      cards.pop()
    }
  }
  visit(up,up===1,0)
  const result=[...paths.values()]
  dealerCache.set(id,result)
  return result
}

function add(paths:Paths,key:number,weight:bigint) {
  const row=paths.get(key)
  if(row) row.weight+=weight
  else paths.set(key,{high:key%32,middle:(key>>5)%32,low:key>>10,weight})
}
const pathCache = new Map<string,Map<Choice,Paths>>()
function build(q: DepthQuery) {
  const {decks,a,b,up,hitSoft17}=q
  const cacheKey=[decks,a,b,up,+hitSoft17,q.choices.join('.')].join('/')
  const cached=pathCache.get(cacheKey)
  if(cached)return cached
  const counts=[0,...ranks.map(x=>decks*(x===10?16:4))]
  for(const x of [a,b,up]) counts[x]--
  const c=counts.map(BigInt)
  const n=52*decks-3
  const ban=up===1 ? 10 : up===10 ? 1 : 0
  // Count all eligible holes. For non-bust hands subtract one unit for
  // each push and two for each dealer win. Dealer bust pays even money.
  function settle(paths:Paths,t:number,key:number,mass:bigint,draws:number) {
    const net=t>21 ? -mass : mass
    add(paths,key+1,net*(c[1]+c[10]-c[ban]))
    add(paths,key+32,net*(c[7]+c[8]+c[9]))
    add(paths,key+1024,net*BigInt(n-draws-Number(c[1]+c[10]+c[7]+c[8]+c[9])))
    if(t>21)return
    for(const d of dealerPaths(up,hitSoft17)){
      if(d.total<t)continue
      let ways=mass*BigInt(d.orders*(d.total===t?1:2))
      for(const x of d.cards){ways*=c[x];c[x]--}
      for(const x of d.cards)c[x]++
      if(ways)add(paths,key+d.key,-ways)
    }
  }
  function hit(paths:Paths,low:number,ace:boolean,key:number,mass:bigint,draws:number) {
    for(const x of ranks)if(c[x]>0n){
      const l=low+x, soft=(ace||x===1)&&l<=11, t=l+(soft?10:0)
      const weight=mass*c[x]
      c[x]--
      // After the forced first move, play hard totals by the basic chart.
      // Every soft hand reachable from these hard 9..16 starts is 20 or 21.
      if(t<(up>=2&&up<=6 ? (up<4?13:12) : 17))hit(paths,l,soft,key+group(x),weight,draws+1)
      else settle(paths,t,key+group(x),weight,draws+1)
      c[x]++
    }
  }
  const all=new Map<Choice,Paths>()
  for(const action of q.choices) {
    const paths: Paths=new Map()
    if(action==='stand')settle(paths,a+b,0,1n,0)
    if(action==='hit')hit(paths,a+b,false,0,1n,0)
    if(action==='double'||action==='split') {
      // Split tens against 5/6 always stand after their one draw under
      // the continuation chart. Linearity gives twice the marginal EV.
      for(const x of ranks)if(c[x]>0n){
        const low=(action==='split'?10:a+b)+x
        const t=low+(x===1 && low<=11 ? 10:0)
        const mass=c[x]*2n
        c[x]--
        settle(paths,t,group(x),mass,1)
        c[x]++
      }
    }
    all.set(action,paths)
  }
  if(pathCache.size>=128)pathCache.clear()
  pathCache.set(cacheKey,all)
  return all
}

// Integer weights are in half-wager units (including insurance and
// surrender). Only the displayed EVs are converted to floating point.
export function scoreDepth(q:DepthQuery) {
  const n=q.left+1
  const insurance=q.choices.includes('insure')
  if(!Number.isInteger(q.running)||!Number.isInteger(n)||n<(insurance?1:24)||n>52*q.decks-3||!q.choices.length)return null
  if(insurance&&(q.up!==1||q.choices.some(x=>x!=='insure'&&x!=='decline-insurance')))return null
  // Insurance observes just the unknown hole. No dealer continuation is needed.
  const history=historyCounter(q,[q.a,q.b,q.up],insurance?1:24)
  const ten=16*q.decks-[q.a,q.b,q.up].filter(x=>x===10).length
  const aces=4*q.decks-[q.a,q.b,q.up].filter(x=>x===1).length
  const forbidden=insurance ? 0 : q.up===1 ? ten : q.up===10 ? aces : 0
  const mass=history(0,0,0)-BigInt(forbidden)*history(1,0,0)
  if(mass<=0n)return null
  const paths=insurance?null:build(q)
  const rows=q.choices.map(action=>{
    let weight=0n
    if(action==='surrender')weight=-mass
    else if(action==='insure')weight=3n*BigInt(ten)*history(1,0,0)-mass
    else if(paths)for(const t of paths.get(action)!.values())weight+=2n*t.weight*history(t.high,t.middle,t.low)
    return {action, weight, ev:Number(weight)/Number(2n*mass)}
  })
  rows.sort((a,b)=>a.weight>b.weight?-1:a.weight<b.weight?1:Number(a.action==='insure')-Number(b.action==='insure'))
  return { mass, rows }
}
