import type { CountingSystemId } from './types'

export interface CountingSystemDefinition {
  id: CountingSystemId
  name: string
  balanced: boolean
  initialRunningCount: number
  complexity: 'Level 1' | 'Level 2' | 'Level 3' | 'Side count'
  trueCountSupported: boolean
  tags: Record<string, number>
  description: string
  source: string
  status: 'implemented' | 'reference-only'
}

export const COUNTING_SYSTEMS: Record<CountingSystemId, CountingSystemDefinition> = {
  hilo: {
    id: 'hilo', name: 'Hi-Lo', balanced: true, initialRunningCount: 0,
    complexity: 'Level 1', trueCountSupported: true,
    tags: { '2': 1, '3': 1, '4': 1, '5': 1, '6': 1, '7': 0, '8': 0, '9': 0, 'T': -1, 'J': -1, 'Q': -1, 'K': -1, 'A': -1 },
    description: 'Low cards +1, neutral cards 0, ten-valued cards and aces -1.',
    source: 'Edward O. Thorp; Stanford Wong. Standard Hi-Lo tag set.', status: 'implemented',
  },
  ko: {
    id: 'ko', name: 'KO', balanced: false, initialRunningCount: 0,
    complexity: 'Level 1', trueCountSupported: false,
    tags: { '2': 1, '3': 1, '4': 1, '5': 1, '6': 1, '7': 1, '8': 0, '9': 0, 'T': -1, 'J': -1, 'Q': -1, 'K': -1, 'A': -1 },
    description: 'KO starts at 4 minus 4 per deck. Sevens count as +1. Use key and pivot counts.',
    source: 'Arnold Snyder, Blackbelt in Blackjack. KO running count, key count, and pivot methodology.', status: 'implemented',
  },
  reko: {
    id: 'reko', name: 'REKO', balanced: false, initialRunningCount: 0,
    complexity: 'Level 1', trueCountSupported: false,
    tags: { '2': 1, '3': 1, '4': 1, '5': 1, '6': 1, '7': 0, '8': 0, '9': 0, 'T': -1, 'J': -1, 'Q': -1, 'K': -1, 'A': -1 },
    description: 'REKO is incomplete here: no independently verified key-count, pivot, or true-count convention is included.',
    source: 'REKO key-count and pivot methodology not included; this entry is not an operational REKO implementation.', status: 'reference-only',
  },
  'red-seven': {
    id: 'red-seven', name: 'Red Seven', balanced: false, initialRunningCount: -2,
    complexity: 'Level 1', trueCountSupported: false,
    tags: { '2': 1, '3': 1, '4': 1, '5': 1, '6': 1, '7': 1, '8': 0, '9': 0, 'T': -1, 'J': -1, 'Q': -1, 'K': -1, 'A': -1 },
    description: 'Unbalanced suit-dependent convention: red sevens +1, black sevens 0. Start at −2 per deck and use pivot or key counts.',
    source: 'Arnold Snyder, Red Seven counting system.', status: 'implemented',
  },
  'hi-opt-i': {
    id: 'hi-opt-i', name: 'Hi-Opt I', balanced: true, initialRunningCount: 0,
    complexity: 'Level 1', trueCountSupported: true,
    tags: { '2': 0, '3': 1, '4': 1, '5': 1, '6': 1, '7': 0, '8': 0, '9': 0, 'T': -1, 'J': -1, 'Q': -1, 'K': -1, 'A': 0 },
    description: 'Level-one balanced system with aces and twos neutral and tens negative.',
    source: 'Lance Humble and Carl Cooper; Hi-Opt I tag set.', status: 'implemented',
  },
  'hi-opt-ii': {
    id: 'hi-opt-ii', name: 'Hi-Opt II', balanced: true, initialRunningCount: 0,
    complexity: 'Level 2', trueCountSupported: true,
    tags: { '2': 1, '3': 1, '4': 2, '5': 2, '6': 1, '7': 1, '8': 0, '9': 0, 'T': -2, 'J': -2, 'Q': -2, 'K': -2, 'A': 0 },
    description: 'Level-two balanced system with multi-value tags for four/five/six/ten ranks.',
    source: 'Stanford Wong; Hi-Opt II system documentation.', status: 'implemented',
  },
  'omega-ii': {
    id: 'omega-ii', name: 'Omega II', balanced: true, initialRunningCount: 0,
    complexity: 'Level 2', trueCountSupported: true,
    tags: { '2': 1, '3': 1, '4': 2, '5': 2, '6': 2, '7': 1, '8': 0, '9': -1, 'T': -2, 'J': -2, 'Q': -2, 'K': -2, 'A': 0 },
    description: 'Level-two balanced system with a side count convention for aces in advanced use.',
    source: 'Bryce Carlson, Blackjack for Blood; Omega II tag set.', status: 'implemented',
  },
  zen: {
    id: 'zen', name: 'Zen Count', balanced: true, initialRunningCount: 0,
    complexity: 'Level 2', trueCountSupported: true,
    tags: { '2': 1, '3': 1, '4': 2, '5': 2, '6': 2, '7': 1, '8': 0, '9': 0, 'T': -2, 'J': -2, 'Q': -2, 'K': -2, 'A': -1 },
    description: 'Level-two balanced system using two-point tags for four-five-six and ten-valued ranks.',
    source: 'Arnold Snyder, Zen Count.', status: 'implemented',
  },
  'wong-halves': {
    id: 'wong-halves', name: 'Wong Halves', balanced: true, initialRunningCount: 0,
    complexity: 'Level 3', trueCountSupported: true,
    tags: { '2': 0.5, '3': 1, '4': 1, '5': 1.5, '6': 1, '7': 0.5, '8': 0, '9': -0.5, 'T': -1, 'J': -1, 'Q': -1, 'K': -1, 'A': -1 },
    description: 'Level-three balanced fractional system using half-point increments.',
    source: 'Stanford Wong, Professional Blackjack.', status: 'implemented',
  },
  'ace-five': {
    id: 'ace-five', name: 'Ace-Five', balanced: true, initialRunningCount: 0,
    complexity: 'Side count', trueCountSupported: false,
    tags: { '2': 0, '3': 0, '4': 0, '5': 1, '6': 0, '7': 0, '8': 0, '9': 0, 'T': 0, 'J': 0, 'Q': 0, 'K': 0, 'A': -1 },
    description: 'Side-count-style beginner system. Counts fives +1 and aces -1 only.',
    source: 'Ace-Five count convention commonly attributed to Edward O. Thorp-style low-complexity counting.', status: 'implemented',
  },
}

export const HILO_SYSTEM = COUNTING_SYSTEMS.hilo

export function startingCount(system: CountingSystemId, decks: number) {
  if (system === 'ko') return 4 - 4 * decks
  if (system === 'red-seven') return -2 * decks
  return COUNTING_SYSTEMS[system].initialRunningCount
}

export function hiLoTag(rank: string): number {
  return COUNTING_SYSTEMS.hilo.tags[rank] ?? 0
}

export function countingTag(system: CountingSystemId, rank: string, suit: string | null = null): number {
  const normalizedRank = rank === '10' ? 'T' : rank
  if (system === 'red-seven' && normalizedRank === '7') {
    return suit === 'h' || suit === 'd' ? 1 : 0
  }
  return COUNTING_SYSTEMS[system].tags[normalizedRank] ?? 0
}
