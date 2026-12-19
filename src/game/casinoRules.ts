export type Payout = '3:2' | '6:5'
export type DoubleRule = 'any' | '9-11' | '10-11'

export interface CasinoRules {
  blackjackPayout: Payout
  hitSoft17: boolean
  doubleRule: DoubleRule
  doubleAfterSplit: boolean
  maxSplitHands: number
  resplitAces: boolean
  lateSurrender: boolean
  insurance: boolean
}

export const standardRules: CasinoRules = {
  blackjackPayout: '3:2',
  hitSoft17: false,
  doubleRule: 'any',
  doubleAfterSplit: true,
  maxSplitHands: 4,
  resplitAces: false,
  lateSurrender: false,
  insurance: true,
}

export function validRules(value: unknown): value is CasinoRules {
  const rules = value as CasinoRules | null
  return !!rules && ['3:2', '6:5'].includes(rules.blackjackPayout) &&
    ['any', '9-11', '10-11'].includes(rules.doubleRule) &&
    [2, 3, 4].includes(rules.maxSplitHands) &&
    [rules.hitSoft17, rules.doubleAfterSplit, rules.resplitAces, rules.lateSurrender, rules.insurance]
      .every((flag) => typeof flag === 'boolean')
}

export function payoutRate(payout: Payout) {
  return payout === '6:5' ? 6 / 5 : 3 / 2
}

export function canDoubleTotal(rule: DoubleRule = 'any', total: number, soft: boolean) {
  return rule === 'any' || (!soft && total <= 11 && total >= (rule === '10-11' ? 10 : 9))
}

export function ruleSummary(rules: CasinoRules) {
  return [
    rules.hitSoft17 ? 'H17' : 'S17', rules.blackjackPayout,
    rules.doubleAfterSplit ? 'DAS' : 'no DAS',
    rules.doubleRule === 'any' ? 'double any two' : 'double hard ' + rules.doubleRule,
    rules.lateSurrender ? 'late surrender' : 'no surrender',
    rules.maxSplitHands + ' hand limit',
    rules.resplitAces && rules.maxSplitHands > 2 ? 'resplit aces' : 'no resplitting aces',
    rules.insurance ? 'insurance offered' : 'no insurance',
  ].join(' · ')
}
