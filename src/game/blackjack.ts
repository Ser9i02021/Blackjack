import { Game, GameStep } from '@blackjacktrainer/blackjack-simulator'
import { originalShoe, shuffleAt, validShoe, type ShoeRules } from './shoe'

const engineRules = new WeakMap<Game, ShoeRules>()

const EngineMove = {
  insure: 0,
  double: 1,
  hit: 2,
  declineInsurance: 3,
  split: 4,
  stand: 5,
} as const

export type PlayerAction = keyof typeof EngineMove
export type TableStage = 'betting' | 'insurance' | 'playing' | 'settled'

export interface CardView {
  id: string
  faceUp: boolean
  rank: string | null
  suit: string | null
}

export interface HandView {
  id: string
  betCents: number
  cards: CardView[]
  total: number
  isSoft: boolean
  blackjack: boolean
  busted: boolean
  allowDouble: boolean
  allowSplit: boolean
  allowSurrender: boolean
  splitCount: number
  fromSplit: boolean
  fromAceSplit: boolean
  hasAces: boolean
  winner: 'player' | 'dealer' | 'push' | null
  isFocused: boolean
}

export interface TableSnapshot {
  shoeRules?: ShoeRules
  stage: TableStage
  dealerCards: CardView[]
  dealerTotal: number | null
  dealerBlackjack: boolean
  dealerBusted: boolean
  hands: HandView[]
  balanceCents: number
  cardsRemaining: number
  focusedHandIndex: number
}

interface CardLike {
  attributes(): { id: string; rank: string; suit: string }
  showingFace: boolean
}

const winnerLabels = ['player', 'dealer', 'push'] as const

export function createGame(bankrollCents = 100_000, rules: ShoeRules = originalShoe): Game {
  if (!validShoe(rules)) throw new RangeError('Invalid shoe settings.')
  const game = new Game({
    allowDoubleAfterSplit: true,
    allowLateSurrender: false,
    allowResplitAces: false,
    blackjackPayout: 0,
    deckCount: rules.deckCount,
    hitSoft17: false,
    maxHandsAllowed: 4,
    maximumBet: 100_000,
    minimumBet: 1_000,
    penetration: rules.penetration,
    playerBankroll: bankrollCents,
  })
  engineRules.set(game, { deckCount: rules.deckCount, penetration: rules.penetration })
  return game
}

export function cardView(card: CardLike): CardView {
  const attributes = card.attributes()

  if (!card.showingFace) {
    return { id: attributes.id, faceUp: false, rank: null, suit: null }
  }

  return {
    id: attributes.id,
    faceUp: true,
    rank: attributes.rank,
    suit: attributes.suit,
  }
}

export function snapshotGame(game: Game): TableSnapshot {
  const stage = game.state.step === GameStep.WaitingForInsuranceInput
    ? 'insurance'
    : game.state.step === GameStep.WaitingForPlayInput
      ? 'playing'
      : game.state.step === GameStep.WaitingForNewGameInput
        ? 'settled'
        : 'betting'

  const hands = game.player.hands.map((hand, index) => {
    const winner = game.player.handWinner.get(hand.id)

    return {
      id: hand.id,
      betCents: hand.betAmount,
      cards: hand.cards.map(cardView),
      total: hand.cardTotal,
      isSoft: hand.isSoft,
      blackjack: hand.blackjack,
      busted: hand.busted,
      allowDouble: hand.allowDouble,
      allowSplit: hand.allowSplit,
      allowSurrender: hand.allowSurrender,
      splitCount: hand.splitCount,
      fromSplit: hand.fromSplit,
      fromAceSplit: hand.fromAceSplit,
      hasAces: hand.hasAces,
      winner: winner === undefined ? null : winnerLabels[winner] ?? null,
      isFocused: index === game.state.focusedHandIndex,
    }
  })

  const dealerCards = game.dealer.cards.map(cardView)
  const allDealerCardsVisible = dealerCards.every((card) => card.faceUp)

  return {
    stage,
    shoeRules: engineRules.get(game),
    dealerCards,
    dealerTotal: dealerCards.length > 0 && allDealerCardsVisible ? game.dealer.cardTotal : null,
    dealerBlackjack: game.dealer.blackjack,
    dealerBusted: game.dealer.busted,
    hands,
    balanceCents: game.player.balance,
    cardsRemaining: game.shoe.currentCardIndex + 1,
    focusedHandIndex: game.state.focusedHandIndex,
  }
}

export function availableActions(game: Game): PlayerAction[] {
  if (game.state.step === GameStep.WaitingForInsuranceInput) {
    return [
      ...(game.player.balance >= game.betAmount / 2 ? ['insure' as const] : []),
      'declineInsurance',
    ]
  }

  if (game.state.step !== GameStep.WaitingForPlayInput) {
    return []
  }

  const hand = game.focusedHand
  return legalPlayActions(hand, hand.betAmount, game.player.balance)
}

export function legalPlayActions(
  hand: Pick<HandView, 'allowDouble' | 'allowSplit'>,
  wagerCents: number,
  balanceCents: number,
): Array<'hit' | 'stand' | 'double' | 'split'> {
  const actions: Array<'hit' | 'stand' | 'double' | 'split'> = ['hit', 'stand']
  if (balanceCents >= wagerCents) {
    if (hand.allowDouble) actions.push('double')
    if (hand.allowSplit) actions.push('split')
  }
  return actions
}

export function beginHand(game: Game, betCents: number): void {
  game.betAmount = betCents
  prepareNextHand(game)
  advanceToDecision(game)
}

// The simulator shares settings between instances, including comparison runs.
function activate(game: Game) {
  const rules = engineRules.get(game) ?? originalShoe
  Object.assign(game.settings, rules)
  return rules
}

export function prepareNextHand(game: Game): void {
  const rules = activate(game)
  if (game.state.step === GameStep.WaitingForNewGameInput) {
    // The engine uses a strict inequality. Put its threshold halfway
    // between adjacent cards so an exact cut also triggers a shuffle.
    game.settings.penetration = (shuffleAt(rules) - 0.5) / game.shoe.cards.length
    try {
      game.step(EngineMove.stand)
    } finally {
      game.settings.penetration = rules.penetration
    }
  }
}

export function playAction(game: Game, action: PlayerAction): void {
  activate(game)
  game.step(EngineMove[action])
  advanceToDecision(game)
}

function advanceToDecision(game: Game): void {
  for (let steps = 0; steps < 20; steps += 1) {
    const step = game.state.step
    // A second ace can leave the engine waiting on a one-card-only split hand.
    // Its only transition is to finish the hand when resplitting is forbidden.
    if (step === GameStep.WaitingForPlayInput && game.focusedHand.fromAceSplit && !game.focusedHand.allowSplit) {
      game.step(EngineMove.stand)
      continue
    }

    if (
      step === GameStep.WaitingForInsuranceInput ||
      step === GameStep.WaitingForPlayInput ||
      step === GameStep.WaitingForNewGameInput
    ) {
      return
    }

    game.step()
  }

  throw new Error('The game did not reach a player decision.')
}