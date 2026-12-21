import type { StrategyRecommendation } from './types'

export function insuranceExplanation(hasEvenMoneyOption = false): {
  concise: string
  detailed: string
  evenMoney: string
} {
  return {
    concise: 'Decline insurance. It is not part of the main hand and usually has negative expected value.',
    detailed: 'With 2:1 insurance, the dealer hole card must be ten-valued at least one-third of the time for the side bet to break even. A full deck contains 16 ten-valued cards out of 52. The probability changes with each observation. The break-even threshold stays at one third.',
    evenMoney: hasEvenMoneyOption
      ? 'At 3:2, insuring a natural locks in one main-wager unit. It removes the natural hand’s payoff variance, but is favorable in expected value only when the dealer blackjack probability exceeds one-third.'
      : 'This table does not expose a separate even-money prompt.',
  }
}

export function recommendationSummary(recommendation: StrategyRecommendation): string {
  return `${recommendation.action.replace('-', ' ')} — ${recommendation.concise}`
}
