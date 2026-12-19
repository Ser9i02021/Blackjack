import type { CountingResult } from './exposedCardLedger'
import type { HandView } from '../blackjack'
import type { PublicGameState } from './types'

export type DeviationComparison = 'gte' | 'lte'

export interface CountDeviationIndex {
  id: string
  hand: 'hard-16' | 'hard-15' | 'pair-10' | 'hard-10' | 'hard-12' | 'hard-11' | 'hard-9' | 'hard-13'
  dealer: '2' | '3' | '4' | '5' | '6' | '7' | '9' | '10' | 'A'
  baseAction: 'hit' | 'stand' | 'double' | 'split'
  deviationAction: 'hit' | 'stand' | 'double' | 'split' | 'insure'
  threshold: number
  comparison: DeviationComparison
}

export interface DeviationTable {
  id: string
  version: string
  countingSystem: 'hilo'
  status: 'reference-only'
  rules: {
    deckCount: 6
    hitSoft17: false
    doubleAfterSplit: boolean
    surrender: true
    resplitAces: true
    blackjackPayout: 'unspecified'
  }
  source: string
  accessDate: string
  indices: CountDeviationIndex[]
}

export const ILLUSTRIOUS_18_REFERENCE: DeviationTable = {
  id: 'illustrious-18',
  version: 'canonical-six-deck-s17-reference-v1',
  countingSystem: 'hilo',
  status: 'reference-only',
  rules: {
    deckCount: 6,
    hitSoft17: false,
    doubleAfterSplit: true,
    surrender: true,
    resplitAces: true,
    blackjackPayout: 'unspecified',
  },
  source: 'Don Schlesinger, Blackjack Attack, p. 62 (2004 edition), reproduced by Wizard of Odds; access 2026-12-10.',
  accessDate: '2026-12-10',
  indices: [
    { id: 'insurance', hand: 'hard-16', dealer: 'A', baseAction: 'hit', deviationAction: 'insure', threshold: 3, comparison: 'gte' },
    { id: '16-v-10', hand: 'hard-16', dealer: '10', baseAction: 'hit', deviationAction: 'stand', threshold: 0, comparison: 'gte' },
    { id: '15-v-10', hand: 'hard-15', dealer: '10', baseAction: 'hit', deviationAction: 'stand', threshold: 4, comparison: 'gte' },
    { id: 'tt-v-5', hand: 'hard-10', dealer: '5', baseAction: 'stand', deviationAction: 'split', threshold: 5, comparison: 'gte' },
    { id: 'tt-v-6', hand: 'hard-10', dealer: '6', baseAction: 'stand', deviationAction: 'split', threshold: 4, comparison: 'gte' },
    { id: '10-v-10', hand: 'hard-10', dealer: '10', baseAction: 'hit', deviationAction: 'double', threshold: 4, comparison: 'gte' },
    { id: '12-v-3', hand: 'hard-12', dealer: '3', baseAction: 'hit', deviationAction: 'stand', threshold: 2, comparison: 'gte' },
    { id: '12-v-2', hand: 'hard-12', dealer: '2', baseAction: 'hit', deviationAction: 'stand', threshold: 3, comparison: 'gte' },
    { id: '11-v-a', hand: 'hard-11', dealer: 'A', baseAction: 'hit', deviationAction: 'double', threshold: 1, comparison: 'gte' },
    { id: '9-v-2', hand: 'hard-9', dealer: '2', baseAction: 'hit', deviationAction: 'double', threshold: 1, comparison: 'gte' },
    { id: '10-v-a', hand: 'hard-10', dealer: 'A', baseAction: 'hit', deviationAction: 'double', threshold: 4, comparison: 'gte' },
    { id: '9-v-7', hand: 'hard-9', dealer: '7', baseAction: 'hit', deviationAction: 'double', threshold: 3, comparison: 'gte' },
    { id: '16-v-9', hand: 'hard-16', dealer: '9', baseAction: 'hit', deviationAction: 'stand', threshold: 5, comparison: 'gte' },
    { id: '13-v-2', hand: 'hard-13', dealer: '2', baseAction: 'stand', deviationAction: 'stand', threshold: -1, comparison: 'lte' },
    { id: '12-v-4', hand: 'hard-12', dealer: '4', baseAction: 'stand', deviationAction: 'stand', threshold: 0, comparison: 'lte' },
    { id: '12-v-5', hand: 'hard-12', dealer: '5', baseAction: 'stand', deviationAction: 'stand', threshold: -2, comparison: 'lte' },
    { id: '12-v-6', hand: 'hard-12', dealer: '6', baseAction: 'stand', deviationAction: 'stand', threshold: -1, comparison: 'lte' },
    { id: '13-v-3', hand: 'hard-13', dealer: '3', baseAction: 'stand', deviationAction: 'stand', threshold: -2, comparison: 'lte' },
  ],
}

export function countMeetsDeviationThreshold(trueCount: number, index: CountDeviationIndex): boolean {
  return index.comparison === 'gte'
    ? trueCount >= index.threshold
    : trueCount <= index.threshold
}

export interface CountDeviationEvaluation {
  status: 'no-rule-matched-table' | 'count-unavailable'
  tableId: null
  message: string
}

export function evaluateCountDeviations(
  publicState: PublicGameState,
  count: CountingResult,
  _hand: HandView,
): CountDeviationEvaluation {
  if (count.system !== 'hilo' || count.trueCount === null) {
    return {
      status: 'count-unavailable',
      tableId: null,
      message: 'Verified count-dependent deviations require a supported Hi-Lo true count.',
    }
  }

  const activeDeckCount: number = publicState.rules.deckCount
  const activeHitSoft17: boolean = publicState.rules.hitSoft17
  const activeDoubleAfterSplit: boolean = publicState.rules.doubleAfterSplit
  const exactReferenceMatch =
    activeDeckCount === ILLUSTRIOUS_18_REFERENCE.rules.deckCount &&
    activeHitSoft17 === ILLUSTRIOUS_18_REFERENCE.rules.hitSoft17 &&
    activeDoubleAfterSplit === ILLUSTRIOUS_18_REFERENCE.rules.doubleAfterSplit &&
    publicState.rules.lateSurrender === ILLUSTRIOUS_18_REFERENCE.rules.surrender &&
    publicState.rules.resplitAces === ILLUSTRIOUS_18_REFERENCE.rules.resplitAces

  if (!exactReferenceMatch) {
    return {
      status: 'no-rule-matched-table',
      tableId: null,
      message: `No count-deviation table is verified for this table’s ${activeDeckCount === 1 ? 'one' : activeDeckCount}-deck ${activeHitSoft17 ? 'H17' : 'S17'}/${activeDoubleAfterSplit ? 'DAS' : 'no DAS'}/${publicState.rules.blackjackPayout} rules. The Illustrious 18 reference is not applied.`,
    }
  }

  return {
    status: 'no-rule-matched-table',
    tableId: null,
    message: 'No count-deviation table is active for the matched rule profile.',
  }
}
