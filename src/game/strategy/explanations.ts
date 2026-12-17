import type { StrategyRecommendation } from './types'

export function insuranceExplanation(hasEvenMoneyOption = false): {
  concise: string
  detailed: string
  evenMoney: string
} {
  return {
    concise: 'Decline insurance. It is not part of the main hand and usually has negative expected value.',
    detailed: 'With 2:1 insurance, the dealer hole card must be ten-valued at least one-third of the time for the side bet to break even. In an unseen full deck: 16 ten-valued ranks / 52 cards = 30.77%. The exact threshold changes with observed composition.',
    evenMoney: hasEvenMoneyOption
      ? 'Even money combines a natural blackjack with an insurance side bet to lock in one main-wager unit. It removes the natural hand’s payoff variance, but is favorable in expected value only when the dealer blackjack probability exceeds one-third.'
      : 'This table does not expose a separate even-money prompt.',
  }
}

export function recommendationSummary(recommendation: StrategyRecommendation): string {
  return `${recommendation.action.replace('-', ' ')} — ${recommendation.concise}`
}
