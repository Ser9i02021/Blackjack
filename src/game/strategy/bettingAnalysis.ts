import type { BetContext } from './betContext'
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
  context?: BetContext | null
  // Two cents allow a half wager. Ten also keep a 6:5 natural integral.
  increment?: 2 | 10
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

  const ramp=request.policy==='count-ramp' && request.context?.payout==='3:2'
  if (request.policy !== 'flat' && request.policy !== 'fixed-fraction' && !ramp) {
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

  const step=request.increment??2
  const minimum=Math.max(step,Math.ceil(request.minimumWagerCents/step)*step)
  const maximumAffordableWager=Math.floor(Math.min(request.maximumWagerCents,request.bankrollCents)/step)*step
  const constraints = [
    `Configured minimum: ${request.minimumWagerCents} cents.`,
    `Configured maximum: ${request.maximumWagerCents} cents.`,
    `Available bankroll: ${request.bankrollCents} cents.`,
  ]

  if (maximumAffordableWager < minimum) {
    return {
      policy: request.policy,
      status: 'no-legal-wager',
      suggestedWagerCents: 0,
      estimatedPlayerAdvantage: null,
      estimatedHouseAdvantage: null,
      constraints,
      explanation: 'No legal wager fits the balance, minimum and chip increment.',
    }
  }

  const units=ramp?Math.min(4,Math.max(1,request.context!.tc)):1
  const rawWager=ramp?units*minimum:request.policy==='flat'
    ? request.baseWagerCents
    : Math.floor(request.bankrollCents*request.fixedBankrollFraction)
  // Reserve four doubles and three splits plus insurance when raising.
  // Never raise beyond the minimum if even the minimum lacks that reserve.
  const cap=ramp?Math.min(maximumAffordableWager,Math.max(minimum,Math.floor(request.bankrollCents/8.5/step)*step)):maximumAffordableWager
  const suggestedWagerCents=Math.min(cap,Math.max(minimum,Math.floor(rawWager/step)*step))

  return {
    policy: request.policy,
    status: 'recommended',
    suggestedWagerCents,
    estimatedPlayerAdvantage: null,
    estimatedHouseAdvantage: null,
    constraints,
    explanation: ramp
      ? (request.context!.fresh?'New shoe. ':'')+'Pre-deal Hi-Lo '+request.context!.tc+' sets '+units+' × the minimum. '+(suggestedWagerCents<rawWager?'The table limit or reserve caps this bet. ':'')+'Raises leave room for four doubled hands and insurance.'
      : request.policy === 'flat'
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

  if (amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
    throw new RangeError('Bankroll and wager amounts must be non-negative whole cents.')
  }
  if(request.increment!==undefined && ![2,10].includes(request.increment))throw new RangeError('Invalid chip increment.')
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
