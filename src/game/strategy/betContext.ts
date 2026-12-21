import { standardRules } from '../casinoRules'
import { shuffleAt, type ShoeRules } from '../shoe'
import type { CountingResult } from './exposedCardLedger'
import { benchmark } from './countBenchmark'

// No post-deal cards enter a betting decision. At a cut, the next deal
// starts from a new shoe even though the UI can still show the old count.
export function preDealContext(shoe:ShoeRules,count:CountingResult,left:number,visible:boolean) {
  const r=shoe.casino??standardRules
  if(!visible||count.system!=='hilo'||shoe.deckCount!==6||shoe.penetration!==.75||
      r.hitSoft17||r.lateSurrender||!r.doubleAfterSplit||r.doubleRule!=='any'||
      r.maxSplitHands!==4||r.resplitAces||!Number.isInteger(left)||left<0||left>312)return null
  const fresh=312-left>=shuffleAt(shoe)
  if(!fresh&&(count.observedCards!==312-left||count.trueCount===null||
    count.decksRemaining!==left/52||!Number.isInteger(count.runningCount)))return null
  const tc=fresh?0:Math.trunc(52*count.runningCount/left)||0
  const bin=Math.max(0,Math.min(6,tc+1))
  const [mean,se]=benchmark[r.blackjackPayout][bin]
  return {tc,fresh,mean,se,payout:r.blackjackPayout,band:bin===0?'≤ −1':bin===6?'+5 and above':String(tc)}
}
export type BetContext=NonNullable<ReturnType<typeof preDealContext>>
