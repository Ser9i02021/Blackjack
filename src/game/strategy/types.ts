import type { DoubleRule, Payout } from '../casinoRules'
import type { HandView, TableSnapshot } from '../blackjack'

export type StrategyMode = 'classic' | 'basic' | 'composition' | 'hi-lo-deviations' | 'card-counting' | 'mathematical-analysis' | 'exam'
export type StrategyAction = 'hit' | 'stand' | 'double' | 'split' | 'surrender' | 'insure' | 'decline-insurance'
export type HandClassification = 'hard' | 'soft' | 'pair'
export type CountConversion = 'floor' | 'truncate' | 'round'
export type CountingSystemId = 'hilo' | 'ko' | 'reko' | 'red-seven' | 'hi-opt-i' | 'hi-opt-ii' | 'omega-ii' | 'zen' | 'wong-halves' | 'ace-five'

export interface PublicCard {
  id: string
  rank: string | null
  suit: string | null
}

export interface PublicGameState {
  rules: {
    deckCount: number
    hitSoft17: boolean
    blackjackPayout: Payout
    doubleRule?: DoubleRule
    doubleAfterSplit: boolean
    maxSplitHands: number
    resplitAces: boolean
    hitSplitAces: boolean
    lateSurrender: boolean
    insurance: boolean
    insurancePayout: '2:1'
    shufflePenetration: number
  }
  dealerUpcard: PublicCard | null
  dealerCardsVisible: PublicCard[]
  hands: HandView[]
  focusedHandIndex: number
  stage: TableSnapshot['stage']
  bankrollCents: number
  cardsRemaining: number
  deckPenetration: number
  exposedCards: PublicCard[]
}

export interface StrategyRecommendation {
  action: StrategyAction
  handClassification: HandClassification
  handType: string
  concise: string
  detailed: string
  legalAlternatives: StrategyAction[]
  compositionNote: string
  source: string
}

export interface CountObservation {
  rank: string
  suit: string
  id: string
}
