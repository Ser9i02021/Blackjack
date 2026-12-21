import {describe,expect,it} from 'vitest'
import {standardRules} from '../casinoRules'
import {availableActions,playAction,snapshotGame} from '../blackjack'
import {createPracticeRound,deviationExamples,validateDeal} from '../practice'
import {standardShoe} from '../shoe'
import {createPublicGameState,publicExposedCards} from './publicGameState'
import {calculateCount,createShoeObservationState,observePublicCards} from './exposedCardLedger'
import {depthAdvice} from './countDeviations'
import {analyzeInsuranceOpportunity} from './insuranceAnalysis'
import {preDealContext} from './betContext'
import {calculateBetRecommendation} from './bettingAnalysis'
import {scoreDepth} from './depthEV'

const drills=deviationExamples(standardShoe)
const deal=(name:string)=>drills.find(d=>d.title==='Insurance · '+name)!
function read(name:string,bankroll=10000,casino=standardRules){
  const {game,history}=createPracticeRound({...deal(name),bankroll},{...standardShoe,casino})
  const state=createPublicGameState(snapshotGame(game))
  state.exposedCards=[...history,...publicExposedCards(state)]
  const ledger=observePublicCards(createShoeObservationState(312,312),state.exposedCards,state.cardsRemaining)
  const count=calculateCount(ledger,'hilo')
  const legal=availableActions(game).map(m=>m==='declineInsurance'?'decline-insurance':m)
  return {game,count,exact:analyzeInsuranceOpportunity(state,state.hands[0]),depth:depthAdvice(state,count,state.hands[0],legal)}
}

describe('Insurance before the dealer peek',()=>{
  it('distinguishes three ten counts with the same Hi-Lo evidence',()=>{
    const a=read('fewer tens'),b=read('break even'),c=read('more tens')
    expect(a.depth?.rows).toEqual(b.depth?.rows)
    expect(c.depth?.rows).toEqual(b.depth?.rows)
    expect(a.depth?.rows[0].action).toBe('decline-insurance')
    expect(a.depth?.reference).toBe('insure')
    expect([a,b,c].map(x=>x.exact?.tenCardsRemaining)).toEqual([50,52,54])
    expect([a,b,c].map(x=>x.exact?.action)).toEqual(['decline-insurance','decline-insurance','insure'])
    expect(b.exact?.isBreakEven).toBe(true)
  })
  it('checks the half wager without rounding up available funds',()=>{
    expect(read('natural',1499).depth).toBeNull()
    expect(availableActions(read('natural',1499).game)).toEqual(['declineInsurance'])
    expect(read('natural',1500).depth?.rows[0].action).toBe('insure')
  })
  it('does not offer insurance once the peek is over',()=>{
    const {game}=read('natural')
    playAction(game,'insure')
    const state=createPublicGameState(snapshotGame(game))
    expect(analyzeInsuranceOpportunity(state,state.hands[0])).toBeNull()
  })
  it('evaluates a lone hole card without a true-count denominator',()=>{
    const q={decks:1,up:1,a:10,b:6,hitSoft17:false,left:0,choices:['insure' as const,'decline-insurance' as const]}
    expect(scoreDepth({...q,running:1})!.rows[0].ev).toBeCloseTo((3*15/18-1)/2,13)
    expect(scoreDepth({...q,running:0})!.rows[0].action).toBe('decline-insurance')
    expect(scoreDepth({...q,running:2})).toBeNull()
  })
  it.each(['3:2','6:5'] as const)('settles both insurance branches on a natural, %s',(blackjackPayout)=>{
    for(const hole of ['7d','Td']){
      const d=deal('natural')
      const {game}=createPracticeRound({...d,cards:['Ah','Ac','Ts',hole,'','']},{...standardShoe,casino:{...standardRules,blackjackPayout}})
      playAction(game,'insure')
      expect(game.player.balance).toBe(blackjackPayout==='3:2'||hole==='Td'?11000:10700)
    }
  })
})
describe('Pre-deal sizing',()=>{
  const base={policy:'count-ramp' as const,baseWagerCents:2000,bankrollCents:100000,minimumWagerCents:1000,maximumWagerCents:50000,fixedBankrollFraction:.01}
  const count={...calculateCount(createShoeObservationState(312,312),'hilo'),runningCount:12,trueCount:4,observedCards:156,decksRemaining:3}
  const context=preDealContext(standardShoe,count,156,true)!
  it.each([[-1,1000],[0,1000],[1,1000],[2,2000],[3,3000],[4,4000],[9,4000]])('applies the schedule at %i',(tc,wager)=>{
    expect(calculateBetRecommendation({...base,context:{...context,tc}}).suggestedWagerCents).toBe(wager)
  })
  it('discards the count at the exact cut',()=>{
    const c=preDealContext(standardShoe,{...count,observedCards:234,decksRemaining:1.5},78,true)!
    expect(c.fresh).toBe(true)
    expect(calculateBetRecommendation({...base,context:c}).suggestedWagerCents).toBe(1000)
  })
  it('excludes hidden counts, unsupported rules and partial histories',()=>{
    expect(preDealContext(standardShoe,count,156,false)).toBeNull()
    expect(preDealContext(standardShoe,{...count,system:'ko'},156,true)).toBeNull()
    expect(preDealContext(standardShoe,count,155,true)).toBeNull()
    expect(preDealContext({...standardShoe,casino:{...standardRules,hitSoft17:true}},count,156,true)).toBeNull()
    expect(calculateBetRecommendation({...base,context:{...context,payout:'6:5'}}).status).toBe('unavailable')
  })
  it('limits the bet to fund three splits, four doubles and insurance whenever possible',()=>{
    expect(calculateBetRecommendation({...base,context,bankrollCents:17000}).suggestedWagerCents).toBe(2000)
    expect(calculateBetRecommendation({...base,context,bankrollCents:2000}).suggestedWagerCents).toBe(1000)
    expect(calculateBetRecommendation({...base,context,bankrollCents:999}).status).toBe('no-legal-wager')
  })
  it('keeps the stake, half wager and natural payouts in cents',()=>{
    const req={...base,policy:'fixed-fraction' as const,bankrollCents:101900}
    expect(calculateBetRecommendation(req).suggestedWagerCents).toBe(1018)
    expect(calculateBetRecommendation({...req,increment:10}).suggestedWagerCents).toBe(1010)
    expect(validateDeal({...deal('natural'),wager:1018},{...standardShoe,casino:{...standardRules,blackjackPayout:'6:5'}})).toMatch(/10 cents/)
  })
})
