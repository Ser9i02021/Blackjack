import type { Game } from '@blackjacktrainer/blackjack-simulator'
import { beginHand, playAction, snapshotGame } from './blackjack'
import { recommendBasicStrategy } from './strategy/basicStrategy'
import { createPublicGameState } from './strategy/publicGameState'
import { shuffleAt, type ShoeRules } from './shoe'
import type { CountingResult } from './strategy/exposedCardLedger'

// The alert always uses pre-deal Hi-Lo. A pending shuffle supersedes the old count.
export function watchCount(shoe:ShoeRules,left:number,count:CountingResult) {
  const used=shoe.deckCount*52-left
  if(used>=shuffleAt(shoe))return 0
  if(count.system!=='hilo'||used!==count.observedCards||left<=0)return null
  return Math.trunc(count.runningCount*52/left)||0
}

// A guest takes the single active seat for one complete round. Use the same
// engine to preserve card identities, shuffle events and the dealer's rules.
export function guestRound(game:Game,minimum:number){
  const state=snapshotGame(game)
  if(state.stage!=='settled'&&state.stage!=='betting')throw Error('Finish the current hand first.')
  const balance=game.player.balance,previous=game.betAmount
  const moves:string[]=[]
  try {
    game.player.balance=minimum*10
    beginHand(game,minimum)
    for(let i=0;i<100;i++){
      const table=snapshotGame(game)
      if(table.stage==='settled') return moves.length?moves.join(' · '):'Settled on the deal'
      if(table.stage==='insurance'){
        moves.push('Decline insurance')
        playAction(game,'declineInsurance')
      }else{
        const hand=table.hands[table.focusedHandIndex]
        const action=recommendBasicStrategy(createPublicGameState(table),hand).action
        if(action==='insure'||action==='decline-insurance')throw Error('Unexpected insurance action')
        moves.push(action[0].toUpperCase()+action.slice(1))
        playAction(game,action)
      }
    }
    throw Error('Guest round did not finish')
  }finally{
    game.player.balance=balance
    game.betAmount=previous
  }
}
