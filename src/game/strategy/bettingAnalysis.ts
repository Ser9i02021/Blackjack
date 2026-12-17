export type BettingPolicy =
  | 'flat'
  | 'fixed-fraction'
  | 'count-ramp'
  | 'full-kelly'
  | 'half-kelly'
  | 'quarter-kelly'
  | 'risk-constrained'
  | 'observation-only'

export type SupportedBettingPolicy = Extract<BettingPolicy, 'flat' | 'fixed-fraction'>

export interface BettingRequest {
  policy: BettingPolicy
  bankrollCents: number
  baseWagerCents: number
  minimumWagerCents: number
  maximumWagerCents: number
  fixedBankrollFraction: number
}

export interface BettingRecommendation {
  policy: BettingPolicy
  status: 'recommended' | 'no-legal-wager' | 'unavailable'
  suggestedWagerCents: number | null
  estimatedPlayerAdvantage: null
  estimatedHouseAdvantage: null
  constraints: string[]
  explanation: string
}

const unavailablePolicyExplanations: Record<Exclude<BettingPolicy, SupportedBettingPolicy>, string> = {
  'count-ramp': 'A count ramp is disabled until a calibrated player-advantage model is available for the active rules and count system.',
  'full-kelly': 'Full Kelly is disabled until a validated blackjack outcome distribution and player-advantage estimate are available.',
  'half-kelly': 'Half Kelly is disabled until a validated blackjack outcome distribution and player-advantage estimate are available.',
  'quarter-kelly': 'Quarter Kelly is disabled until a validated blackjack outcome distribution and player-advantage estimate are available.',
  'risk-constrained': 'Risk-constrained betting is disabled until session risk and calibrated outcome distributions are modeled.',
  'observation-only': 'The current simulator requires a wager to advance a round; observation-only play is not supported.',
}

export function calculateBetRecommendation(request: BettingRequest): BettingRecommendation {
  validateRequest(request)

  if (request.policy !== 'flat' && request.policy !== 'fixed-fraction') {
    return {
      policy: request.policy,
      status: 'unavailable',
      suggestedWagerCents: null,
      estimatedPlayerAdvantage: null,
      estimatedHouseAdvantage: null,
      constraints: ['No wager recommendation is produced for this unavailable policy.'],
      explanation: unavailablePolicyExplanations[request.policy],
    }
  }

  const maximumAffordableWager = Math.min(request.maximumWagerCents, request.bankrollCents)
  const constraints = [
    `Configured minimum: ${request.minimumWagerCents} cents.`,
    `Configured maximum: ${request.maximumWagerCents} cents.`,
    `Available bankroll: ${request.bankrollCents} cents.`,
  ]

  if (maximumAffordableWager < request.minimumWagerCents) {
    return {
      policy: request.policy,
      status: 'no-legal-wager',
      suggestedWagerCents: 0,
      estimatedPlayerAdvantage: null,
      estimatedHouseAdvantage: null,
      constraints,
      explanation: 'The available bankroll is below the configured minimum wager.',
    }
  }

  const rawWager = request.policy === 'flat'
    ? request.baseWagerCents
    : Math.floor(request.bankrollCents * request.fixedBankrollFraction)
  const suggestedWagerCents = Math.min(
    maximumAffordableWager,
    Math.max(request.minimumWagerCents, rawWager),
  )

  return {
    policy: request.policy,
    status: 'recommended',
    suggestedWagerCents,
    estimatedPlayerAdvantage: null,
    estimatedHouseAdvantage: null,
    constraints,
    explanation: request.policy === 'flat'
      ? 'Flat betting uses the selected base wager and does not increase after losses.'
      : `Fixed-fraction betting uses ${(request.fixedBankrollFraction * 100).toFixed(2)}% of the current simulated bankroll, then applies the configured wager and bankroll limits. It does not use recent wins or losses.`,
  }
}

function validateRequest(request: BettingRequest): void {
  const amounts = [
    request.bankrollCents,
    request.baseWagerCents,
    request.minimumWagerCents,
    request.maximumWagerCents,
  ]

  if (amounts.some((amount) => !Number.isFinite(amount) || amount < 0)) {
    throw new RangeError('Bankroll and wager amounts must be finite, non-negative cents.')
  }
  if (request.minimumWagerCents > request.maximumWagerCents) {
    throw new RangeError('The minimum wager cannot exceed the maximum wager.')
  }
  if (
    !Number.isFinite(request.fixedBankrollFraction) ||
    request.fixedBankrollFraction <= 0 ||
    request.fixedBankrollFraction > 1
  ) {
    throw new RangeError('The fixed bankroll fraction must be greater than zero and at most one.')
  }
}
