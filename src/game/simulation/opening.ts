import { standardRules } from '../casinoRules'
import type { HandView } from '../blackjack'
import { recommendBasicStrategy } from '../strategy/basicStrategy'
import type { PublicGameState } from '../strategy/types'
import type { Pool, Sample, Estimate } from '../strategy/wagerCoach'
import { stream } from './session'

const total = (low:number, ace:boolean) => low + (ace && low<=11 ? 10 : 0)
const card = (x:number) => ({rank:' A23456789T'[x], faceUp:true, id:'', suit:'s'})
const key = (phase:number, up:number, a:number, b:number) => ((phase*11+up)*11+a)*11+b
const more = (up:number, soft:boolean, t:number) => (up*2+Number(soft))*22+t

// Compile the actual coach chart once per ruleset. Every permitted split and
// double is funded for all candidate wagers, so play is independent of size.
function chart({shoe}: Pool) {
  const r = shoe.casino ?? standardRules
  const rules = {...r, deckCount:shoe.deckCount, hitSplitAces:false, insurancePayout:'2:1' as const, shufflePenetration:shoe.penetration}
  const first:string[] = [], hit:boolean[] = []
  function action(up:number, phase:number, values:number[], t:number, soft:boolean, spare=7) {
    const opening = values.length===2, fromAceSplit = phase>0 && values[0]===1
    const hand:HandView = {
      cards:values.map(card), id:'', isFocused:true, winner:null, betCents:100, total:t, isSoft:soft,
      hasAces:values.includes(1), blackjack:false, busted:false, fromSplit:phase>0, splitCount:phase, fromAceSplit,
      allowSplit:opening && values[0]===values[1] && phase!==2,
      allowDouble:opening && !fromAceSplit, allowSurrender:opening && !phase && r.lateSurrender,
    }
    const state:PublicGameState = {
      rules, dealerUpcard:card(up), stage:'playing', bankrollCents:100*spare, exposedCards:[],
      hands:Array(phase===2?r.maxSplitHands:phase+1).fill(hand), dealerCardsVisible:[],
      focusedHandIndex:0, cardsRemaining:0, deckPenetration:0,
    }
    return recommendBasicStrategy(state, hand).action
  }
  for (let up=1;up<=10;up++) {
    for (let phase=0;phase<3;phase++) for (let a=1;a<=10;a++) for (let b=1;b<=10;b++) {
      const t=total(a+b, a===1||b===1)
      first[key(phase,up,a,b)] = t===21?'stand':action(up,phase,[a,b],t,t>a+b)
    }
    // After a hit, the chart uses only soft/hard, total, and upcard.
    for (const soft of [true,false]) for(let t=soft?13:4;t<=20;t++) {
      hit[more(up,soft,t)]=action(up,0,soft?[1,1,1]:[2,2,2],t,soft)==='hit'
    }
  }
  // A simulated progression can leave too little for another split or double.
  // Cache the same live basic-strategy decisions with the actual spare bets.
  const limited: string[] = []
  function choose(up:number, phase:number, a:number, b:number, spare:number) {
    const index=key(phase,up,a,b)
    if (spare>=4 || first[index]==='stand' && total(a+b,a===1||b===1)===21) return first[index]
    const t=total(a+b,a===1||b===1)
    return limited[4000*spare+index] ??= action(up,phase,[a,b],t,t>a+b,spare)
  }
  return {choose,hit}
}

export function buildRound(pool: Pool) {
  const rules=pool.shoe.casino??standardRules
  const {choose,hit}=chart(pool)
  const left=new Uint8Array(4), right=new Uint8Array(4), totals=new Uint8Array(4), stakes=new Uint8Array(4)
  // Return net profit in tenths of one opening wager, including all hands.
  return (draw:()=>number, spare=7) => {
    left[0]=draw()
    const up=draw()
    right[0]=draw()
    const hole=draw()
    let d=up+hole, dealerAce=up===1||hole===1
    const natural=total(left[0]+right[0],left[0]===1||right[0]===1)===21
    if(total(d,dealerAce)===21) return natural?0:-10
    if(natural) return rules.blackjackPayout==='3:2'?15:12
    let size=1, live=false
    for(let j=0;j<size;j++){
      const a=left[j], b=right[j]
      let p=a+b, ace=a===1||b===1
      const act=choose(up,size===1?0:size===rules.maxSplitHands?2:1,a,b,spare)
      if (act==='split'||act==='double') {
        if (spare<1) throw Error('Unfunded follow-up')
        spare--
      }
      if(act==='surrender') return -5
      if(act==='split'){
        right[j]=draw()
        left[size]=b
        right[size++]=draw()
        j--
        continue
      }
      stakes[j]=act==='double'?2:1
      if(act==='double'||act==='hit'){
        do {
          const x=draw()
          p+=x
          ace ||= x===1
        } while(act==='hit' && total(p,ace)<21 && hit[more(up,ace&&p<=11,total(p,ace))])
      }
      totals[j]=total(p,ace)
      live ||= totals[j]<=21
    }
    while(live && (total(d,dealerAce)<17 || (rules.hitSoft17 && dealerAce && d===7))){
      const x=draw()
      d+=x
      dealerAce ||= x===1
    }
    d=total(d,dealerAce)
    let result=0
    for(let j=0;j<size;j++){
      const t=totals[j]
      result+=10*stakes[j]*(t>21?-1:d>21||t>d?1:t===d?0:-1)
    }
    return result
  }
}

export function simulateOpening(pool:Pool, rounds=2_000_000): Estimate {
  const play=buildRound(pool)
  function sample(index:number):Sample {
    const deck=Uint8Array.from(pool.counts.flatMap((n,i)=>Array(n).fill(i+1)))
    const rng=stream(915741,index)
    const hist=new Uint32Array(161)
    const bounds=Float64Array.from({length:deck.length+1},(_,i)=>i?4294967296-(4294967296%i):0)
    let left=0
    function draw(){
      if(!left) throw new RangeError('Shoe exhausted')
      let r=rng()
      while(r>=bounds[left]) r=rng()
      const i=r%left, v=deck[i]
      deck[i]=deck[--left]
      deck[left]=v
      return v
    }
    for(let i=0;i<rounds;i++){
      // Restoring the active length returns every rank to the pool. Sampling
      // uniform indices works independently of the preceding permutation.
      left=deck.length
      hist[80+play(draw)]++
    }
    return Array.from(hist, (n,i):[number,number]=>[i-80,n]).filter(([,n])=>n>0)
  }
  return {fit:sample(0),check:sample(1)}
}
