import type { PlayerAction } from '../blackjack'
import type { StrategyAction } from './types'

export const TRAINING_PROGRESS_STORAGE_KEY = 'blackjack-training-progress-v1'

export interface TrainingProgress {
  version: 1
  answeredDecisions: number
  correctDecisions: number
  currentStreak: number
  bestStreak: number
}

export interface TrainingAnswerResult {
  progress: TrainingProgress
  scored: boolean
  correct: boolean | null
  expectedAction: PlayerAction | null
}

export interface TrainingProgressLoad {
  progress: TrainingProgress
  error: string | null
}

type TrainingStorage = Pick<Storage, 'getItem' | 'setItem'>

export function createTrainingProgress(): TrainingProgress {
  return {
    version: 1,
    answeredDecisions: 0,
    correctDecisions: 0,
    currentStreak: 0,
    bestStreak: 0,
  }
}

export function evaluateTrainingAnswer(
  progress: TrainingProgress,
  selectedAction: PlayerAction,
  recommendedAction: StrategyAction | null,
  legalActions: PlayerAction[],
): TrainingAnswerResult {
  if (!legalActions.includes(selectedAction)) {
    throw new RangeError(`The selected training action "${selectedAction}" is not legal.`)
  }

  const expectedAction = toPlayerAction(recommendedAction)
  if (!expectedAction || !legalActions.includes(expectedAction)) {
    return { progress, scored: false, correct: null, expectedAction }
  }

  const correct = selectedAction === expectedAction
  const currentStreak = correct ? progress.currentStreak + 1 : 0
  return {
    progress: {
      ...progress,
      answeredDecisions: progress.answeredDecisions + 1,
      correctDecisions: progress.correctDecisions + Number(correct),
      currentStreak,
      bestStreak: Math.max(progress.bestStreak, currentStreak),
    },
    scored: true,
    correct,
    expectedAction,
  }
}

export function readTrainingProgress(storage: TrainingStorage): TrainingProgressLoad {
  let serialized: string | null
  try {
    serialized = storage.getItem(TRAINING_PROGRESS_STORAGE_KEY)
  } catch (error) {
    return { progress: createTrainingProgress(), error: storageError('read', error) }
  }

  if (serialized === null) return { progress: createTrainingProgress(), error: null }

  let value: unknown
  try {
    value = JSON.parse(serialized)
  } catch {
    return {
      progress: createTrainingProgress(),
      error: 'Saved training progress could not be read. New training results will start from zero.',
    }
  }

  if (!isTrainingProgress(value)) {
    return {
      progress: createTrainingProgress(),
      error: 'Saved training progress has an unsupported format. New training results will start from zero.',
    }
  }
  return { progress: value, error: null }
}

export function writeTrainingProgress(
  storage: TrainingStorage,
  progress: TrainingProgress,
): string | null {
  if (!isTrainingProgress(progress)) {
    throw new RangeError('Training progress must contain valid non-negative integer counters.')
  }
  try {
    storage.setItem(TRAINING_PROGRESS_STORAGE_KEY, JSON.stringify(progress))
    return null
  } catch (error) {
    return storageError('saved', error)
  }
}

function toPlayerAction(action: StrategyAction | null): PlayerAction | null {
  if (action === 'decline-insurance') return 'declineInsurance'
  if (action === 'hit' || action === 'stand' || action === 'double' || action === 'split' || action === 'surrender' || action === 'insure') {
    return action
  }
  return null
}

function isTrainingProgress(value: unknown): value is TrainingProgress {
  if (!value || typeof value !== 'object') return false
  const progress = value as Partial<TrainingProgress>
  return progress.version === 1 &&
    isNonNegativeInteger(progress.answeredDecisions) &&
    isNonNegativeInteger(progress.correctDecisions) &&
    isNonNegativeInteger(progress.currentStreak) &&
    isNonNegativeInteger(progress.bestStreak) &&
    progress.correctDecisions <= progress.answeredDecisions &&
    progress.currentStreak <= progress.correctDecisions &&
    progress.bestStreak <= progress.correctDecisions &&
    progress.bestStreak >= progress.currentStreak
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function storageError(operation: 'read' | 'saved', error: unknown): string {
  const detail = error instanceof Error ? ` ${error.message}` : ''
  return `Training progress could not be ${operation} in this browser.${detail}`
}
