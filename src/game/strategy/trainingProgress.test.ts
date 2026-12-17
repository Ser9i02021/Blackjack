import { describe, expect, it } from 'vitest'
import type { PlayerAction } from '../blackjack'
import {
  createTrainingProgress,
  evaluateTrainingAnswer,
  readTrainingProgress,
  TRAINING_PROGRESS_STORAGE_KEY,
  writeTrainingProgress,
} from './trainingProgress'

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
}

describe('exam training progress', () => {
  it('scores correct and incorrect legal play decisions and tracks streaks', () => {
    const first = evaluateTrainingAnswer(createTrainingProgress(), 'hit', 'hit', ['hit', 'stand'])
    const second = evaluateTrainingAnswer(first.progress, 'stand', 'hit', ['hit', 'stand'])
    const third = evaluateTrainingAnswer(second.progress, 'hit', 'hit', ['hit', 'stand'])

    expect(first).toMatchObject({ scored: true, correct: true })
    expect(second).toMatchObject({ scored: true, correct: false })
    expect(third.progress).toMatchObject({
      answeredDecisions: 3,
      correctDecisions: 2,
      currentStreak: 1,
      bestStreak: 1,
    })
  })

  it('maps the basic insurance decline recommendation to the playable action', () => {
    const result = evaluateTrainingAnswer(
      createTrainingProgress(),
      'declineInsurance',
      'decline-insurance',
      ['insure', 'declineInsurance'],
    )

    expect(result).toMatchObject({
      scored: true,
      correct: true,
      expectedAction: 'declineInsurance',
    })
  })

  it('does not score a recommendation that is unavailable under the current legal actions', () => {
    const progress = createTrainingProgress()
    const result = evaluateTrainingAnswer(progress, 'hit', 'double', ['hit', 'stand'])

    expect(result).toMatchObject({
      progress,
      scored: false,
      correct: null,
      expectedAction: 'double',
    })
  })

  it('rejects attempts to score an illegal selected action', () => {
    expect(() => evaluateTrainingAnswer(
      createTrainingProgress(),
      'split',
      'hit',
      ['hit', 'stand'] as PlayerAction[],
    )).toThrow(RangeError)
  })

  it('persists and restores only validated training counters', () => {
    const target = storage()
    const progress = {
      ...createTrainingProgress(),
      answeredDecisions: 4,
      correctDecisions: 3,
      currentStreak: 2,
      bestStreak: 2,
    }

    expect(writeTrainingProgress(target, progress)).toBeNull()
    expect(target.getItem(TRAINING_PROGRESS_STORAGE_KEY)).toContain('"answeredDecisions":4')
    expect(readTrainingProgress(target)).toEqual({ progress, error: null })
  })

  it('reports corrupt and inconsistent saved data instead of treating it as valid progress', () => {
    const corrupt = readTrainingProgress(storage({
      [TRAINING_PROGRESS_STORAGE_KEY]: '{',
    }))
    const inconsistent = readTrainingProgress(storage({
      [TRAINING_PROGRESS_STORAGE_KEY]: JSON.stringify({
        ...createTrainingProgress(),
        correctDecisions: 2,
      }),
    }))

    expect(corrupt.error).toContain('could not be read')
    expect(corrupt.progress).toEqual(createTrainingProgress())
    expect(inconsistent.error).toContain('unsupported format')
    expect(inconsistent.progress).toEqual(createTrainingProgress())
  })

  it('surfaces browser storage failures', () => {
    const unavailableStorage = {
      getItem: () => { throw new Error('storage blocked') },
      setItem: () => { throw new Error('storage blocked') },
    }

    expect(readTrainingProgress(unavailableStorage).error).toContain('could not be read')
    expect(writeTrainingProgress(unavailableStorage, createTrainingProgress())).toContain('could not be saved')
  })
})
