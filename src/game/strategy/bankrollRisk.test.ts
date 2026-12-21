import { describe, expect, it } from 'vitest'
import {
  analyzeBankrollRisk,
  MINIMUM_RISK_SAMPLE_SIZE,
  optimizeKellyFractions,
} from './bankrollRisk'

const positiveSample = Array.from({ length: 60 }, (_, index) => ({
  netProfitCents: (index % 4 === 0 ? 1.5 : index % 4 === 1 ? 1 : index % 4 === 2 ? -1 : 0) * 1000,
  openingWagerCents: 1000,
  totalWageredCents: 1000,
}))

function request(overrides: Partial<Parameters<typeof analyzeBankrollRisk>[0]> = {}) {
  return {
    observedRoundOutcomes: positiveSample,
    startingBankrollCents: 100000,
    minimumWagerCents: 1000,
    maximumWagerCents: 50000,
    wagerSizingMethod: 'fixed-fraction' as const,
    flatWagerCents: 1000,
    wagerFraction: 0.02,
    sessionRounds: 100,
    simulationPaths: 1000,
    targetMultiplier: 2,
    seed: 12345,
    assumeRepresentativeStationarySample: true,
    ...overrides,
  }
}

describe('bankroll management and empirical risk', () => {
  it('does not estimate session metrics until the representative-sample assumption is accepted', () => {
    expect(analyzeBankrollRisk(request({
      assumeRepresentativeStationarySample: false,
    })).status).toBe('assumption-not-accepted')
  })

  it('requires at least 30 observed rounds before estimating risk', () => {
    const result = analyzeBankrollRisk(request({
      observedRoundOutcomes: positiveSample.slice(0, MINIMUM_RISK_SAMPLE_SIZE - 1),
    }))
    expect(result.status).toBe('insufficient-sample')
    if (result.status !== 'insufficient-sample') throw new Error('Expected insufficient sample result.')
    expect(result.metrics).toBeNull()
  })

  it('optimizes Kelly from discrete multivariate round returns rather than a binary coin formula', () => {
    const result = optimizeKellyFractions(positiveSample.map((outcome) => outcome.netProfitCents / outcome.openingWagerCents))
    if (!result) throw new Error('Expected Kelly fractions for a sufficient sample.')
    expect(result.status).toBe('positive-sample-growth')
    expect(result.full).toBeGreaterThan(0)
    expect(result.full).toBeLessThan(1)
    expect(result.half).toBe(result.full / 2)
    expect(result.quarter).toBe(result.full / 4)
  })

  it('returns no positive Kelly fraction when observed average returns are non-positive', () => {
    const result = optimizeKellyFractions(Array.from({ length: 40 }, (_, index) => index % 2 === 0 ? 1 : -1.2))
    expect(result?.status).toBe('no-positive-sample-growth')
    expect(result?.full).toBe(0)
  })

  it('computes session metrics reproducibly and defines ruin relative to minimum wager', () => {
    const first = analyzeBankrollRisk(request())
    const second = analyzeBankrollRisk(request())
    expect(first).toEqual(second)
    expect(first.status).toBe('estimated')
    if (first.status !== 'estimated') throw new Error('Expected estimated risk result.')
    expect(first.metrics.method).toBe('empirical-bootstrap')
    expect(first.metrics.sessionRounds).toBe(100)
    expect(first.metrics.expectedProfitPer100RoundsPerOpeningWager).toBeCloseTo(37.5)
    expect(first.metrics.expectedReturnPerUnitWagered).toBeCloseTo(0.375)
    expect(first.metrics.riskOfRuin).toBeGreaterThanOrEqual(0)
    expect(first.metrics.riskOfRuin).toBeLessThanOrEqual(1)
    expect(first.metrics.monteCarloConfidenceIntervals.riskOfRuin.lower).toBeLessThanOrEqual(first.metrics.riskOfRuin)
    expect(first.metrics.monteCarloConfidenceIntervals.riskOfRuin.upper).toBeGreaterThanOrEqual(first.metrics.riskOfRuin)
    expect(first.metrics.ruinDefinition).toContain('1000 cents')
    expect(first.metrics.score).toBeNull()
    expect(first.metrics.bankrollPercentilesCents.p5).toBeLessThanOrEqual(first.metrics.bankrollPercentilesCents.p50)
    expect(first.metrics.bankrollPercentilesCents.p50).toBeLessThanOrEqual(first.metrics.bankrollPercentilesCents.p95)
    expect(first.metrics.bankrollTrajectoryCents).toHaveLength(101)
    expect(first.metrics.bankrollTrajectoryCents[0]).toEqual({
      round: 0,
      p5: 100000,
      p50: 100000,
      p95: 100000,
    })
    expect(first.metrics.bankrollTrajectoryCents.at(-1)).toMatchObject({
      round: 100,
      p5: first.metrics.bankrollPercentilesCents.p5,
      p50: first.metrics.bankrollPercentilesCents.p50,
      p95: first.metrics.bankrollPercentilesCents.p95,
    })
    expect(first.metrics.bankrollTrajectoryCents.every((point) => point.p5 <= point.p50 && point.p50 <= point.p95)).toBe(true)
    expect(first.metrics.finalProfitDistributionCents.reduce((sum, bin) => sum + bin.pathCount, 0)).toBe(1000)
    expect(first.metrics.finalProfitDistributionCents.every((bin) => bin.pathCount >= 0)).toBe(true)
  })

  it('models minimum-wager depletion as session ruin', () => {
    const losingSample = Array.from({ length: 40 }, () => ({
      netProfitCents: -1000,
      openingWagerCents: 1000,
      totalWageredCents: 1000,
    }))
    const result = analyzeBankrollRisk(request({
      observedRoundOutcomes: losingSample,
      startingBankrollCents: 1000,
      minimumWagerCents: 100,
      wagerSizingMethod: 'fixed-fraction',
      wagerFraction: 0.5,
      sessionRounds: 5,
    }))
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') throw new Error('Expected estimated risk result.')
    expect(result.metrics.riskOfRuin).toBe(1)
    expect(result.metrics.monteCarloConfidenceIntervals.riskOfRuin.lower).toBeLessThan(1)
    expect(result.metrics.monteCarloConfidenceIntervals.riskOfRuin.upper).toBe(1)
    expect(result.metrics.bankrollTrajectoryCents.at(-1)?.p50).toBe(25)
    expect(result.metrics.bankrollTrajectoryCents.at(-1)?.p5).toBe(25)
    expect(result.metrics.bankrollTrajectoryCents.at(-1)?.p95).toBe(25)
  })

  it('uses the selected flat wager and treats inability to afford it as ruin', () => {
    const losingSample = Array.from({ length: 40 }, () => ({
      netProfitCents: -1000,
      openingWagerCents: 1000,
      totalWageredCents: 1000,
    }))
    const result = analyzeBankrollRisk(request({
      observedRoundOutcomes: losingSample,
      startingBankrollCents: 1000,
      minimumWagerCents: 500,
      wagerSizingMethod: 'flat',
      flatWagerCents: 1000,
      sessionRounds: 5,
    }))

    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') throw new Error('Expected estimated risk result.')
    expect(result.metrics.riskOfRuin).toBe(1)
    expect(result.metrics.ruinDefinition).toContain('1000 cents')
  })

  it('scales fixed-fraction wagers with bankroll while respecting the maximum', () => {
    const constantReturnSample = Array.from({ length: 40 }, () => ({
      netProfitCents: 500,
      openingWagerCents: 1000,
      totalWageredCents: 1000,
    }))
    const fixedFraction = analyzeBankrollRisk(request({
      observedRoundOutcomes: constantReturnSample,
      startingBankrollCents: 100000,
      minimumWagerCents: 100,
      maximumWagerCents: 500,
      wagerFraction: 0.1,
      sessionRounds: 2,
    }))
    const flat = analyzeBankrollRisk(request({
      observedRoundOutcomes: constantReturnSample,
      startingBankrollCents: 100000,
      minimumWagerCents: 100,
      maximumWagerCents: 500,
      wagerSizingMethod: 'flat',
      flatWagerCents: 1000,
      sessionRounds: 2,
    }))

    expect(fixedFraction.status).toBe('estimated')
    expect(flat.status).toBe('estimated')
    if (fixedFraction.status !== 'estimated' || flat.status !== 'estimated') {
      throw new Error('Expected estimated risk results.')
    }
    expect(fixedFraction.metrics.bankrollPercentilesCents.p50).toBe(100500)
    expect(flat.metrics.bankrollPercentilesCents.p50).toBe(101000)
  })

  it('rejects invalid and over-budget simulation requests explicitly', () => {
    expect(() => analyzeBankrollRisk(request({ wagerFraction: 0 }))).toThrow(RangeError)
    expect(() => analyzeBankrollRisk(request({ sessionRounds: 10001 }))).toThrow(RangeError)
    expect(() => analyzeBankrollRisk(request({ minimumWagerCents: 50001 }))).toThrow(RangeError)
  })

  it('uses total double/split/insurance exposure for return per unit actually wagered', () => {
    const outcomes = [
      { netProfitCents: 100, openingWagerCents: 1000, totalWageredCents: 1000 },
      { netProfitCents: -100, openingWagerCents: 1000, totalWageredCents: 2000 },
      ...Array.from({ length: 38 }, () => ({
        netProfitCents: 0,
        openingWagerCents: 1000,
        totalWageredCents: 1000,
      })),
    ]
    const result = analyzeBankrollRisk(request({ observedRoundOutcomes: outcomes }))

    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') throw new Error('Expected estimated risk result.')
    expect(result.metrics.expectedReturnPerUnitWagered).toBeCloseTo(0)
  })
})

it('counts reaching a target even if the bankroll then declines',()=>{
  const result=analyzeBankrollRisk(request({
    startingBankrollCents:2000, flatWagerCents:1000, wagerSizingMethod:'flat',
    sessionRounds:2, targetMultiplier:1.5, simulationPaths:4000,
    observedRoundOutcomes:positiveSample.map((o,i)=>({...o,netProfitCents:i%2?1000:-1000}))
  }))
  // The target is reached iff the first bet wins. Only two wins end above it.
  expect(result.metrics?.probabilityOfReachingTarget).toBeGreaterThan(.45)
  expect(result.metrics?.probabilityOfReachingTarget).toBeLessThan(.55)
})
