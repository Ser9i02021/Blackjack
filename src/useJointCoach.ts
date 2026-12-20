import { useEffect, useState } from 'react'
import Solver from './game/strategy/joint.worker?worker&inline'
import type { JointResult } from './game/strategy/jointStrategy'
import type { PublicGameState, StrategyRecommendation } from './game/strategy/types'

// One worker per decision. The identity check also protects the render
// between a move and effect cleanup, before a new worker has even started.
export function useJointCoach(state: PublicGameState | null) {
  const [answer, setAnswer] = useState<{ state: PublicGameState; result: JointResult | null }>()
  useEffect(() => {
    if (!state) return
    let worker: Worker | undefined
    let active = true
    function finish(result: JointResult | null) {
      if (active && state) setAnswer({state,result})
      worker?.terminate()
      active = false
    }
    try {
      worker = new Solver()
      worker.onmessage = (event: MessageEvent<JointResult | null>) => finish(event.data)
      worker.onerror = () => finish(null)
      worker.onmessageerror = () => finish(null)
      worker.postMessage(state)
    } catch {
      // Defer the fallback for browsers where workers are disabled.
      queueMicrotask(() => finish(null))
    }
    return () => { active = false; worker?.terminate() }
  },[state])
  return state && answer?.state===state ? answer.result : undefined
}

export function jointAdvice(basic: StrategyRecommendation, result: JointResult, state: PublicGameState): StrategyRecommendation {
  const {actions, hands, spare, slots} = result
  const first = actions[0]
  const baseline = actions.find(a=>a.action===basic.action)
  const chosen = baseline && first.ev-baseline.ev<1e-10 ? baseline : first
  const other = actions.find(a=>a.action!==chosen.action)
  const margin = other ? Math.max(0,chosen.ev-other.ev) : 0
  const limited = result.method==='limited'
  const verb = chosen.action[0].toUpperCase()+chosen.action.slice(1)
  const advantage = margin<1e-10 ? 'The leading moves are tied.' :
    verb+' leads '+other?.action+' by '+(margin<0.00001 ? 'under 0.001' : (margin*100).toFixed(3))+'% of the opening wager.'
  const note = limited && margin<0.005 ? ' Very close. Further calculation could change the order.' : ''
  const waiting = state.hands.slice(state.focusedHandIndex+1)
  const next = waiting.map(h => (h.isSoft ? 'soft ' : '')+h.total).join(', ')
  const context = hands>1
    ? (waiting.length===1 ? 'The next hand has '+next+'. ' : 'The waiting hands have '+next+'. ')+(spare===1 && actions.some(a=>a.action==='double' || a.action==='split')
      ? (chosen.action === 'hit' && actions.some(a=>a.action==='double') && waiting.some(h=>h.allowDouble)
          ? 'Hitting saves the last wager for a possible double on a later hand.'
          : 'Using the last wager now prevents a later double or resplit.')
      : 'The hands share the remaining balance and the table limit.')
    : actions.some(a=>a.action==='split') && spare===1
      ? 'Splitting spends the last available wager and rules out a later double or resplit.'
      : 'The calculation removes every exposed card once and averages over possible dealer hole cards.'
  const reason = chosen.action==='surrender' ? 'Surrender caps the loss at half the wager.' :
    chosen.action==='stand' ? 'Standing keeps your total without risking a bust.' :
    chosen.action==='double' ? 'Doubling puts a second wager on a single draw.' :
    chosen.action==='split' ? 'Splitting creates two starting hands and costs one extra wager.' :
    'Hitting keeps the option to draw again if your new total allows it.'
  return {
    ...basic, action:chosen.action,legalAlternatives:actions.filter(a=>a!==chosen).map(a=>a.action),
    concise:advantage+note+' '+context,
    detailed:reason+' '+(hands>1 ? 'Returns combine all unfinished hands. Completed hands have the same expected return for every choice. ' : '')+
      (slots===0 ? 'The table hand limit has been reached. ' : '')+
      'A negative return means an average loss. The best move then limits that loss.',
    source:result.exactTable
      ? 'Precomputed from exact fractions for these exposed cards and rules. Both new cards are visible before the next choice. Displayed returns are rounded.'
      : limited ? 'Joint estimate. Later hands use the split cards but ignore extra hits and doubles on earlier hands in the forecast. The coach recalculates on every real draw.' :
      'Finite shoe, without replacement. The dealer’s hole card stays unknown. Dealer blackjack has been ruled out.',
  }
}
