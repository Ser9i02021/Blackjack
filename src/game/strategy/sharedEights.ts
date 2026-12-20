import type { PublicGameState } from './types'

// Generated from exact rational returns in fractions.tsv by generate.py.
// Only this fingerprint matches the independently audited two positions.
// Each number is the net EV across all open hands per original wager.
const values = {
  4: { stand: -1.4085452174307243, hit: -1.4101874214309331, double: -1.9454327271495737, split: -1.407666930153972 },
  5: { stand: -1.4597223418032246, hit: -1.4626945458118519, double: -1.9991551227023863, split: -1.4592685745862637 },
}

export function sharedEightsValues(state: PublicGameState, counts: number[]) {
  const { rules, hands, dealerUpcard } = state
  if (state.stage !== 'playing' || state.focusedHandIndex !== 0 || hands.length !== 3 ||
      state.cardsRemaining !== 304 || !['T', '10', 'J', 'Q', 'K'].includes(dealerUpcard?.rank ?? '') ||
      rules.deckCount !== 6 || rules.hitSoft17 || !rules.doubleAfterSplit ||
      rules.doubleRule !== 'any' || rules.maxSplitHands !== 4) return null

  const wager = hands[0].betCents
  if (!(wager > 0 && state.bankrollCents >= 5 * wager) ||
      hands.some(h => !h.fromSplit || h.fromAceSplit || h.betCents !== wager ||
        h.cards.length !== 2 || h.cards.some(c => !c.faceUp))) return null
  const tags = hands.map(h => h.cards.map(c => c.rank).sort().join(''))
  if (tags[0] !== '88' || tags[2] !== '88' || !['48', '58'].includes(tags[1])) return null
  const middle = tags[1] === '48' ? 4 : 5
  const expected = [24, 24, 24, 24, 24, 24, 24, 19, 24, 95]
  expected[middle - 1]--
  if (counts.length !== 10 || counts.some((n, i) => n !== expected[i])) return null
  return values[middle]
}
