import { originalShoe, practiceBounds, type ShoeRules } from './shoe'
import { hiLoTag } from './strategy/countingSystems'
import { convertTrueCount } from './strategy/exposedCardLedger'
import type { EVAnalysis } from './strategy/expectedValue'
import type { StrategyRecommendation } from './strategy/types'

export interface CountTarget {
  remaining: number
  running: number
}

export function countIndex({ running, remaining }: CountTarget) {
  return convertTrueCount(running, remaining / 52)
}

function choose(n: number, k: number) {
  if (k < 0 || k > n) return 0
  let ways = 1
  for (let i = 1; i <= k; i++) ways = ways * (n - i + 1) / i
  return ways
}

// Condition on the three public cards. Any specified private or future cards
// must be reserved, but their tags never contribute to the opening count.
function poolSize(cards: string[], remaining: number, decks: number) {
  const size = decks * 52 - 4 - remaining
  const available = [20 * decks, 12 * decks, 20 * decks]
  for (const card of cards) if (card) available[1 + hiLoTag(card[0])]--
  const opening = cards.slice(0, 3).reduce((n, code) => n + hiLoTag(code[0]), 0)
  return { size, available, opening }
}

function histories(cards: string[], remaining: number, running: number, decks: number) {
  const { size, available, opening } = poolSize(cards, remaining, decks)
  const choices = []
  for (let high = 0; high <= available[0]; high++) {
    const low = running - opening + high
    const neutral = size - high - low
    const weight = choose(available[0], high) * choose(available[1], neutral) * choose(available[2], low)
    if (weight > 0) choices.push({ counts: [high, neutral, low], weight })
  }
  return choices
}

// Use the lowest and highest possible sums. With neutral cards in the
// pool every integer in between is attainable, even with eight decks.
export function possibleCounts(cards: string[], remaining: number, shoe = originalShoe): number[] {
  const { min, max } = practiceBounds(shoe)
  if (!Number.isInteger(remaining) || remaining < min || remaining > max ||
      cards.slice(4 + remaining).some(Boolean)) return []
  const { size, available: [high, neutral, low], opening } = poolSize(cards, remaining, shoe.deckCount)
  const first = opening - Math.min(size, high) + Math.max(0, size - high - neutral)
  const last = opening + Math.min(size, low) - Math.max(0, size - low - neutral)
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

export function priorCards<T extends { attributes(): { rank: string } }>(
  shuffled: T[], cards: string[], target: CountTarget, random: () => number, shoe: ShoeRules = originalShoe,
) {
  const choices = histories(cards, target.remaining, target.running, shoe.deckCount)
  let draw = random() * choices.reduce((sum, choice) => sum + choice.weight, 0)
  const selected = choices.find((choice) => (draw -= choice.weight) < 0)
  if (!selected) throw new RangeError('Unreachable opening count.')
  const needed = [...selected.counts]
  // The input has already been shuffled. Take the first required cards
  // in each tag group, then randomize the order of their exposure.
  const prior = shuffled.filter((card) => {
    const tag = 1 + hiLoTag(card.attributes().rank)
    if (needed[tag] === 0) return false
    needed[tag]--
    return true
  })
  for (let i = prior.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[prior[i], prior[j]] = [prior[j], prior[i]]
  }
  return prior
}

export function compositionAdvice(basic: StrategyRecommendation, analysis: EVAnalysis): StrategyRecommendation {
  const best = analysis.actions.find((a) => a.action === analysis.recommended)
  const baseline = analysis.actions.find((a) => a.action === basic.action)
  const legal = [basic.action, ...basic.legalAlternatives]
  if (!best || !baseline || analysis.unavailableActions.length ||
      !legal.includes(best.action) || legal.some((action) => !analysis.actions.some((a) => a.action === action))) {
    return { ...basic, concise: 'Some moves could not be evaluated. Showing basic strategy. ' + basic.concise }
  }
  const changed = best.ev - baseline.ev > 1e-9
  const action = changed ? best.action : basic.action
  const comparison = changed ? baseline : analysis.actions
    .filter((a) => a.action !== action)
    .sort((a, b) => b.ev - a.ev)[0]
  const margin = comparison ? 100 * (best.ev - comparison.ev) : 0
  const reason = !comparison || margin < 0.005
    ? 'The exposed cards support the basic strategy move to ' + action + '.'
    : 'Given the exposed cards, ' + action + ' has a higher expected return than ' +
      comparison.action + ' by ' + margin.toFixed(2) + '% of your wager.'
  const hit = analysis.actions.find((a) => a.action === 'hit')
  const risk = hit && (action === 'stand' || action === 'hit')
    ? ' If you hit and then follow the best available play, your chance of busting is ' + (hit.distribution.bust * 100).toFixed(1) + '%.'
    : ''
  const values = analysis.actions.map((a) => a.action + ' ' + (a.ev >= 0 ? '+' : '') + (100 * a.ev).toFixed(2) + '%')
  return {
    ...basic, action, legalAlternatives: legal.filter((candidate) => candidate !== action),
    concise: reason + risk,
    detailed: 'Expected net return per wager for this simulated deck is ' + values.join(', ') +
      '. The same count can come from different cards, so the best move can vary.',
    source: 'This calculation uses visible cards and simulated discards. The dealer’s hidden card stays unknown.',
  }
}

export function signed(n: number) {
  return n > 0 ? '+' + n : String(n)
}
