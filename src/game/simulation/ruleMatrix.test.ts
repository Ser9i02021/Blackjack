import {expect,it} from 'vitest'
import {beginHand,createGame,playAction,snapshotGame} from '../blackjack'
import {deckOptions,standardShoe} from '../shoe'
import {recommendBasicStrategy} from '../strategy/basicStrategy'
import {createPublicGameState} from '../strategy/publicGameState'
import {publicPool} from '../strategy/wagerCoach'
import {buildRound} from './opening'
import {seededRandom,shuffleCards} from './strategyComparison'


// One seeded group of basic-play deals at each configuration. This checks
// engine agreement on those deals, not optimality of the underlying charts.
it('matches settlement and shoe use for every configurable rule set at a 75% cut',()=>{
  const flags=[false,true]
  const random=seededRandom(338011)
  let configurations=0
  for(const deckCount of deckOptions)
  for(const blackjackPayout of ['3:2','6:5'] as const)
  for(const hitSoft17 of flags)
  for(const doubleRule of ['any','9-11','10-11'] as const)
  for(const doubleAfterSplit of flags)
  for(const maxSplitHands of [2,3,4])
  for(const resplitAces of flags)
  for(const lateSurrender of flags)
  for(const insurance of flags){
    const casino={blackjackPayout,hitSoft17,doubleRule,doubleAfterSplit,maxSplitHands,resplitAces,lateSurrender,insurance}
    const shoe={...standardShoe,deckCount,casino}
    const pool=publicPool(shoe,deckCount*52,{observedCards:0,exposedFrequencies:{}})!
    const play=buildRound(pool)
    configurations++
    for(const spare of [0,1,7]){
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

      const info=JSON.stringify({deckCount,casino,spare})
      expect(state.balanceCents,info).toBe(bank+net*100)
      expect(state.cardsRemaining,info).toBe(cards.length)
    }
  }
  expect(configurations).toBe(2880)
},120000)
