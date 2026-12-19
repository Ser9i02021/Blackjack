import type { PublicCard, CountObservation, CountConversion, CountingSystemId } from './types'
import { COUNTING_SYSTEMS, countingTag, startingCount } from './countingSystems'

export interface CountState {
  system: CountingSystemId
  runningCount: number
  observedCards: number
  exposedFrequencies: Record<string, number>
  history: Array<{ id: string; rank: string; delta: number }>
  seenCardIds: Set<string>
  cardsRemaining: number
  capacity: number
  decksRemaining: number
  deckPenetration: number
  trueCount: number | null
}

export function createCountState(cardsRemaining = 52, system: CountingSystemId = 'hilo'): CountState {
  const definition = COUNTING_SYSTEMS[system]
  const capacity = 52 * Math.max(1, Math.ceil(cardsRemaining / 52))
  return {
    system,
    capacity,
    runningCount: startingCount(system, capacity / 52),
    observedCards: 0,
    exposedFrequencies: {},
    history: [],
    seenCardIds: new Set<string>(),
    cardsRemaining,
    decksRemaining: cardsRemaining / 52,
    deckPenetration: 1 - cardsRemaining / capacity,
    trueCount: definition.trueCountSupported && cardsRemaining > 0 ? 0 : null,
  }
}

export function convertTrueCount(runningCount: number, decksRemaining: number, convention: CountConversion = 'floor'): number {
  const raw = decksRemaining > 0 ? runningCount / decksRemaining : 0
  if (convention === 'truncate') return raw < 0 ? -Math.floor(Math.abs(raw)) : Math.floor(raw)
  if (convention === 'round') return Math.round(raw)
  return Math.floor(raw)
}

export function observeExposedCards(
  state: CountState,
  cards: PublicCard[],
  cardsRemaining: number,
  convention: CountConversion = 'floor',
): CountState {
  let runningCount = state.runningCount
  let observedCards = state.observedCards
  const exposedFrequencies = { ...state.exposedFrequencies }
  const history = [...state.history]
  const seenCardIds = new Set(state.seenCardIds)

  for (const card of cards) {
    if (!card.rank || seenCardIds.has(card.id)) continue

    const normalizedRank = card.rank === '10' ? 'T' : card.rank
    const delta = countingTag(state.system, normalizedRank, card.suit)
    runningCount += delta
    observedCards += 1
    seenCardIds.add(card.id)
    exposedFrequencies[normalizedRank] = (exposedFrequencies[normalizedRank] ?? 0) + 1
    history.push({ id: card.id, rank: normalizedRank, delta })
  }

  const decksRemaining = cardsRemaining / 52
  const trueCount = COUNTING_SYSTEMS[state.system].trueCountSupported && cardsRemaining > 0
    ? convertTrueCount(runningCount, decksRemaining, convention)
    : null

  return {
    ...state,
    runningCount,
    observedCards,
    exposedFrequencies,
    history,
    seenCardIds,
    cardsRemaining,
    decksRemaining,
    deckPenetration: 1 - cardsRemaining / state.capacity,
    trueCount,
  }
}

export function resetCountState(cardsRemaining = 52, system: CountingSystemId = 'hilo'): CountState {
  return createCountState(cardsRemaining, system)
}

export function countObservation(state: CountState, observation: CountObservation): CountState {
  if (state.seenCardIds.has(observation.id)) return state
  return observeExposedCards(state, [{ id: observation.id, rank: observation.rank, suit: observation.suit }], state.cardsRemaining)
}
