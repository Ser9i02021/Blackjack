import { validRules, type CasinoRules } from './casinoRules'

export interface ShoeRules {
  casino?: CasinoRules
  deckCount: number
  penetration: number
}

export const deckOptions = [1, 2, 4, 6, 8]
export const shoePresets = [
  { name: 'Single-deck practice', deckCount: 1, penetration: 0.5 },
  { name: 'Double-deck casino', deckCount: 2, penetration: 0.65 },
  { name: 'Standard casino', deckCount: 6, penetration: 0.75 },
  { name: 'Eight-deck casino', deckCount: 8, penetration: 0.75 },
  { name: 'Deep penetration', deckCount: 6, penetration: 5 / 6 },
]
export const standardShoe = shoePresets[2]
// Existing engine callers and saved one-deck drills predate the table selector.
export const originalShoe: ShoeRules = { deckCount: 1, penetration: 0.75 }

export function validShoe(value: unknown): value is ShoeRules {
  const shoe = value as Partial<ShoeRules> | null
  return !!shoe && (shoe.casino === undefined || validRules(shoe.casino)) && deckOptions.includes(shoe.deckCount ?? 0) &&
    typeof shoe.penetration === 'number' && shoe.penetration >= 0.25 && shoe.penetration <= 1
}

export function percent(ratio: number) {
  return Number((ratio * 100).toFixed(2)) + '%'
}

export function cutPosition(total: number, penetration: number) {
  return Math.round(total * penetration)
}

// A round needs two cards for the player and two for the dealer.
export function shuffleAt(shoe: ShoeRules) {
  const total = shoe.deckCount * 52
  return Math.min(total - 3, cutPosition(total, shoe.penetration))
}

export function practiceBounds(shoe: ShoeRules) {
  const total = shoe.deckCount * 52
  // The last possible round starts one card before the cut.
  return { min: total - shuffleAt(shoe) - 3, max: total - 4 }
}
