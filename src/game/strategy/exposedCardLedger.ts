import type { CountingSystemId, CountConversion, PublicCard } from './types'
import { COUNTING_SYSTEMS, countingTag, startingCount } from './countingSystems'

export interface ObservedCardRecord {
  id: string
  rank: string
  suit: string
  exposureOrder: number
  shoeGeneration: number
}

export interface ShoeObservationState {
  shoeGeneration: number
  cardsRemaining: number
  cardsRemainingCapacity: number
  observations: ObservedCardRecord[]
  observationIds: Set<string>
  exposedFrequencies: Record<string, number>
}

export interface CountingResult {
  system: CountingSystemId
  runningCount: number
  trueCount: number | null
  observedCards: number
  decksRemaining: number
  deckPenetration: number
  exposedFrequencies: Record<string, number>
  sideCounts: Record<string, number>
}

export function createShoeObservationState(cardsRemaining = 52, cardsRemainingCapacity = 52, shoeGeneration = 1): ShoeObservationState {
  return {
    shoeGeneration,
    cardsRemaining,
    cardsRemainingCapacity,
    observations: [],
    observationIds: new Set<string>(),
    exposedFrequencies: {},
  }
}

export function resetShoeObservation(state: ShoeObservationState, cardsRemaining = 52, cardsRemainingCapacity = 52): ShoeObservationState {
  return createShoeObservationState(cardsRemaining, cardsRemainingCapacity, state.shoeGeneration + 1)
}

export function observePublicCards(
  state: ShoeObservationState,
  cards: PublicCard[],
  cardsRemaining: number,
  shoeGeneration = state.shoeGeneration,
): ShoeObservationState {
  if (shoeGeneration !== state.shoeGeneration) {
    state = resetShoeObservation(state, cardsRemaining, state.cardsRemainingCapacity)
  }

  const observations = [...state.observations]
  const observationIds = new Set(state.observationIds)
  const exposedFrequencies = { ...state.exposedFrequencies }

  let changed = false

  for (const card of cards) {
    if (!card.rank || !card.suit || observationIds.has(card.id)) continue

    changed = true
    const rank = card.rank === '10' ? 'T' : card.rank
    observationIds.add(card.id)
    observations.push({
      id: card.id,
      rank,
      suit: card.suit,
      exposureOrder: observations.length,
      shoeGeneration: state.shoeGeneration,
    })
    exposedFrequencies[rank] = (exposedFrequencies[rank] ?? 0) + 1
  }

  if (!changed && cardsRemaining === state.cardsRemaining) return state

  return {
    ...state,
    cardsRemaining,
    observations,
    observationIds,
    exposedFrequencies,
  }
}

export function convertTrueCount(runningCount: number, decksRemaining: number, convention: CountConversion = 'truncate'): number {
  const cards = decksRemaining * 52
  const raw = decksRemaining <= 0 ? 0 : Math.abs(cards - Math.round(cards)) < 1e-10 && Math.round(cards) > 0
    ? (52 * runningCount) / Math.round(cards) : runningCount / decksRemaining
  if (convention === 'truncate') return Math.trunc(raw) || 0
  if (convention === 'round') return Math.round(raw)
  return Math.floor(raw)
}

export function calculateCount(
  state: ShoeObservationState,
  system: CountingSystemId,
  convention: CountConversion = 'truncate',
): CountingResult {
  const definition = COUNTING_SYSTEMS[system]
  let runningCount = startingCount(system, state.cardsRemainingCapacity / 52)
  const sideCounts: Record<string, number> = {}

  if (system === 'ace-five') sideCounts.aceFive = 0
  if (system === 'hi-opt-i' || system === 'hi-opt-ii' || system === 'omega-ii') sideCounts.aces = 0

  for (const card of state.observations) {
    const delta = countingTag(system, card.rank, card.suit)
    runningCount += delta
    if (system === 'ace-five') {
      if (card.rank === 'A') sideCounts.aceFive -= 1
      if (card.rank === '5') sideCounts.aceFive += 1
    }
    if (system === 'hi-opt-i' || system === 'hi-opt-ii' || system === 'omega-ii') {
      if (card.rank === 'A') sideCounts.aces += 1
    }
  }

  const decksRemaining = state.cardsRemainingCapacity > 0
    ? state.cardsRemaining / 52
    : 0

  const trueCount = definition.trueCountSupported && decksRemaining > 0
    ? convertTrueCount(runningCount, decksRemaining, convention)
    : null

  return {
    system,
    runningCount,
    trueCount,
    observedCards: state.observations.length,
    decksRemaining,
    deckPenetration: state.cardsRemainingCapacity > 0
      ? 1 - state.cardsRemaining / state.cardsRemainingCapacity
      : 0,
    exposedFrequencies: { ...state.exposedFrequencies },
    sideCounts,
  }
}
