export interface BankrollRiskRequest {
  observedRoundOutcomes: ObservedRoundOutcome[]
  startingBankrollCents: number
  minimumWagerCents: number
  maximumWagerCents: number
  wagerSizingMethod: 'flat' | 'fixed-fraction'
  flatWagerCents: number
  wagerFraction: number
  wagerIncrement?: 2 | 10
  sessionRounds: number
  simulationPaths: number
  targetMultiplier: number
  seed: number
  assumeRepresentativeStationarySample: boolean
}

export interface ObservedRoundOutcome {
  netProfitCents: number
  openingWagerCents: number
  totalWageredCents: number
}

export interface BankrollRiskMetrics {
  sampleSize: number
  method: 'empirical-bootstrap'
  sessionRounds: number
  simulationPaths: number
  ruinDefinition: string
  expectedProfitPer100RoundsPerOpeningWager: number
  expectedReturnPerUnitWagered: number
  standardDeviationPerOpeningWager: number
  variancePerOpeningWager: number
  probabilityOfSessionLoss: number
  probabilityOfReachingTarget: number
  averageMaximumDrawdown: number
  riskOfRuin: number
  expectedLogGrowthPerRound: number
  bankrollPercentilesCents: {
    p5: number
    p50: number
    p95: number
  }
  bankrollTrajectoryCents: Array<{
    round: number
    p5: number
    p50: number
    p95: number
  }>
  finalProfitDistributionCents: Array<{
    lowerBoundCents: number
    upperBoundCents: number
    pathCount: number
  }>
  monteCarloConfidenceIntervals: {
    probabilityOfSessionLoss: { lower: number; upper: number }
    probabilityOfReachingTarget: { lower: number; upper: number }
    riskOfRuin: { lower: number; upper: number }
  }
  nZero: number | null
  score: null
}

export type BankrollRiskResult =
  | {
      status: 'assumption-not-accepted' | 'insufficient-sample'
      sampleSize: number
      minimumSampleSize: number
      metrics: null
    }
  | {
      status: 'estimated'
      sampleSize: number
      minimumSampleSize: number
      metrics: BankrollRiskMetrics
    }

export interface KellyFractions {
  full: number
  half: number
  quarter: number
  expectedLogGrowthAtFull: number
  status: 'positive-sample-growth' | 'no-positive-sample-growth'
}

export const MINIMUM_RISK_SAMPLE_SIZE = 30

export function optimizeKellyFractions(returns: number[]): KellyFractions | null {
  if (returns.length < MINIMUM_RISK_SAMPLE_SIZE) return null
  validateReturns(returns)

  const mean = average(returns)
  if (mean <= 0) {
    return {
      full: 0,
      half: 0,
      quarter: 0,
      expectedLogGrowthAtFull: 0,
      status: 'no-positive-sample-growth',
    }
  }

  const largestLoss = Math.max(0, ...returns.map((value) => -value))
  const upperBound = largestLoss > 0
    ? Math.min(1, (1 - 1e-12) / largestLoss)
    : 1
  let low = 0
  let high = upperBound
  const ratio = (Math.sqrt(5) - 1) / 2
  let left = high - ratio * (high - low)
  let right = low + ratio * (high - low)

  for (let iteration = 0; iteration < 96; iteration += 1) {
    if (averageLogGrowth(returns, left) < averageLogGrowth(returns, right)) {
      low = left
      left = right
      right = low + ratio * (high - low)
    } else {
      high = right
      right = left
      left = high - ratio * (high - low)
    }
  }

  const full = (low + high) / 2
  return {
    full,
    half: full / 2,
    quarter: full / 4,
    expectedLogGrowthAtFull: averageLogGrowth(returns, full),
    status: 'positive-sample-growth',
  }
}

export function analyzeBankrollRisk(request: BankrollRiskRequest): BankrollRiskResult {
  validateRequest(request)
  const sampleSize = request.observedRoundOutcomes.length

  if (!request.assumeRepresentativeStationarySample) {
    return {
      status: 'assumption-not-accepted',
      sampleSize,
      minimumSampleSize: MINIMUM_RISK_SAMPLE_SIZE,
      metrics: null,
    }
  }
  if (sampleSize < MINIMUM_RISK_SAMPLE_SIZE) {
    return {
      status: 'insufficient-sample',
      sampleSize,
      minimumSampleSize: MINIMUM_RISK_SAMPLE_SIZE,
      metrics: null,
    }
  }

  const returns = request.observedRoundOutcomes.map(
    (outcome) => outcome.netProfitCents / outcome.openingWagerCents,
  )
  const mean = average(returns)
  const variance = sampleVariance(returns, mean)
  const standardDeviation = Math.sqrt(variance)
  const kelly = optimizeKellyFractions(returns)
  if (!kelly) throw new Error('Kelly estimate is unavailable for the validated sample.')
  const totalNetProfit = request.observedRoundOutcomes.reduce((sum, outcome) => sum + outcome.netProfitCents, 0)
  const totalWagered = request.observedRoundOutcomes.reduce((sum, outcome) => sum + outcome.totalWageredCents, 0)

  const paths = simulatePaths(request)
  const sessionLosses = paths.filter((path) => path.finalBankroll < request.startingBankrollCents).length
  const targetReached = paths.filter((path) => path.bankrollByRound.some(value => value >= request.startingBankrollCents * request.targetMultiplier)).length
  const ruined = paths.filter((path) => path.ruined).length
  const averageMaximumDrawdown = average(paths.map((path) => path.maximumDrawdown))
  const finalProfits = paths.map((path) => path.bankrollByRound.at(-1)! - request.startingBankrollCents)

  return {
    status: 'estimated',
    sampleSize,
    minimumSampleSize: MINIMUM_RISK_SAMPLE_SIZE,
    metrics: {
      sampleSize,
      method: 'empirical-bootstrap',
      sessionRounds: request.sessionRounds,
      simulationPaths: request.simulationPaths,
      ruinDefinition: `Bankroll falls below the required next wager (${ruinThresholdCents(request)} cents) before the session ends.`,
      expectedProfitPer100RoundsPerOpeningWager: mean * 100,
      expectedReturnPerUnitWagered: totalWagered > 0 ? totalNetProfit / totalWagered : 0,
      standardDeviationPerOpeningWager: standardDeviation,
      variancePerOpeningWager: variance,
      probabilityOfSessionLoss: sessionLosses / paths.length,
      probabilityOfReachingTarget: targetReached / paths.length,
      averageMaximumDrawdown,
      riskOfRuin: ruined / paths.length,
      expectedLogGrowthPerRound: averageLogGrowth(
        returns,
        request.wagerSizingMethod === 'flat' && request.startingBankrollCents > 0
          ? request.flatWagerCents / request.startingBankrollCents
          : request.wagerFraction,
      ),
      bankrollPercentilesCents: {
        p5: percentile(paths.map((path) => path.finalBankroll), 0.05),
        p50: percentile(paths.map((path) => path.finalBankroll), 0.5),
        p95: percentile(paths.map((path) => path.finalBankroll), 0.95),
      },
      bankrollTrajectoryCents: Array.from({ length: request.sessionRounds + 1 }, (_, round) => {
        const bankrolls = paths.map((path) => path.bankrollByRound[round])
        return {
          round,
          p5: percentile(bankrolls, 0.05),
          p50: percentile(bankrolls, 0.5),
          p95: percentile(bankrolls, 0.95),
        }
      }),
      finalProfitDistributionCents: histogram(finalProfits),
      monteCarloConfidenceIntervals: {
        probabilityOfSessionLoss: wilsonInterval(sessionLosses, paths.length),
        probabilityOfReachingTarget: wilsonInterval(targetReached, paths.length),
        riskOfRuin: wilsonInterval(ruined, paths.length),
      },
      nZero: mean > 0 && variance > 0 ? variance / (mean * mean) : null,
      score: null,
    },
  }
}

interface SimulatedPath {
  finalBankroll: number
  maximumDrawdown: number
  ruined: boolean
  bankrollByRound: number[]
}

function simulatePaths(request: BankrollRiskRequest): SimulatedPath[] {
  const random = seededRandom(request.seed)
  const outcomes = request.observedRoundOutcomes.map(
    (outcome) => outcome.netProfitCents / outcome.openingWagerCents,
  )
  const paths: SimulatedPath[] = []
  const step=request.wagerIncrement??1

  for (let pathIndex = 0; pathIndex < request.simulationPaths; pathIndex += 1) {
    let bankroll = request.startingBankrollCents
    let peak = bankroll
    let maximumDrawdown = 0
    const ruinThreshold = ruinThresholdCents(request)
    let ruined = bankroll < ruinThreshold
    const bankrollByRound = [bankroll]

    for (let round = 0; round < request.sessionRounds && !ruined; round += 1) {
      const wager = request.wagerSizingMethod === 'flat'
        ? request.flatWagerCents
        : Math.min(
          request.maximumWagerCents,
          Math.max(request.minimumWagerCents, Math.floor(bankroll * request.wagerFraction/step)*step),
        )
      if (wager > bankroll) {
        ruined = true
        break
      }
      const outcome = outcomes[Math.floor(random() * outcomes.length)]
      const nextBankroll = bankroll + Math.round(wager * outcome)
      bankroll = Math.max(0, nextBankroll)
      bankrollByRound.push(bankroll)
      peak = Math.max(peak, bankroll)
      if (peak > 0) maximumDrawdown = Math.max(maximumDrawdown, (peak - bankroll) / peak)
      if (bankroll < ruinThreshold) ruined = true
    }

    while (bankrollByRound.length <= request.sessionRounds) bankrollByRound.push(bankroll)
    paths.push({ finalBankroll: bankroll, maximumDrawdown, ruined, bankrollByRound })
  }
  return paths
}

function validateRequest(request: BankrollRiskRequest): void {
  validateRoundOutcomes(request.observedRoundOutcomes)
  const nonNegativeBankroll = request.startingBankrollCents
  if (!Number.isSafeInteger(nonNegativeBankroll) || nonNegativeBankroll < 0) {
    throw new RangeError('Starting bankroll must be a non-negative safe integer.')
  }
  const positiveIntegers = {
    minimumWagerCents: request.minimumWagerCents,
    maximumWagerCents: request.maximumWagerCents,
    flatWagerCents: request.flatWagerCents,
    sessionRounds: request.sessionRounds,
    simulationPaths: request.simulationPaths,
  }
  const invalidIntegers = Object.entries(positiveIntegers)
    .filter(([, value]) => !Number.isSafeInteger(value) || value <= 0)
  if (invalidIntegers.length > 0) {
    const details = invalidIntegers.map(([name, value]) => `${name}=${String(value)}`).join(', ')
    throw new RangeError(`Wager limits, flat wager, session rounds, and simulation paths must be positive safe integers: ${details}.`)
  }
  if (request.minimumWagerCents > request.maximumWagerCents) {
    throw new RangeError('The minimum wager cannot exceed the maximum wager.')
  }
  if (
    !Number.isFinite(request.wagerFraction) ||
    request.wagerFraction <= 0 ||
    request.wagerFraction > 1
  ) {
    throw new RangeError('The wager fraction must be greater than zero and at most one.')
  }
  if (!Number.isFinite(request.targetMultiplier) || request.targetMultiplier <= 1) {
    throw new RangeError('The target multiplier must be greater than one.')
  }
  if (!Number.isSafeInteger(request.seed)) {
    throw new RangeError('The simulation seed must be a safe integer.')
  }
  if (request.sessionRounds > 10000 || request.simulationPaths > 10000) {
    throw new RangeError('Risk simulations are limited to 10,000 rounds and 10,000 paths.')
  }
}

function ruinThresholdCents(request: BankrollRiskRequest): number {
  return Math.max(
    request.minimumWagerCents,
    request.wagerSizingMethod === 'flat' ? request.flatWagerCents : 0,
  )
}

function validateRoundOutcomes(outcomes: ObservedRoundOutcome[]): void {
  if (outcomes.some((outcome) => (
    !Number.isSafeInteger(outcome.netProfitCents) ||
    !Number.isSafeInteger(outcome.openingWagerCents) ||
    !Number.isSafeInteger(outcome.totalWageredCents) ||
    outcome.openingWagerCents <= 0 ||
    outcome.totalWageredCents < outcome.openingWagerCents
  ))) {
    throw new RangeError('Each completed round must include an integer net result and total wager at least as large as its positive opening wager.')
  }
}

function validateReturns(returns: number[]): void {
  if (returns.some((value) => !Number.isFinite(value))) {
    throw new RangeError('Observed per-opening-wager returns must be finite numbers.')
  }
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function sampleVariance(values: number[], mean: number): number {
  if (values.length < 2) return 0
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)
}

function averageLogGrowth(returns: number[], fraction: number): number {
  if (fraction === 0) return 0
  let total = 0
  for (const value of returns) {
    const wealthMultiplier = 1 + fraction * value
    if (wealthMultiplier <= 0) return Number.NEGATIVE_INFINITY
    total += Math.log(wealthMultiplier)
  }
  return total / returns.length
}

function percentile(values: number[], probability: number): number {
  const ordered = [...values].sort((a, b) => a - b)
  const position = (ordered.length - 1) * probability
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) return ordered[lower]
  return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)
}

function histogram(values: number[], requestedBins = 10): BankrollRiskMetrics['finalProfitDistributionCents'] {
  const minimum = Math.min(...values)
  const maximum = Math.max(...values)
  if (minimum === maximum) {
    return [{ lowerBoundCents: minimum, upperBoundCents: maximum, pathCount: values.length }]
  }

  const binWidth = (maximum - minimum) / requestedBins
  const bins = Array.from({ length: requestedBins }, (_, index) => ({
    lowerBoundCents: minimum + index * binWidth,
    upperBoundCents: index === requestedBins - 1 ? maximum : minimum + (index + 1) * binWidth,
    pathCount: 0,
  }))
  for (const value of values) {
    const index = Math.min(requestedBins - 1, Math.floor((value - minimum) / binWidth))
    bins[index].pathCount += 1
  }
  return bins
}

function wilsonInterval(successes: number, trials: number): { lower: number; upper: number } {
  const probability = successes / trials
  const z = 1.96
  const denominator = 1 + (z * z) / trials
  const center = (probability + (z * z) / (2 * trials)) / denominator
  const margin = (z * Math.sqrt(
    (probability * (1 - probability)) / trials + (z * z) / (4 * trials * trials),
  )) / denominator
  return {
    lower: Math.max(0, center - margin),
    upper: Math.min(1, center + margin),
  }
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
