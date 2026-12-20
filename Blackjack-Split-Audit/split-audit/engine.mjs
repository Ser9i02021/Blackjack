// Force the real engine through left, right and repeated splits. Independent
// hand totals, action lists, wager tracking, dealer draws and settlement.
import {standardRules,coach,allowed,verify,save,full,cards,decks,flags,caps,doubles,state,snapshotGame,createGame,beginHand,availableActions,playAction} from './common.mjs'
import assert from 'node:assert/strict'
const stats={rounds:0,actions:0,splits:0,resplits:0,fourHands:0,errors:0,after21:0,after21Example:null,examples:[]}
const rank=c=>c.value===11?1:c.value
const total=a=>{const low=a.reduce((x,y)=>x+y,0);return low+(low<=11&&a.includes(1)?10:0)}
const wager=1000
function setup(g,d,p,u,pattern,balance) {
  const remaining=full(d)
  const order=[]
  function take(x){assert(remaining[x]>0);order.push(x);remaining[x]--}
  take(p);take(u);take(p);take(u===7?9:7)
  for(const x of pattern)if(remaining[x])take(x)
  while(order.length<26)for(const r of [10,2,7,6,3,9,4,5,8,1])if(remaining[r])take(r)
  const deck=g.shoe.cards
  for(const [i,x] of order.entries()){
    const from=deck.length-1-i
    let j=from
    while(j>=0&&rank(deck[j])!==x)j--
    assert(j>=0)
    const tmp=deck[from];deck[from]=deck[j];deck[j]=tmp
  }
  g.shoe.currentCardIndex=deck.length-1
  g.shoe.hiLoRunningCount=0
  g.player.balance=balance
  beginHand(g,wager)
  if(snapshotGame(g).stage==='insurance')playAction(g,'declineInsurance')
  return order
}
function exercise(g,d,r,p,u,balance,path) {
  const other=p===10?1:p===1?10:p===8?3:8
  const patterns=[[p,p,other,other,10,6],[other,p,other,p,4,10],[p,other,p,other,10,4],[other,other,10,5],[p,p,p,p,p,p]]
  const order=setup(g,d,p,u,patterns[path],balance)
  let pos=4,active=0,funds=balance-wager
  const hands=[[p,p]],bets=[wager]
  const draw=()=>{assert(pos<order.length);return order[pos++]}
  for(let turn=0;turn<25;turn++){
    const split=hands.length>1
    while(active<hands.length&&split&&p===1&&(
        hands[active][1]!==1||!r.resplitAces||hands.length===r.maxSplitHands||funds<wager))active++
    // A split ten plus an ace is complete. Record any unnecessary prompt separately.
    if(active<hands.length&&total(hands[active])===21&&snapshotGame(g).stage==='playing'&&snapshotGame(g).focusedHandIndex===active){
      stats.after21++
      stats.after21Example??={p,u,path,actions:availableActions(g),cards:hands[active]}
      playAction(g,'stand');active++
      continue
    }
    if(active<hands.length&&total(hands[active])===21){active++;continue}
    if(active>=hands.length)break
    const t=snapshotGame(g)
    assert.equal(t.stage,'playing')
    assert.equal(t.focusedHandIndex,active)
    assert.equal(t.balanceCents,funds)
    const h=hands[active],view=t.hands[active]
    assert.equal(view.total,total(h))
    const options=h.length===2?allowed(h[0],h[1],r,split,hands.length,funds/wager):['hit','stand']
    assert.equal(availableActions(g).sort().join(),options.slice().sort().join())
    const rec=coach(state(t),view)
    verify(rec,options)
    stats.actions++
    const action=options.includes('split')?'split':options.includes('double')&&path===3?'double':
        !split?'stand':rec.action
    if(action==='split'){
      stats.splits++;if(split)stats.resplits++
      funds-=wager
      const newHand=[h.pop()]
      h.push(draw());newHand.push(draw());hands.push(newHand);bets.push(wager)
    }else if(action==='double'){
      funds-=wager;bets[active]+=wager;h.push(draw());active++
    }else if(action==='hit'){
      h.push(draw());if(total(h)>=21)active++
    }else{assert.equal(action,'stand');active++}
    playAction(g,action)
  }
  assert.equal(active,hands.length)
  const end=snapshotGame(g)
  assert.equal(end.stage,'settled')
  assert.equal(end.hands.length,hands.length)
  const dealer=[order[1],order[3]]
  if(hands.some(h=>total(h)<=21))while(total(dealer)<17||
      (r.hitSoft17&&total(dealer)===17&&dealer.includes(1)&&dealer.reduce((x,y)=>x+y)===7))dealer.push(draw())
  const dt=total(dealer)
  assert.equal(end.dealerTotal,dt)
  assert.equal(end.cardsRemaining,52*d-pos)
  for(const [i,h] of hands.entries()){
    const pt=total(h),winner=pt>21?'dealer':dt>21||pt>dt?'player':pt===dt?'push':'dealer'
    const hv=end.hands[i]
    assert.equal(hv.total,pt)
    assert.equal(hv.blackjack,false)
    assert.equal(hv.winner,winner)
    assert.equal(hv.betCents,bets[i])
    funds+=bets[i]*(winner==='player'?2:winner==='push'?1:0)
  }
  assert.equal(end.balanceCents,funds)
  if(hands.length===4)stats.fourHands++
}
for(const d of decks)for(const hitSoft17 of flags)for(const doubleAfterSplit of flags)for(const doubleRule of doubles)
for(const [maxSplitHands,resplitAces] of caps)for(const lateSurrender of flags){
  const r={...standardRules,hitSoft17,doubleAfterSplit,doubleRule,maxSplitHands,resplitAces,lateSurrender,
    insurance:!lateSurrender,blackjackPayout:hitSoft17?'6:5':'3:2'}
  const make=()=>createGame(10000,{deckCount:d,penetration:1,casino:r})
  let g=make()
  for(const p of cards)for(const u of cards){
    const paths=[[8000,(u+p+Number(lateSurrender))%5]]
    if(u===3)paths.push([1999,0],[2000,1],[2999,2],[3000,0],[4000,4],[8000,3])
    for(const [balance,path] of paths){
      stats.rounds++
      try{exercise(g,d,r,p,u,balance,path)}
      catch(e){
        stats.errors++
        if(stats.examples.length<6)stats.examples.push({d,r,p,u,balance,path,error:e.stack.slice(0,260)})
        g=make()
      }
    }
  }
}
console.log(JSON.stringify(stats,null,2));save('engine',stats)
if(stats.errors||stats.after21)process.exitCode=1
