import { standardRules } from '../casinoRules'
import { shuffleAt, validShoe, type ShoeRules } from '../shoe'
import type { CountingResult } from './exposedCardLedger'

export type Pool = { counts: number[], shoe: ShoeRules, shuffle: boolean }
export type Sample = [netTenths: number, frequency: number][]
export type Estimate = { fit: Sample, check: Sample }
export type Limits = { bank: number, min: number, max: number, shoe: ShoeRules }

// Deliberately accept only public information. A cut invalidates the old ledger.
export function publicPool(shoe: ShoeRules, left: number, seen: Pick<CountingResult, 'observedCards'|'exposedFrequencies'>): Pool | null {
  const used = shoe.deckCount * 52 - left
  if (!validShoe(shoe) || !Number.isInteger(left) || left < 0 || used < 0) return null
  const shuffle = used >= shuffleAt(shoe)
  const counts = Array(10).fill(4 * shoe.deckCount)
  counts[9] *= 4
  if (!shuffle) {
    if (used !== seen.observedCards) return null
    for (const [rank, n] of Object.entries(seen.exposedFrequencies)) {
      const index = 'A23456789TJQK'.indexOf(rank)
      if (rank.length !== 1 || index < 0 || !Number.isInteger(n) || n < 0 || n > shoe.deckCount * 4) return null
      counts[Math.min(index, 9)] -= n
    }
    if (counts.reduce((s, x) => s+x, 0) !== left) return null
  }
  return { counts, shoe, shuffle }
}

export function funding({bank,min,max,shoe}: Limits) {
  const r = shoe.casino ?? standardRules
  const step = r.blackjackPayout === '3:2' ? 2 : 10
  const exposure = r.maxSplitHands * (r.doubleAfterSplit ? 2 : 1) + (r.insurance ? 0.5 : 0)
  // Leave at least one cent after the worst possible basic-play loss.
  const limit = Math.min(max, Math.floor(bank / exposure), Math.floor((bank-1) / (r.maxSplitHands * (r.doubleAfterSplit ? 2 : 1))))
  const floor = Math.ceil(min / step) * step
  const cap = Math.floor(limit / step) * step
  return { step, floor, cap, exposure, eligible: [bank,min,max].every(Number.isSafeInteger) && min > 0 && floor <= cap }
}

function moments(sample: Sample, transform: (x:number) => number) {
  let sum=0, squares=0, n=0
  for (const [tenths, weight] of sample) {
    const y = transform(tenths/10)
    sum += weight*y
    squares += weight*y*y
    n += weight
  }
  const mean = sum/n
  const se = Math.sqrt(Math.max(0, squares/n - mean*mean)/(n-1))
  return { mean, low: mean-1.96*se, high: mean+1.96*se, n }
}

export function chooseOpening({fit, check}: Estimate, limits: Limits) {
  const {step, floor, cap, eligible} = funding(limits)
  if (!eligible) return null
  const score = (cents: number) => moments(fit, x => Math.log1p(x*cents/limits.bank)).mean
  // Expected log wealth is concave. Search adjacent legal chip sizes.
  let lo = floor/step, hi = cap/step
  while (lo < hi) {
    const mid = Math.floor((lo+hi)/2)
    if (score(mid*step) < score((mid+1)*step)) lo = mid+1
    else hi = mid
  }
  const candidate = lo*step
  const edge = moments(check, x => x)
  const growth = moments(check, x => Math.log1p(x*candidate/limits.bank))
  const reason = !(score(candidate) > 0)
    ? 'No fully funded opening amount beat sitting out in the first sample.'
    : !(growth.low > 0)
      ? 'The second sample could not confirm positive log growth at this amount.'
      : ''
  return { cents: reason ? 0 : candidate, candidate, edge, growth, reason }
}
