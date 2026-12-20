// Run in the Blackjack root with node audit/check.mjs. Uses the project's installed Vite.
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
const out="audit/rerun/"
mkdirSync(out,{recursive:true})
function csv(name,rows) {
  if (!rows.length) return
  const keys=Object.keys(rows[0])
  const cell=v=>typeof v==='number' ? String(+v.toFixed(10)) : '"'+String(v??'').replaceAll('"','""')+'"'
  writeFileSync(out+name+'.csv',[keys.join(','), ...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\n')+'\n')
}
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true}})
const load=name=>server.ssrLoadModule('/src/game/'+name+'.ts')
const {standardRules}=await load('casinoRules')
const {recommendBasicStrategy:coach}=await load('strategy/basicStrategy')
const {createPublicGameState:state}=await load('strategy/publicGameState')
const {createPracticeRound,presets}=await load('practice')
const {snapshotGame,availableActions,playAction}=await load('blackjack')
const {compositionAdvice}=await load('practiceCount')
const {analyzeObservableActions,limitedAnalysis}=await load('strategy/expectedValue')
const {analyzeInsuranceOpportunity}=await load('strategy/insuranceAnalysis')
const {publicExposedCards}=await load("strategy/publicGameState")
const {createShoeObservationState,observePublicCards,calculateCount}=await load("strategy/exposedCardLedger")
await server.close()
const ranks=' A23456789T',cards=[1,2,3,4,5,6,7,8,9,10],decks=[1,2,4,6,8]
const total=(low,ace)=>low+10*Number(ace&&low<=11)
const near=(a,b,tol=2e-10)=>assert(Math.abs(a-b)<tol,[a,b].join(' vs '))
const amount=(r,d)=>d*(r===10?16:4)
const full=d=>[0,...cards.map(r=>amount(r,d))]
const noBJ=u=>u===1?10:u===10?1:0
const flags=[false,true]
function table(d=6,casino={}) {return {deckCount:d,penetration:0.75,casino:{...standardRules,...casino}}}
function deal(a,b,u,shoe,funds=10000,hole=7) {
  const order=[ranks[a]+'h',ranks[u]+'c',ranks[b]+'s',ranks[hole]+'d','','']
  const game=createPracticeRound({...presets[0],cards:order,bankroll:funds},shoe).game
  if(snapshotGame(game).stage==='insurance') playAction(game,'declineInsurance')
  return game
}
function inspect(game) {
  const t=snapshotGame(game)
  assert.equal(t.stage,'playing')
  const s=state(t), hand=s.hands[s.focusedHandIndex]
  const rec=coach(s,hand),legal=availableActions(game)
  return {s,hand,move:rec.action,legal,proposed:[rec.action,...rec.legalAlternatives]}
}
// Separate evaluator. Counts include the unknown hole. On a player draw, marginalize
// over that hole under a negative peek. When standing, deal the hole first.
// Only hit and stand remain after the first hit. No project EV code is used here.
function oracle(initial,u,h17,policy=null) {
  const c=initial.slice(), ban=noBJ(u)
  const memo=new Map()
  function calc(low,ace,n) {
    if(low>21) return {stand:-1,best:-1,fixed:-1}
    const key=c.join('/')
    const cached=memo.get(key)
    if(cached) return cached
    const t=total(low,ace)
    const eligible=n-c[ban]
    assert(eligible>0)
    let stand=0,mass=0
    function dealer(x,hasA,m,prob,first) {
      const soft=hasA&&x<=11,score=x+10*Number(soft)
      if(score>17||(score===17&&!(soft&&h17))){
        mass+=prob
        stand+=prob*(score>21?1:Math.sign(t-score))
        return
      }
      const denom=first?eligible:m
      assert(denom>0)
      for(let r=1;r<=10;r++){
        if(!c[r]||(first&&r===ban))continue
        const p=prob*c[r]/denom
        c[r]--
        dealer(x+r,hasA||r===1,m-1,p,false)
        c[r]++
      }
    }
    dealer(u,u===1,n,1,true)
    near(mass,1)
    let hit=0,double=0,pSum=0,fixedHit=0
    if(t<21) {
      for(let r=1;r<=10;r++){
        if(!c[r])continue
        const p=c[r]*(eligible-Number(r!==ban))/(eligible*(n-1))
        if(!p)continue
        pSum+=p
        c[r]--
        const child=calc(low+r,ace||r===1,n-1)
        c[r]++
        fixedHit+=p*child.fixed
        hit+=p*child.best
        double+=2*p*child.stand
      }
      near(pSum,1)
    }
    const fixed=t===21||!policy||policy(t,t!==low,c)==='stand'?stand:fixedHit
    const v={stand,hit,double,surrender:-0.5,best:t===21?stand:Math.max(stand,hit),fixed,fixedHit}
    memo.set(key,v)
    return v
  }
  return (a,b)=>{
    const n=c.reduce((x,y)=>x+y)
    c[a]--; c[b]--
    const weight=(c[a]+1)*(c[b]+1)*(n-2-c[ban])
    const v=calc(a+b,a===1||b===1,n-2)
    c[a]++; c[b]++
    return {...v,weight}
  }
}
const summary={legalityChecks:0,illegal:0,missingOrExtraActions:0}
const exact=[], groups=new Map(),issues=[]
function compare(g,ev,hitThenCoach) {
  const moves=Object.keys(ev).sort((a,b)=>ev[b]-ev[a])
  const best=moves[0],next=moves[1]
  const gap=ev[best]-ev[g.coach]
  const fixed={...ev,hit:hitThenCoach}
  const bestFixed=Object.keys(fixed).sort((a,b)=>fixed[b]-fixed[a])[0]
  return {...g,best,loss:gap,runnerUp:next,margin:ev[best]-ev[next],stand:ev.stand,hit:ev.hit,double:ev.double,
    surrender:ev.surrender,hitThenCoach,bestFixed,lossFixed:fixed[bestFixed]-fixed[g.coach]}
}
function check(g,should,context) {
  summary.legalityChecks++
  const key=a=>[...a].sort().join(' ')
  const ok=g.legal.includes(g.move)
  const same=key(g.proposed)===key(should)&&key(g.legal)===key(should)
  if(!ok) summary.illegal++
  if(!same) summary.missingOrExtraActions++
  if(!ok||!same)issues.push({context,expected:key(should),engine:key(g.legal),advice:key(g.proposed),coach:g.move})
}
for(const d of decks)for(const hitSoft17 of flags)for(const u of cards){
  const remaining=full(d);remaining[u]--
  // Once the player has hit, DAS, surrender and double restrictions no
  // longer affect legal choices. Reconstruct the actual cards for the policy.
  const reference=inspect(deal(3,7,u,table(d,{hitSoft17})))
  const evaluate=oracle(remaining,u,hitSoft17,(t,soft,c)=>{
    const values=cards.flatMap(i=>Array(remaining[i]-c[i]).fill(i))
    if(values.length<3)return 'stand' // no parent ever uses this field for two cards
    const view={...reference.hand,cards:values.map((v,j)=>({id:String(j),rank:ranks[v],faceUp:true,suit:'d'})),
      total:t,isSoft:soft,allowDouble:false,allowSplit:false,allowSurrender:false}
    const action=coach({...reference.s,hands:[view]},view).action
    assert(['hit','stand'].includes(action))
    return action
  })
  for(const a of cards)for(let b=a;b<=10;b++){
    if(a===1&&b===10)continue
    const v=a===b?null:evaluate(a,b)
    const t=total(a+b,a===1),soft=a===1
    const hand=(soft?'soft ':'hard ')+t
    for(const lateSurrender of flags)for(const doubleRule of ['any','9-11','10-11'])for(const doubleAfterSplit of flags){
      const shoe=table(d,{hitSoft17,lateSurrender,doubleRule,doubleAfterSplit})
      const g=inspect(deal(a,b,u,shoe))
      const should=['stand','hit']
      if(doubleRule==='any'||(!soft&&t>=parseInt(doubleRule)&&t<=11))should.push('double')
      if(a===b)should.push('split')
      if(lateSurrender)should.push('surrender')
      check(g,should,JSON.stringify({a,b,u,shoe}))
      if(!v||!doubleAfterSplit)continue // DAS cannot affect a non-pair
      const info={decks:d,dealer:hitSoft17?'H17':'S17',doubleRule,lateSurrender,hand,upcard:ranks[u]}
      const key=JSON.stringify(info)
      const ev=Object.fromEntries(should.map(m=>[m,v[m]]))
      exact.push(compare({...info,cards:ranks[a]+'+'+ranks[b],coach:g.move},ev,v.fixedHit))
      if(!groups.has(key))groups.set(key,{info,coach:g.move,weight:0,after:0,sums:{}})
      const row=groups.get(key)
      assert.equal(g.move,row.coach)
      row.weight+=v.weight
      row.after+=v.weight*v.fixedHit
      for(const m of should)row.sums[m]=(row.sums[m]??0)+v.weight*ev[m]
    }
  }
}
const grouped=Array.from(groups.values(),({info,coach,sums,weight,after})=>
 compare({...info,coach},Object.fromEntries(Object.entries(sums).map(([m,v])=>[m,v/weight])),after/weight))
function count(rows) {
  return {cases:rows.length,disagreementsFixed:rows.filter(r=>r.lossFixed>1e-9).length,disagreements:rows.filter(r=>r.loss>1e-9).length,
    aboveHalfPercent:rows.filter(r=>r.loss>0.005).length,worst:Math.max(...rows.map(r=>r.loss))}
}
const base=r=>r.decks===6&&r.dealer==='S17'&&r.doubleRule==='any'&&!r.lateSurrender
for(const [name,rows] of Object.entries({compositions:exact,chart:grouped})){
  rows.sort((a,b)=>b.loss-a.loss)
  csv(name,rows)
  summary[name]={all:count(rows),default:count(rows.filter(base))}
}
summary.openings=summary.legalityChecks
csv('issues',issues)
console.log(summary)
writeFileSync(out+'summary.json',JSON.stringify(summary,null,2))
// Mid-shoe checks. Compare the actual public ledger and practice recommendation
// with an independent tally of all prior exposed cards and the three visible cards.
const histories=[]
const number=r=>r==='A'?1:'TJQK'.includes(r)?10:Number(r)
for(const d of decks)for(const depth of [0.25,0.5,0.75])for(const trueCount of [-4,0,4]){
  const shoe={...table(d),penetration:0.8}
  const remaining=52*d*(1-depth),running=trueCount*remaining/52
  for(let j=1;j<=10;j++)for(const up of [10,1]){
    const example={...presets[0],cards:['Th',ranks[up]+'c','6s','9d','',''],
      seed:31000+j,bankroll:10000,target:{running,remaining}}
    const {game,history}=createPracticeRound(example,shoe)
    const t=snapshotGame(game),s=state(t),hand=s.hands[0]
    const ledger=observePublicCards(createShoeObservationState(52*d,52*d),
      [...history,...publicExposedCards(s)],t.cardsRemaining)
    const measured=calculateCount(ledger,'hilo')
    assert.equal(measured.runningCount,running)
    assert.equal(measured.trueCount,trueCount)
    assert.equal(measured.observedCards,52*d-remaining-1)
    s.exposedCards=ledger.observations
    const unseen=full(d)
    for(const card of history)unseen[number(card.rank)]--
    unseen[up]--
    const meta={decks:d,depth,trueCount,seed:example.seed,upcard:ranks[up]}
    if(up===1){
      assert.equal(t.stage,'insurance')
      const p=(unseen[10]-1)/(remaining+1)
      const result=analyzeInsuranceOpportunity(s,hand)
      near(result.tenCardProbability,p)
      const ev=3*p-1
      const best=ev>1e-12?'insure':'decline-insurance'
      histories.push({...meta,mode:'insurance',basic:'decline-insurance',coach:result.action,best,
        loss:result.action===best?0:Math.abs(ev)/2,evHit:null,evStand:null,sideEV:ev,limit:false})
    }else{
      assert.equal(t.stage,'playing')
      const v=oracle(unseen,up,false)(6,10)
      const basic=coach(s,hand)
      const analysis=limitedAnalysis(()=>analyzeObservableActions(s,hand))
      const move=(analysis?compositionAdvice(basic,analysis):basic).action
      if(analysis)for(const action of analysis.actions)near(action.ev,v[action.action],1e-8)
      const best=['hit','stand','double'].sort((a,b)=>v[b]-v[a])[0]
      histories.push({...meta,mode:'hard 16',basic:basic.action,coach:move,best,
        loss:v[best]-v[move],evHit:v.hit,evStand:v.stand,sideEV:null,limit:!analysis})
    }
  }
}
csv('histories',histories)
summary.histories={}
for(const mode of ['hard 16','insurance']){
  const rows=histories.filter(r=>r.mode===mode)
  summary.histories[mode]={n:rows.length,wrong:rows.filter(r=>r.loss>1e-9).length,
    fallback:rows.filter(r=>r.limit).length,changed:rows.filter(r=>r.coach!==r.basic).length}
}
console.log(summary.histories)
writeFileSync(out+'summary.json',JSON.stringify(summary,null,2))
// Paired trials, independent settlement and dealing. Only the basic-strategy
// policy is shared, including subsequent actions after the forced first move.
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
function trial(a,b,u,d,options,seed,N) {
  const shoe=table(d,options),r=shoe.casino
  const {s,hand,move,legal}=inspect(deal(a,b,u,shoe))
  const ordered=[move,...legal.filter(m=>m!==move)]
  const labels=['stand','hit','double','split','surrender']
  const codes=ordered.map(m=>labels.indexOf(m))
  assert(codes.every(x=>x>=0))
  const pack=full(d);pack[a]--;pack[b]--;pack[u]--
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
    const pair=n===2&&x[i]===y[i]&&h<r.maxSplitHands&&(!aces||r.resplitAces)
    if(aces&&!pair)return 0
    const key=n===2?1000+h*200+x[i]*11+y[i]:t+Number(soft)*32
    if(cache.has(key))return cache.get(key)
    const canDouble=n===2&&!aces&&(!split||r.doubleAfterSplit)&&
      (r.doubleRule==='any'||(!soft&&t<=11&&t>=parseInt(r.doubleRule)))
    const vals=[x[i],y[i],...deck.slice(start,start+n-2)]
    const now={...hand,cards:vals.map((v,j)=>({id:String(j),faceUp:true,rank:ranks[v],suit:'h'})),
      total:t,isSoft:soft,allowDouble:canDouble,allowSplit:pair,allowSurrender:false,fromSplit:split,
      fromAceSplit:aces,hasAces:pair&&aces,splitCount:split?1:0}
    const decision=coach({...s,hands:Array(h).fill(now),focusedHandIndex:i},now).action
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
    const lo=diff-3.5*se,hi=diff+3.5*se
    rows.push({seed,N,decks:d,rule:r.hitSoft17?'H17':'S17',DAS:r.doubleAfterSplit,RSA:r.resplitAces,
      maxHands:r.maxSplitHands,lateSurrender:r.lateSurrender,doubleRule:r.doubleRule,
      hand:ranks[a]+'+'+ranks[b],upcard:ranks[u],coach:move,other:ordered[i],
      coachEV:sums[0]/N,otherEV:sums[i]/N,difference:diff,SE:se,lower:lo,upper:hi,
      result:lo>0?'coach favored':hi<0?'alternative favored':'inconclusive'})
  }
  return rows
}
const H={hitSoft17:true},noDAS={doubleAfterSplit:false},LS={lateSurrender:true}
const cases=[
  [1,1,3,6,{}],[1,1,3,6,{resplitAces:true}],[1,1,10,6,{maxSplitHands:2}],
  [8,8,10,6,{}],[8,8,10,6,LS],[8,8,1,6,{...H,...LS}],[8,8,1,6,LS],
  [8,8,1,2,{...H,...LS}],[8,8,1,2,{...H,...LS,...noDAS}],
  [4,4,6,6,{}],[4,4,6,6,noDAS],[4,4,5,6,{doubleRule:'10-11'}],
  [6,6,2,6,{}],[6,6,2,6,noDAS],[7,7,10,1,{}],[7,7,10,1,LS],
  [9,9,1,1,H],[9,9,7,6,{}],[10,10,6,6,{}],
  [1,7,2,6,{}],[1,7,2,6,H],[6,10,10,6,{}],[6,10,10,6,LS],
  [5,6,1,6,{}],[5,6,1,6,H],
]
const sims=[],trials=1000000
for(const [index,args] of cases.entries()){
  const row=trial(...args,20261219+index,trials)
  sims.push(...row)
  const closest=row.slice().sort((a,b)=>a.difference-b.difference)[0]
  console.log(index,closest.hand,closest.upcard,closest.coach,closest.other,closest.difference,closest.result)
}
assert(sims.length<=100)
csv('paired',sims)
summary.simulation={cases:cases.length,draws:cases.length*trials,comparisons:sims.length,
  ...Object.fromEntries(['coach favored','alternative favored','inconclusive'].map(label=>[label,sims.filter(r=>r.result===label).length]))}
writeFileSync(out+'summary.json',JSON.stringify(summary,null,2))
// Fresh confirmation sample. Cases selected after the initial screen.
// All contrasts, including both stages, are covered by the same z=3.5 budget.
const confirmCases=[8,11,14,16,19,20,21].map(i=>cases[i]).concat([[1,3,4,2,{}]])
const confirm=[]
for(const [i,scenario] of confirmCases.entries()){
  const row=trial(...scenario,20270501+i,20000000)
  confirm.push(...row)
  const c=row.slice().sort((a,b)=>a.difference-b.difference)[0]
  console.log('Follow-up',c.hand,c.upcard,c.coach,c.other,c.difference,c.lower,c.upper,c.result)
}
assert(sims.length+confirm.length<=100)
csv('confirmation',confirm)
summary.confirmation={cases:confirmCases.length,draws:20000000*confirmCases.length,comparisons:confirm.length,
 ...Object.fromEntries(['coach favored','alternative favored','inconclusive'].map(label=>[label,confirm.filter(r=>r.result===label).length]))}
writeFileSync(out+'summary.json',JSON.stringify(summary,null,2))
