import {expect,it} from 'vitest'
import {beginHand,createGame,playAction,snapshotGame} from '../blackjack'
import {standardRules} from '../casinoRules'
import {standardShoe} from '../shoe'
import {recommendBasicStrategy} from '../strategy/basicStrategy'
import {createPublicGameState} from '../strategy/publicGameState'
import {publicPool} from '../strategy/wagerCoach'
import {buildRound} from './opening'
import {advance,forecast,interval} from './progression'
import {seededRandom,shuffleCards} from './strategyComparison'

const q={pool:publicPool(standardShoe,312,{observedCards:0,exposedFrequencies:{}})!,
  min:1000,max:50000,bank:100000,next:1000,horizon:100}
it('updates once per settled round and never requests a blocked double',()=>{
  expect(advance(2000,0,9000,1000,50000)).toBe(2000)
  expect(advance(2000,-4000,9000,1000,50000)).toBe(4000)
  expect(advance(2000,1000,9000,1000,50000)).toBe(1000)
  expect(advance(32000,-32000,100000,1000,50000)).toBe(1000)
  expect(advance(2000,-2000,3999,1000,50000)).toBe(1000)
  expect(advance(2000,-2000,4000,1000,50000)).toBe(4000)
})
it('matches flat betting if the table prevents every increase',()=>{
  const r=forecast({...q,max:q.min},200)
  expect(r.flat.mean).toBe(r.martingale.mean)
  expect(r.martingale.table).toBe(200)
  expect(r.flat.ruins).toBe(r.martingale.ruins)
  expect(interval(0,10000)[1]).toBeGreaterThan(0)
})
it('never uses an unaffordable next stake or hides an exhausted shoe',()=>{
  expect(()=>forecast({...q,next:q.max+1000},10)).toThrow()
  expect(()=>forecast({...q,pool:{...q.pool,counts:[0,0,0,0,0,3,0,0,0,0]}},10)).toThrow('exhausted')
})
it('replays short-bankroll sessions against the live engine',()=>{
  for(const shoe of [standardShoe,{...standardShoe,casino:{...standardRules,hitSoft17:true,lateSurrender:true,blackjackPayout:'6:5' as const,resplitAces:true}}]){
    const play=buildRound({...q.pool,shoe})
    const random=seededRandom(994723)
    for(let i=0;i<1000;i++){
      const spare=i%4
      const bank=1000*(spare+1)
      const game=createGame(bank,shoe)
      shuffleCards(game.shoe.cards,random)
      const cards=game.shoe.cards.map(c=>Math.min(10,' A23456789TJQK'.indexOf(c.attributes().rank)))
      const net=play(()=>cards.pop()!,spare)
      beginHand(game,1000)
      let state=snapshotGame(game)
      while(state.stage!=='settled'){
        if(state.stage==='insurance')playAction(game,'declineInsurance')
        else{
          const act=recommendBasicStrategy(createPublicGameState(state),state.hands[state.focusedHandIndex]).action
          if(act==='insure'||act==='decline-insurance')throw Error('Unexpected insurance')
          playAction(game,act)
        }
        state=snapshotGame(game)
      }
      expect(state.balanceCents,'at '+i).toBe(bank+net*100)
      expect(state.cardsRemaining).toBe(cards.length)
    }
  }
})
