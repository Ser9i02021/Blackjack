import { describe, expect, it } from 'vitest'
import { createGame } from '../blackjack'
import { compareStrategies } from './strategyComparison'

describe('seeded strategy comparison', () => {
  it('reproduces paired basic-strategy and hit-below-17 results for the same seed', async () => {
    const request = { seed: 20261215, shoes: 30, openingWagerCents: 1_000 }
    const progress: Array<{ completedShoes: number; totalShoes: number }> = []
    const appGameSettings = createGame().settings
    const appBankrollSetting = appGameSettings.playerBankroll
    const globalRandom = Math.random
    const first = await compareStrategies(request, (value) => progress.push(value))
    const second = await compareStrategies(request)

    expect(first).toEqual(second)
    expect(Math.random).toBe(globalRandom)
    expect(appGameSettings.playerBankroll).toBe(appBankrollSetting)
    expect(first.rules).toContain('1 deck · S17 · 3:2')
    expect(first.basicStrategy.roundsPlayed).toBeGreaterThan(0)
    expect(first.hitBelow17.roundsPlayed).toBeGreaterThan(0)
    expect(first.basicStrategy.netProfitCents).not.toBe(first.hitBelow17.netProfitCents)
    expect(first.basicStrategy.totalWageredCents).toBeGreaterThanOrEqual(
      first.basicStrategy.roundsPlayed * request.openingWagerCents,
    )
    expect(first.basicStrategy.playerHands).toBeGreaterThanOrEqual(first.basicStrategy.roundsPlayed)
    expect(progress.at(-1)).toEqual({ completedShoes: request.shoes, totalShoes: request.shoes })
    expect(first.pairedDifferenceConfidenceInterval95Cents.lower)
      .toBeLessThanOrEqual(first.pairedDifferencePerOpeningWagerCents)
    expect(first.pairedDifferenceConfidenceInterval95Cents.upper)
      .toBeGreaterThanOrEqual(first.pairedDifferencePerOpeningWagerCents)
  })

  it('rejects invalid seeds, shoe counts, and opening wagers', async () => {
    await expect(compareStrategies({ seed: -1, shoes: 30, openingWagerCents: 1_000 })).rejects.toThrow(RangeError)
    await expect(compareStrategies({ seed: 1, shoes: 29, openingWagerCents: 1_000 })).rejects.toThrow(RangeError)
    await expect(compareStrategies({ seed: 1, shoes: 30, openingWagerCents: 999 })).rejects.toThrow(RangeError)
    await expect(compareStrategies({ seed: 1, shoes: 30, openingWagerCents: 100_001 })).rejects.toThrow(RangeError)
  })
})
