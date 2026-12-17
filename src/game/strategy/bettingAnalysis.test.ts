import { describe, expect, it } from 'vitest'
import { calculateBetRecommendation } from './bettingAnalysis'

const baseRequest = {
  bankrollCents: 100000,
  baseWagerCents: 2500,
  minimumWagerCents: 1000,
  maximumWagerCents: 50000,
  fixedBankrollFraction: 0.05,
}

describe('conservative betting policy foundation', () => {
  it('uses the flat base wager within configured limits', () => {
    const recommendation = calculateBetRecommendation({ ...baseRequest, policy: 'flat' })

    expect(recommendation.status).toBe('recommended')
    expect(recommendation.suggestedWagerCents).toBe(2500)
    expect(recommendation.estimatedPlayerAdvantage).toBeNull()
    expect(recommendation.estimatedHouseAdvantage).toBeNull()
  })

  it('clamps flat wagers to configured limits and current bankroll', () => {
    const recommendation = calculateBetRecommendation({
      ...baseRequest,
      baseWagerCents: 100000,
      maximumWagerCents: 5000,
      policy: 'flat',
    })

    expect(recommendation.suggestedWagerCents).toBe(5000)
  })

  it('calculates fixed-fraction wagers from bankroll and respects the maximum', () => {
    const recommendation = calculateBetRecommendation({
      ...baseRequest,
      policy: 'fixed-fraction',
      fixedBankrollFraction: 0.1,
    })

    expect(recommendation.suggestedWagerCents).toBe(10000)
  })

  it('returns no wager when the bankroll cannot meet the configured minimum', () => {
    const recommendation = calculateBetRecommendation({
      ...baseRequest,
      bankrollCents: 900,
      policy: 'flat',
    })

    expect(recommendation.status).toBe('no-legal-wager')
    expect(recommendation.suggestedWagerCents).toBe(0)
  })

  it('does not imply an edge or enable count ramps and Kelly without calibration', () => {
    for (const policy of ['count-ramp', 'full-kelly', 'half-kelly', 'quarter-kelly', 'risk-constrained'] as const) {
      const recommendation = calculateBetRecommendation({ ...baseRequest, policy })
      expect(recommendation.status).toBe('unavailable')
      expect(recommendation.suggestedWagerCents).toBeNull()
      expect(recommendation.estimatedPlayerAdvantage).toBeNull()
    }
  })

  it('does not offer observation-only because the game engine requires a wager', () => {
    const recommendation = calculateBetRecommendation({
      ...baseRequest,
      policy: 'observation-only',
    })

    expect(recommendation.status).toBe('unavailable')
    expect(recommendation.explanation).toContain('requires a wager')
  })

  it('rejects reversed bounds and invalid fractions instead of returning a fake recommendation', () => {
    expect(() => calculateBetRecommendation({
      ...baseRequest,
      minimumWagerCents: 6000,
      maximumWagerCents: 5000,
      policy: 'flat',
    })).toThrow(RangeError)

    expect(() => calculateBetRecommendation({
      ...baseRequest,
      fixedBankrollFraction: 0,
      policy: 'fixed-fraction',
    })).toThrow(RangeError)
  })
})
