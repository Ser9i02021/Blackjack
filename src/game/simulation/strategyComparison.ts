import { Event, GameStep } from '@blackjacktrainer/blackjack-simulator'
import { beginHand, createGame, playAction, prepareNextHand, snapshotGame, type PlayerAction } from '../blackjack'
import { recommendBasicStrategy } from '../strategy/basicStrategy'
import { createPublicGameState } from '../strategy/publicGameState'
import type { StrategyAction } from '../strategy/types'
import { standardRules, ruleSummary } from '../casinoRules'
import { originalShoe, percent, type ShoeRules } from '../shoe'

export type ComparisonPolicyId = 'basic-strategy' | 'hit-below-17'

export interface StrategyComparisonRequest {
  shoe?: ShoeRules
  seed: number
  shoes: number
  openingWagerCents: number
}

export interface StrategyComparisonProgress {
  completedShoes: number
  totalShoes: number
}

export interface StrategyPolicyResult {
  id: ComparisonPolicyId
  label: string
  roundsPlayed: number
  playerHands: number
  netProfitCents: number
  totalWageredCents: number
  meanProfitPerOpeningWagerCents: number
  confidenceInterval95Cents: { lower: number; upper: number }
  returnOnTotalWagered: number
}

export interface StrategyComparisonResult {
  seed: number
  shoes: number
  openingWagerCents: number
  model: string
  rules: string
  basicStrategy: StrategyPolicyResult
  hitBelow17: StrategyPolicyResult
  pairedDifferencePerOpeningWagerCents: number
  pairedDifferenceConfidenceInterval95Cents: { lower: number; upper: number }
}

interface ShoeResult {
  roundsPlayed: number
  playerHands: number
  netProfitCents: number
  totalWageredCents: number
}

interface StrategyRunner {
  playNextShoe(openingWagerCents: number): ShoeResult
}

const SIMULATION_BANKROLL_CENTS = 1_000_000_000
const MAX_SHOES = 5_000
const RANK_ORDER = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K']
const SUIT_ORDER = ['c', 'd', 'h', 's']

export async function compareStrategies(
  request: StrategyComparisonRequest,
  onProgress?: (progress: StrategyComparisonProgress) => void,
): Promise<StrategyComparisonResult> {
  validateRequest(request)
  const shoe = request.shoe ?? originalShoe
  const basicRunner = createRunner('basic-strategy', request.seed, shoe)
  const thresholdRunner = createRunner('hit-below-17', request.seed, shoe)
  const basicShoes: ShoeResult[] = []
  const thresholdShoes: ShoeResult[] = []

  for (let index = 0; index < request.shoes; index += 1) {
    basicShoes.push(basicRunner.playNextShoe(request.openingWagerCents))
    thresholdShoes.push(thresholdRunner.playNextShoe(request.openingWagerCents))
    onProgress?.({ completedShoes: index + 1, totalShoes: request.shoes })
    await yieldToBrowser()
  }

  const basicStrategy = summarizePolicy(
    'basic-strategy',
    'Basic strategy chart',
    basicShoes,
  )
  const hitBelow17 = summarizePolicy(
    'hit-below-17',
    'Hit below 17',
    thresholdShoes,
  )
  const pairedDifferences = basicShoes.map((shoe, index) => (
    shoe.netProfitCents / shoe.roundsPlayed -
    thresholdShoes[index].netProfitCents / thresholdShoes[index].roundsPlayed
  ))
  const pairedSummary = meanAndConfidenceInterval(pairedDifferences)

  return {
    seed: request.seed,
    shoes: request.shoes,
    openingWagerCents: request.openingWagerCents,
    model: `Blackjack game engine · common seeded ${shoe.deckCount}-deck shoes`,
    rules: `${shoe.deckCount} deck${shoe.deckCount === 1 ? '' : 's'} · ${ruleSummary(shoe.casino ?? standardRules)} · ${percent(shoe.penetration)} cut card`,
    basicStrategy,
    hitBelow17,
    pairedDifferencePerOpeningWagerCents: pairedSummary.mean,
    pairedDifferenceConfidenceInterval95Cents: pairedSummary.interval,
  }
}

function createRunner(policy: ComparisonPolicyId, seed: number, rules: ShoeRules): StrategyRunner {
  const engineRandom = seededRandom(seed ^ 0xa5a5a5a5)
  const shoeRandom = seededRandom(seed)
  const game = withSeededRandom(engineRandom, () => createGame(undefined, rules))
  game.player.balance = SIMULATION_BANKROLL_CENTS
  let completedShoes = 0
  shuffleCards(game.shoe.cards, shoeRandom)
  game.shoe.currentCardIndex = game.shoe.cards.length - 1

  game.on(Event.Shuffle, () => {
    shuffleCards(game.shoe.cards, shoeRandom)
    game.shoe.currentCardIndex = game.shoe.cards.length - 1
    completedShoes += 1
  })

  return {
    playNextShoe(openingWagerCents) {
      return withSeededRandom(engineRandom, () => {
        const targetCompletedShoes = completedShoes + 1
        const startingBalanceCents = game.player.balance
        const result: ShoeResult = {
          roundsPlayed: 0,
          playerHands: 0,
          netProfitCents: 0,
          totalWageredCents: 0,
        }

        for (let rounds = 0; rounds < 1_000; rounds += 1) {
          if (game.state.step === GameStep.WaitingForNewGameInput) {
            prepareNextHand(game)
            if (completedShoes >= targetCompletedShoes) {
              result.netProfitCents = game.player.balance - startingBalanceCents
              return result
            }
          }

          beginHand(game, openingWagerCents)
          let table = snapshotGame(game)
          if (table.stage === 'insurance') {
            playAction(game, 'declineInsurance')
            table = snapshotGame(game)
          }
          while (table.stage === 'playing') {
            const hand = table.hands[table.focusedHandIndex]
            if (!hand) throw new Error('The comparison simulation could not find the active player hand.')
            const action = chooseAction(policy, table, hand)
            playAction(game, action)
            table = snapshotGame(game)
          }
          if (table.stage !== 'settled') {
            throw new Error(`The comparison simulation stopped in unexpected stage "${table.stage}".`)
          }

          result.roundsPlayed += 1
          result.playerHands += table.hands.length
          result.totalWageredCents += table.hands.reduce((sum, handView) => sum + handView.betCents, 0)
          if (game.player.balance < 0) throw new Error('The comparison simulation bankroll became negative.')
        }

        throw new Error('A simulated shoe exceeded 1,000 rounds without reaching its cut-card shuffle.')
      })
    },
  }
}

function chooseAction(
  policy: ComparisonPolicyId,
  table: ReturnType<typeof snapshotGame>,
  hand: ReturnType<typeof snapshotGame>['hands'][number],
): PlayerAction {
  if (policy === 'hit-below-17') return hand.total < 17 ? 'hit' : 'stand'
  const recommendation = recommendBasicStrategy(createPublicGameState(table), hand).action
  return toPlayerAction(recommendation)
}

function toPlayerAction(action: StrategyAction): PlayerAction {
  if (action === 'hit' || action === 'stand' || action === 'double' || action === 'split' || action === 'surrender') return action
  throw new Error(`Unsupported action "${action}" in the basic-strategy comparison policy.`)
}

function summarizePolicy(
  id: ComparisonPolicyId,
  label: string,
  shoes: ShoeResult[],
): StrategyPolicyResult {
  const roundsPlayed = shoes.reduce((sum, shoe) => sum + shoe.roundsPlayed, 0)
  const netProfitCents = shoes.reduce((sum, shoe) => sum + shoe.netProfitCents, 0)
  const totalWageredCents = shoes.reduce((sum, shoe) => sum + shoe.totalWageredCents, 0)
  const meanProfitPerOpeningWagerCents = netProfitCents / roundsPlayed
  const residuals = shoes.map((shoe) => (
    shoe.netProfitCents - meanProfitPerOpeningWagerCents * shoe.roundsPlayed
  ))
  const standardError = roundsPlayed > 0 && shoes.length > 1
    ? Math.sqrt((shoes.length / (shoes.length - 1)) * residuals.reduce((sum, value) => sum + value ** 2, 0)) / roundsPlayed
    : 0

  return {
    id,
    label,
    roundsPlayed,
    playerHands: shoes.reduce((sum, shoe) => sum + shoe.playerHands, 0),
    netProfitCents,
    totalWageredCents,
    meanProfitPerOpeningWagerCents,
    confidenceInterval95Cents: {
      lower: meanProfitPerOpeningWagerCents - 1.96 * standardError,
      upper: meanProfitPerOpeningWagerCents + 1.96 * standardError,
    },
    returnOnTotalWagered: totalWageredCents > 0 ? netProfitCents / totalWageredCents : 0,
  }
}

function meanAndConfidenceInterval(values: number[]): {
  mean: number
  interval: { lower: number; upper: number }
} {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance = values.length > 1
    ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)
    : 0
  const margin = 1.96 * Math.sqrt(variance / values.length)
  return { mean, interval: { lower: mean - margin, upper: mean + margin } }
}

export function shuffleCards<T extends { attributes(): { rank: string; suit: string } }>(
  cards: T[],
  random: () => number,
): void {
  const rankIndex = new Map(RANK_ORDER.map((rank, index) => [rank, index]))
  const suitIndex = new Map(SUIT_ORDER.map((suit, index) => [suit, index]))
  cards.sort((left, right) => {
    const leftCard = left.attributes()
    const rightCard = right.attributes()
    return (rankIndex.get(leftCard.rank) ?? 0) - (rankIndex.get(rightCard.rank) ?? 0) ||
      (suitIndex.get(leftCard.suit) ?? 0) - (suitIndex.get(rightCard.suit) ?? 0)
  })
  for (let index = cards.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[cards[index], cards[swapIndex]] = [cards[swapIndex], cards[index]]
  }
}

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function withSeededRandom<T>(random: () => number, operation: () => T): T {
  const originalRandom = Math.random
  Math.random = random
  try {
    return operation()
  } finally {
    Math.random = originalRandom
  }
}

function validateRequest(request: StrategyComparisonRequest): void {
  if (!Number.isSafeInteger(request.seed) || request.seed < 0 || request.seed > 0xffff_ffff) {
    throw new RangeError('The comparison seed must be an unsigned 32-bit integer.')
  }
  if (!Number.isSafeInteger(request.shoes) || request.shoes < 30 || request.shoes > MAX_SHOES) {
    throw new RangeError(`The comparison must use between 30 and ${MAX_SHOES} shoes.`)
  }
  if (
    !Number.isSafeInteger(request.openingWagerCents) ||
    request.openingWagerCents < 1_000 ||
    request.openingWagerCents > 100_000
  ) {
    throw new RangeError('The opening wager must be between $10 and $1,000 in whole cents.')
  }
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}
