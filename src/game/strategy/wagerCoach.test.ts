import { describe, it, expect } from 'vitest'
import { beginHand, createGame, snapshotGame, playAction } from '../blackjack'
import { standardRules } from '../casinoRules'
import { standardShoe } from '../shoe'
import { buildRound, simulateOpening } from '../simulation/opening'
import { seededRandom, shuffleCards } from '../simulation/strategyComparison'
import { recommendBasicStrategy } from './basicStrategy'
import { createPublicGameState } from './publicGameState'
import { chooseOpening, funding, publicPool, type Sample } from './wagerCoach'

const limits = {bank:100000, min:1000, max:50000, shoe:standardShoe}
const sample = (wins:number, n=1000000):Sample=>[[10,wins],[-10,n-wins]]
const empty = {observedCards:0, exposedFrequencies:{}}
describe('Opening wager coach',()=>{
  it('drops the old shoe at the cut and rejects incomplete and impossible histories',()=>{
    expect(publicPool(standardShoe,78,empty)?.shuffle).toBe(true)
    expect(publicPool(standardShoe,79,empty)).toBeNull()
    expect(publicPool(standardShoe,287,{observedCards:25,exposedFrequencies:{A:25}})).toBeNull()
    expect(publicPool(standardShoe,311,{observedCards:1,exposedFrequencies:{J:1}})?.counts[9]).toBe(95)
  })
  it('matches the analytic even-money optimum on the legal grid',()=>{
    const fit=sample(515013)
    expect(chooseOpening({fit,check:fit},limits)?.cents).toBe(3002)
    expect(chooseOpening({fit,check:fit},{...limits,max:2500})?.cents).toBe(2500)
    expect(chooseOpening({fit,check:fit},{...limits,min:3500})?.cents).toBe(3500)
    expect(chooseOpening({fit,check:fit},{...limits,min:7000})?.cents).toBe(7000)
    expect(chooseOpening({fit,check:sample(52,100)},limits)?.cents).toBe(1000)
    expect(chooseOpening({fit:sample(490000),check:fit},limits)?.cents).toBe(1000)
  })
  it('protects the reserve and honors both payment grids',()=>{
    expect(funding(limits).cap).toBe(11764)
    expect(funding({...limits,bank:8499}).eligible).toBe(false)
    const shoe={...standardShoe,casino:{...standardRules,blackjackPayout:'6:5' as const,insurance:false,doubleAfterSplit:false}}
    expect(funding({...limits,shoe}).cap).toBe(24990)
    expect(funding({...limits,shoe}).step).toBe(10)
  })
  it('does not discard deals that run out of cards',()=>{
    expect(()=>simulateOpening({shoe:standardShoe,counts:[0,0,0,0,0,4,0,0,0,0],shuffle:false},5)).toThrow('exhausted')
  })
  it('repeats a fixed sample without changing the public pool',()=>{
    const pool=publicPool(standardShoe,312,empty)!
    const a=simulateOpening(pool,3000)
    expect(simulateOpening(pool,3000)).toEqual(a)
    expect(a.fit).not.toEqual(a.check)
    expect(pool).toEqual(publicPool(standardShoe,312,empty))
  })
  for(const [index,shoe] of [
    standardShoe,
    {deckCount:1,penetration:.5,casino:{...standardRules,lateSurrender:true,resplitAces:true,hitSoft17:true}},
    {deckCount:2,penetration:.65,casino:{...standardRules,blackjackPayout:'6:5' as const,doubleRule:'9-11' as const,doubleAfterSplit:false,maxSplitHands:2}},
    {deckCount:4,penetration:.75,casino:{...standardRules,lateSurrender:true,insurance:false,doubleRule:'10-11' as const,maxSplitHands:3}},
    {deckCount:8,penetration:.8,casino:{...standardRules,hitSoft17:true,resplitAces:true}},
  ].entries()) it('replays the live engine on '+shoe.deckCount+' decks',()=>{
    const play=buildRound({shoe,counts:[],shuffle:false})
    const rng=seededRandom(471901+index)
    for(let i=0;i<400;i++){
      const game=createGame(limits.bank,shoe)
      shuffleCards(game.shoe.cards,rng)
      const cards=game.shoe.cards.map(c=>Math.min(10,' A23456789TJQK'.indexOf(c.attributes().rank)))
      const profit=play(()=>cards.pop()!)
      beginHand(game,1000)
      let state=snapshotGame(game)
      while(state.stage!=='settled'){
        if(state.stage==='insurance') playAction(game,'declineInsurance')
        else {
          const act=recommendBasicStrategy(createPublicGameState(state),state.hands[state.focusedHandIndex]).action
          if(act==='insure'||act==='decline-insurance') throw new Error('Unexpected play')
          playAction(game,act)
        }
        state=snapshotGame(game)
      }
      expect(state.balanceCents,'round '+i).toBe(limits.bank+profit*100)
    }
  })
})
