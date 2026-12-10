import type { HandView, TableSnapshot } from '../blackjack'

export type StrategyMode = 'classic' | 'basic' | 'composition' | 'card-counting' | 'mathematical-analysis'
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
    deckCount: 1
    hitSoft17: false
    blackjackPayout: '3:2'
    doubleAfterSplit: true
    maxSplitHands: 4
    resplitAces: false
    hitSplitAces: false
    lateSurrender: false
    insurance: true
    insurancePayout: '2:1'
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
