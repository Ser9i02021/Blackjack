import {coach,standardRules,full,ranks,cards,save} from './common.mjs'
import assert from 'node:assert/strict'
const total=(v,ace)=>ace&&v<=11?v+10:v
const noBJ=u=>u===1?10:u===10?1:0
function randomSource(seed) {
  let x=seed>>>0
  function bit(){ x=(x+0x9e3779b9)>>>0;let z=x;z=Math.imul(z^(z>>>16),0x21f0aaad);z=Math.imul(z^(z>>>15),0x735a2d97);return z^(z>>>15) }
  let a=bit(),b=bit(),c=bit(),d=bit()
  return function rand(){ // xoshiro128**
    const q=Math.imul(b,5),z=Math.imul((q<<7)|(q>>>25),9),t=b<<9
    c^=a; d^=b; b^=c; a^=d; c^=t; d=(d<<11)|(d>>>21)
    return (z>>>0)/4294967296
  }
}
function trial(a,u,d,options,units,siblings,seed,N,alternative) {
  const b=a
  const r={...standardRules,deckCount:d,...options}
  const s={stage:'playing',rules:r,dealerUpcard:{rank:ranks[u]}}
  const hand={betCents:1000}
  const ordered=['split',alternative||(siblings.length&&a===1?'stand':'hit')]
  let funds=0
  const labels=['stand','hit','double','split','surrender']
  const codes=ordered.map(m=>labels.indexOf(m))
  assert(codes.every(x=>x>=0))
  const pack=full(d);pack[a]--;pack[b]--;pack[u]--
  for(const q of siblings){pack[a]--;pack[q]--}
  const deck=new Int8Array(cards.flatMap(x=>Array(pack[x]).fill(x)))
  const taken=new Int16Array(deck.length),random=randomSource(seed)
  const L=deck.length,ban=noBJ(u)
  let used=0,pos=1
  function draw(){
    if(pos===used){
      if(used>=L)throw Error('Exhausted shoe')
      const j=used+Math.floor(random()*(L-used))
      taken[used]=j
      const tmp=deck[used];deck[used]=deck[j];deck[j]=tmp
      used++
    }
    return deck[pos++]
  }
  const x=new Int8Array(4), y=new Int8Array(4), scores=new Int8Array(4),stake=new Int8Array(4)
  const cache=new Map()
  function follow(i,h,t,soft,n,start) {
    const split=h>1
    const aces=split&&x[i]===1
    const pair=funds>0&&n===2&&x[i]===y[i]&&h<r.maxSplitHands&&(!aces||r.resplitAces)
    if(aces&&!pair)return 0
    const key=n===2?1000+funds*2000+h*200+x[i]*11+y[i]:t+Number(soft)*32
    if(cache.has(key))return cache.get(key)
    const canDouble=funds>0&&n===2&&!aces&&(!split||r.doubleAfterSplit)&&
      (r.doubleRule==='any'||(!soft&&t<=11&&t>=parseInt(r.doubleRule)))
    const vals=[x[i],y[i],...deck.slice(start,start+n-2)]
    const now={...hand,cards:vals.map((v,j)=>({id:String(j),faceUp:true,rank:ranks[v],suit:'h'})),
      total:t,isSoft:soft,allowDouble:canDouble,allowSplit:pair,allowSurrender:false,fromSplit:split,
      fromAceSplit:aces,hasAces:pair&&aces,splitCount:split?1:0}
    const decision=coach({...s,bankrollCents:funds*1000,hands:Array(h).fill(now),focusedHandIndex:i},now).action
    const code=labels.indexOf(decision)
    assert(code===0||code===1||(code===2&&canDouble)||(code===3&&pair))
    cache.set(key,code)
    return code
  }
  function net(first) {
    if(first===4)return -0.5
    pos=1
    x[0]=a;y[0]=b
    let h=1
    for(const q of siblings){x[h]=a;y[h++]=q}
    funds=units-h
    for(let i=0;i<h;i++){
      let v=x[i]+y[i],ace=x[i]===1||y[i]===1,n=2,start=pos
      stake[i]=1
      let forced=i===0?first:-1
      while(true){
        const t=total(v,ace)
        scores[i]=t
        if(t>=21)break
        const action=forced>=0?forced:follow(i,h,t,t!==v,n,start)
        forced=-1
        if(action===0)break
        if(action===3||action===2)assert(--funds>=0)
        if(action===3){
          x[h]=y[i];y[i]=draw();y[h++]=draw()
          n=2;start=pos;v=x[i]+y[i];ace=x[i]===1||y[i]===1
          continue
        }
        const card=draw()
        n++;v+=card;ace=ace||card===1
        if(action===2){stake[i]=2;scores[i]=total(v,ace);break}
      }
    }
    let low=u+deck[0],ace=u===1||deck[0]===1
    while(total(low,ace)<17||(r.hitSoft17&&low===7&&ace)){
      const card=draw();low+=card;ace=ace||card===1
    }
    const dealer=total(low,ace)
    let value=0
    for(let i=0;i<h;i++)value+=stake[i]*(scores[i]>21?-1:dealer>21?1:Math.sign(scores[i]-dealer))
    return value
  }
  const sums=codes.map(()=>0),squares=codes.map(()=>0)
  for(let k=0;k<N;k++){
    // Reject only natural-producing holes, then lazily shuffle a common suffix.
    let j
    do{j=Math.floor(random()*L)}while(deck[j]===ban)
    taken[0]=j
    const tmp=deck[0];deck[0]=deck[j];deck[j]=tmp
    used=1
    const baseline=net(codes[0])
    sums[0]+=baseline
    for(let i=1;i<codes.length;i++){
      const alt=net(codes[i])
      sums[i]+=alt;squares[i]+=(alt-baseline)**2
    }
    while(used>0){
      const k=--used,j=taken[k],v=deck[k]
      deck[k]=deck[j];deck[j]=v
    }
  }
  const rows=[]
  for(let i=1;i<codes.length;i++){
    const diff=(sums[0]-sums[i])/N
    const se=Math.sqrt(Math.max(0,squares[i]-N*diff*diff)/(N*(N-1)))
    rows.push({seed,N,d,pair:ranks[a],up:ranks[u],dealer:r.hitSoft17?'H17':'S17',
      DAS:+r.doubleAfterSplit,RSA:+r.resplitAces,maxHands:r.maxSplitHands,doubleRule:r.doubleRule,
      units,siblings:siblings.map(j=>ranks[j]).join(''),alternative:ordered[i],
      splitEV:sums[0]/N,otherEV:sums[i]/N,difference:diff,se})
  }
  return rows
}
const h={hitSoft17:true},no={doubleAfterSplit:false},rsa={resplitAces:true},hard={doubleRule:'10-11'}
const scenarios=[
  [8,1,2,{...h,...no}],[8,1,2,h],[1,3,6,{}],[1,3,6,rsa],[8,10,6,{}],[4,4,1,hard],[4,5,8,hard],
  [4,5,6,{},2],[4,5,6,{},3],[6,2,6,{},3],[6,2,6,{},4],[3,2,4,{},3],[2,3,6,{},5],
  [8,1,2,{...h,...no},8,[4]],[8,1,2,{...h,...no},8,[8]],[8,10,1,{},8,[2]],
  [4,5,6,{},8,[4]],[4,5,6,{},8,[4,9]],[4,5,6,{},8,[3,9]],[1,3,6,rsa,8,[1]],
  [1,3,6,rsa,8,[1,1]],[6,2,6,{},8,[2,3]],[7,10,1,{},8,[9]],[9,1,1,h,8,[5]],
  [2,7,8,{maxSplitHands:3},8,[2]],[4,5,6,hard,8,[3]],[8,10,6,{maxSplitHands:2}],
  [4,6,6,{},2],[8,10,6,{},8,[4,8],'stand'],[8,10,6,{},8,[5,8],'stand']
]
const results=[]
for(const [i,[a,u,d,r,f=8,sibs=[],alt]] of scenarios.entries()){
  const [result]=trial(a,u,d,r,f,sibs,517700+i,1000000,alt)
  results.push(result)
  console.log(i,result.difference,result.se)
}
save('simulation',results)
