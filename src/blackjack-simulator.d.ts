declare module '@blackjacktrainer/blackjack-simulator' {
  export const Event: {
    Change: 0
    HandWinner: 1
    CreateRecord: 2
    Shuffle: 3
    ResetState: 4
  }

  export const GameStep: {
    PlayHandsLeft: 0
    PlayHandsRight: 1
    Start: 2
    WaitingForInsuranceInput: 3
    WaitingForNewGameInput: 4
    WaitingForPlayInput: 5
  }

  interface GameSettings {
    allowDoubleAfterSplit: boolean
    allowLateSurrender: boolean
    allowResplitAces: boolean
    blackjackPayout: number
    deckCount: number
    hitSoft17: boolean
    maxHandsAllowed: number
    maximumBet: number
    minimumBet: number
    penetration?: number
    playerBankroll: number
  }

  interface CardAttributes {
    id: string
    rank: string
    showingFace: boolean
    suit: string
  }

  interface EngineCard {
    attributes(): CardAttributes
    flip(): void
    showingFace: boolean
    value: number
  }

  interface EngineHand {
    incrementTotalsForCard(card: EngineCard): void
    allowDouble: boolean
    allowSplit: boolean
    allowSurrender: boolean
    betAmount: number
    blackjack: boolean
    busted: boolean
    cardTotal: number
    cards: EngineCard[]
    fromAceSplit: boolean
    fromSplit: boolean
    hasAces: boolean
    id: string
    isSoft: boolean
    splitCount: number
  }

  interface EnginePlayer {
    balance: number
    handWinner: Map<string, number>
    hands: EngineHand[]
  }

  interface EngineDealer {
    blackjack: boolean
    busted: boolean
    cardTotal: number
    cards: EngineCard[]
    firstHand: EngineHand
    upcard: EngineCard
  }

  interface EngineShoe {
    drawCard(): EngineCard
    cards: EngineCard[]
    currentCardIndex: number
  }

  export class Game {
    resetState(): void
    on(event: number, listener: (...args: unknown[]) => void): void
    removeListener(event: number, listener: (...args: unknown[]) => void): void
    constructor(settings: GameSettings)
    betAmount: number
    dealer: EngineDealer
    focusedHand: EngineHand
    player: EnginePlayer
    settings: GameSettings
    shoe: EngineShoe
    state: {
      focusedHandIndex: number
      step: number
    }
    step(input?: number): number
  }
}