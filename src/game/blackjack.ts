import { canDoubleTotal, standardRules } from './casinoRules'
import { Game, GameStep } from '@blackjacktrainer/blackjack-simulator'
import { originalShoe, shuffleAt, validShoe, type ShoeRules } from './shoe'

const engineRules = new WeakMap<Game, ShoeRules>()

const surrendered = new WeakSet<Game>()

function engineSettings(shoe: ShoeRules) {
  const rules = shoe.casino ?? standardRules
  return {
    deckCount: shoe.deckCount,
    penetration: shoe.penetration,
    allowDoubleAfterSplit: rules.doubleAfterSplit,
    allowLateSurrender: rules.lateSurrender,
    allowResplitAces: rules.resplitAces,
    blackjackPayout: rules.blackjackPayout === '6:5' ? 1 : 0,
    hitSoft17: rules.hitSoft17,
    maxHandsAllowed: rules.maxSplitHands,
  }
}

const EngineMove = {
  insure: 0,
  double: 1,
  hit: 2,
  declineInsurance: 3,
  split: 4,
  stand: 5,
  surrender: 6,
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
  surrendered?: boolean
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
    ...engineSettings(rules),
    maximumBet: 100_000,
    minimumBet: 1_000,
    playerBankroll: bankrollCents,
  })
  engineRules.set(game, { ...rules })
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

// The engine checks split depth per hand. The table limit applies to the
// entire round, including splits on separate branches.
function permissions(game: Game, hand: Game['focusedHand']) {
  const rules = engineRules.get(game)?.casino ?? standardRules
  return {
    allowDouble: hand.allowDouble && !hand.fromAceSplit &&
      (!hand.fromSplit || rules.doubleAfterSplit) && canDoubleTotal(rules.doubleRule, hand.cardTotal, hand.isSoft),
    allowSplit: hand.allowSplit && game.player.hands.length < rules.maxSplitHands,
    allowSurrender: hand.allowSurrender && !hand.fromSplit && !hand.blackjack &&
      game.state.step === GameStep.WaitingForPlayInput,
    fromAceSplit: hand.fromAceSplit,
  }
}

export function snapshotGame(game: Game): TableSnapshot {
  activate(game)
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
      ...permissions(game, hand),
      surrendered: surrendered.has(game),
      splitCount: hand.splitCount,
      fromSplit: hand.fromSplit,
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
  activate(game)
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
  return legalPlayActions(permissions(game, hand), hand.betAmount, game.player.balance)
}

export function legalPlayActions(
  hand: Pick<HandView, 'allowDouble' | 'allowSplit'> & Partial<Pick<HandView, 'allowSurrender' | 'fromAceSplit'>>,
  wagerCents: number,
  balanceCents: number,
) {
  const actions: Array<'hit' | 'stand' | 'double' | 'split' | 'surrender'> = hand.fromAceSplit ? ['stand'] : ['hit', 'stand']
  if (balanceCents >= wagerCents) {
    if (hand.allowDouble) actions.push('double')
    if (hand.allowSplit) actions.push('split')
  }
  if (hand.allowSurrender) actions.push('surrender')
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
  Object.assign(game.settings, engineSettings(rules))
  return rules
}

export function prepareNextHand(game: Game): void {
  const rules = activate(game)
  if (game.state.step === GameStep.WaitingForNewGameInput) {
    surrendered.delete(game)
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
  if (!availableActions(game).includes(action)) throw new RangeError('That action is unavailable under the current table rules.')
  const first = game.state.focusedHandIndex
  if (action === 'insure') {
    // The simulator adds insurance chips to the main hand. Keep the side
    // bet separate, settle it on the dealer peek and preserve the main wager.
    game.step(EngineMove.declineInsurance)
    game.player.balance += game.dealer.blackjack ? game.betAmount : -game.betAmount / 2
  } else {
    game.step(EngineMove[action])
  }
  if (action === 'surrender') {
    surrendered.add(game)
    // All bets are settled. Reveal the hole card without drawing out the dealer.
    const hole = game.dealer.cards[0]
    if (!hole.showingFace) {
      game.dealer.firstHand.incrementTotalsForCard(hole)
      hole.flip()
    }
    game.state.step = GameStep.WaitingForNewGameInput
  }
  if (action === 'split' && game.state.step !== GameStep.WaitingForNewGameInput) {
    const hand = game.player.hands[first]
    // The engine advances past a newly dealt pair of aces on the first
    // branch. Restore this decision before playing the other hands.
    if (hand.fromAceSplit && permissions(game, hand).allowSplit && game.player.balance >= hand.betAmount) {
      game.state.focusedHandIndex = first
      game.state.step = GameStep.WaitingForPlayInput
    }
  }
  advanceToDecision(game)
}

function advanceToDecision(game: Game): void {
  for (let steps = 0; steps < 20; steps += 1) {
    const step = game.state.step
    if (step === GameStep.WaitingForInsuranceInput && engineRules.get(game)?.casino?.insurance === false) {
      game.step(EngineMove.declineInsurance)
      continue
    }
    // The simulator auto-finishes 21 on the active hand but can stop for
    // input on a later hand dealt 21 (e.g. ten plus ace after splitting).
    if (step === GameStep.WaitingForPlayInput && game.focusedHand.cardTotal === 21) {
      game.step(EngineMove.stand)
      continue
    }
    // A second ace can leave the engine waiting on a one-card-only split hand.
    // Its only transition is to finish the hand when resplitting is forbidden.
    if (step === GameStep.WaitingForPlayInput && game.focusedHand.fromAceSplit &&
        !availableActions(game).includes('split')) {
      game.step(EngineMove.stand)
      continue
    }

    if (
      step === GameStep.WaitingForInsuranceInput ||
      step === GameStep.WaitingForPlayInput ||
      step === GameStep.WaitingForNewGameInput
    ) {
      if (step === GameStep.WaitingForNewGameInput) game.player.balance = Math.round(game.player.balance)
      return
    }

    game.step()
  }

  throw new Error('The game did not reach a player decision.')
}