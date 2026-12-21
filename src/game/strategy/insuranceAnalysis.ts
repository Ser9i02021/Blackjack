import { payoutRate } from '../casinoRules'
import type { HandView } from '../blackjack'
import type { PublicGameState } from './types'
import { composeRemainingDeck } from './expectedValue'

const TEN_VALUE_INDEX = 9
const INSURANCE_BREAK_EVEN = 1 / 3

export interface EvenMoneyAnalysis {
  insuranceExpectedValuePerMainWager: number
  declineExpectedValuePerMainWager: number
  insuranceVariancePerMainWagerSquared: number
  declineVariancePerMainWagerSquared: number
  preferred: 'take-insurance' | 'decline-insurance' | 'equal-value'
}

export interface InsuranceAnalysis {
  action: 'insure' | 'decline-insurance'
  tenCardProbability: number
  tenCardsRemaining: number
  unknownCards: number
  expectedValuePerInsuranceWager: number
  isProfitable: boolean
  isBreakEven: boolean
  breakEvenProbability: number
  method: 'exact-observable-composition'
  explanation: string
  evenMoney: EvenMoneyAnalysis | null
}

export function analyzeInsuranceOpportunity(
  publicState: PublicGameState,
  hand: HandView | null,
): InsuranceAnalysis | null {
  if (publicState.stage !== 'insurance' || !publicState.rules.insurance || publicState.dealerUpcard?.rank !== 'A') return null

  const composition = composeRemainingDeck(publicState)
  const unknownCards = composition.reduce((sum, count) => sum + count, 0)
  if (unknownCards <= 0) return null

  const tenCardsRemaining = composition[TEN_VALUE_INDEX] ?? 0
  const tenCardProbability = tenCardsRemaining / unknownCards
  const expectedValuePerInsuranceWager = (3 * tenCardsRemaining - unknownCards) / unknownCards
  const isBreakEven = Math.abs(expectedValuePerInsuranceWager) < 1e-12
  const isProfitable = expectedValuePerInsuranceWager > 0 && !isBreakEven
  const action = isProfitable ? 'insure' : 'decline-insurance'

  const evenMoney = hand?.blackjack
    ? analyzeEvenMoney(tenCardProbability, payoutRate(publicState.rules.blackjackPayout))
    : null

  return {
    action,
    tenCardProbability,
    tenCardsRemaining,
    unknownCards,
    expectedValuePerInsuranceWager,
    isProfitable,
    isBreakEven,
    breakEvenProbability: INSURANCE_BREAK_EVEN,
    method: 'exact-observable-composition',
    explanation: isProfitable
      ? 'The exact observable-composition probability exceeds the one-third break-even point, so insurance has positive expected value as a separate wager.'
      : isBreakEven
        ? 'Insurance is exactly break-even at this composition; declining avoids an even-value side bet.'
        : 'Insurance is negative expected value at this composition. A positive running count alone is not enough to justify it.',
    evenMoney,
  }
}

export function analyzeEvenMoney(tenCardProbability: number, rate: number): EvenMoneyAnalysis {
  const insuranceExpectedValuePerMainWager = tenCardProbability + (1 - tenCardProbability) * (rate - 0.5)
  const declineExpectedValuePerMainWager = rate * (1 - tenCardProbability)
  const insuranceVariancePerMainWagerSquared = tenCardProbability * (1 - tenCardProbability) * (1.5 - rate) ** 2
  const declineVariancePerMainWagerSquared =
    tenCardProbability * (1 - tenCardProbability) * rate ** 2
  const difference = insuranceExpectedValuePerMainWager - declineExpectedValuePerMainWager

  return {
    insuranceExpectedValuePerMainWager,
    declineExpectedValuePerMainWager,
    insuranceVariancePerMainWagerSquared,
    declineVariancePerMainWagerSquared,
    preferred: Math.abs(difference) < 1e-12
      ? 'equal-value'
      : difference > 0
        ? 'take-insurance'
        : 'decline-insurance',
  }
}
