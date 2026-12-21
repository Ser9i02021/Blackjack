import { originalShoe, practiceBounds, type ShoeRules } from './shoe'
import { possibleCounts, priorCards, type CountTarget } from './practiceCount'
import { beginHand, cardView, createGame } from './blackjack'
import { seededRandom, shuffleCards } from './simulation/strategyComparison'

export const suits = { h: '♥', d: '♦', s: '♠', c: '♣' }
export const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K']

export interface PracticeDeal {
  title: string
  hint: string
  // Engine draw order. A blank slot takes the next unreserved card.
  cards: [string, string, string, string, string, string]
  bankroll: number
  wager: number
  seed: number
  hiLoDrill?: boolean
  target?: CountTarget
}

const aces: PracticeDeal = {
  title: 'Split available',
  hint: 'With $10 left, you can match the $10 wager. Look for Split in the action panel.',
  cards: ['Ah', '3c', 'As', '9d', '8h', '6d'],
  bankroll: 2000,
  wager: 1000,
  seed: 21,
}

export const ruleExamples: PracticeDeal[] = [
  {
    ...aces, title: 'Natural blackjack', bankroll: 10000,
    cards: ['Ah', '6c', 'Ks', '9d', '8s', '4h'],
    hint: 'Start with $100. A $10 blackjack leaves you with $115 at 3:2 or $112 at 6:5.',
  },
  {
    ...aces, title: 'Dealer soft 17', bankroll: 10000,
    cards: ['Th', '6c', '8s', 'Ad', '4h', '3d'],
    hint: 'Stand on 18. The dealer has A + 6. You win against S17. Under H17 the dealer draws a four for 21.',
  },
  {
    ...aces, title: 'Late surrender', bankroll: 10000,
    cards: ['Th', 'Tc', '6s', '9d', '4h', '8d'],
    hint: 'Enable late surrender. Surrender hard 16 against a ten to recover $5 of your $10 wager.',
  },
  {
    ...aces, title: 'Double after split', bankroll: 10000,
    cards: ['8h', '6c', '8s', '9d', '3h', '2d'],
    hint: 'Split the eights. On the first hand you have 11. Check whether Double is available.',
  },
  {
    ...aces, title: 'Insurance', bankroll: 10000,
    cards: ['Ah', 'Ac', 'Ks', '9d', '4h', '8d'],
    hint: 'Your blackjack beats the dealer’s 20. Compare your balance with and without insurance at each payout.',
  },
  {
    ...aces, title: 'Soft 18 vs 2', bankroll: 10000,
    cards: ['Ah', '2c', '7s', '9d', '3h', '8d'],
    hint: 'With two or more decks and doubling on any two cards, compare the coach’s advice. Stand under S17 and double under H17.',
  },
  ...[3000, 4000].map((bankroll): PracticeDeal => ({
    ...aces, bankroll, title: bankroll === 3000 ? 'One double left' : 'Two doubles left',
    cards: ['8h', '6c', '8s', '7d', '2d', '3h'],
    hint: 'Use six decks, double after split and double on any two. Select Composition and split. Compare the 10 and 11 against 6 with $30 and $40 starting balances.',
  })),
  ...['4', '5'].map((middle): PracticeDeal => ({
    ...aces, title: 'Last split · 8 + ' + middle, bankroll: 8000, seed: 145,
    cards: ['8h', 'Tc', '8s', '7d', '8d', middle+'h'],
    hint: 'Use the standard six-deck table and Composition mode. Split twice to see two pairs of eights sharing the last split. Compare the two examples.',
  })),
]

export const countPresets: PracticeDeal[] = [-3, 3].map((running) => ({
  title: running < 0 ? 'Low count' : 'High count',
  hint: 'Compare hard 16 against a ten in both examples. The opening cards and wager stay the same.',
  cards: ['Th', 'Tc', '6s', '9d', '4h', '8d'],
  bankroll: 10000, wager: 1000, seed: 5, target: { running, remaining: 26 },
}))

export const presets: PracticeDeal[] = [
  aces,
  {
    ...aces, title: 'One cent short', bankroll: 1999,
    hint: 'With $9.99 left, you cannot match the $10 wager. The coach should suggest Hit.',
  },
  {
    ...aces, title: 'Third ace', bankroll: 10000,
    cards: ['Ah', '3c', 'As', '9d', '8h', 'Ad'],
    hint: 'Choose Split. The second hand gets another ace. To split again, enable Resplit aces and allow at least three hands.',
  },
]

export function countExamples(shoe: ShoeRules): PracticeDeal[] {
  const remaining = Math.max(practiceBounds(shoe).min, 26 * shoe.deckCount)
  return countPresets.map((deal, i) => ({
    ...deal, seed: shoe.deckCount === 1 ? deal.seed : 1, target: { remaining, running: (i ? 1 : -1) * Math.round(6 * remaining / 52) },
  }))
}

export function compositionExamples(shoe: ShoeRules): PracticeDeal[] {
  const remaining = Math.max(practiceBounds(shoe).min, 26 * shoe.deckCount)
  return [0, 11].map((seed,i) => ({
    title: i ? 'Zero count B' : 'Zero count A',
    hint: 'Choose Composition. At the standard six-deck table, compare the same 16 against 10 at a zero count. Expand Unseen cards to see which ranks differ.',
    cards: ['Th', 'Tc', '6s', '7d', '', ''],
    wager: 1000, bankroll: 8000, target: { running: 0, remaining }, seed,
  }))
}

export function validateDeal(deal: PracticeDeal, shoe = originalShoe): string | null {
  const selected = deal.cards.filter(Boolean)
  if (deal.cards.slice(0, 3).some((card) => !card)) return 'Choose two player cards and the dealer upcard.'
  if (selected.some((card) => !/^[A2-9TJQK][hdsc]$/.test(card))) return 'Choose a valid card.'
  if (selected.some((code) => selected.filter((other) => other === code).length > shoe.deckCount)) {
    return shoe.deckCount === 1 ? 'Each card can appear only once. Choose another suit or rank.'
      : `There are only ${shoe.deckCount} copies of each card in this shoe.`
  }
  if (!Number.isSafeInteger(deal.wager) || deal.wager < 1000 || deal.wager > 50000 || deal.wager % 2) {
    return 'Use a wager from $10 to $500 in even cents so half the wager is a whole number of cents.'
  }
  if(shoe.casino?.blackjackPayout==='6:5'&&deal.wager%10)return 'Use a multiple of 10 cents so 6:5 and half-bet payouts settle in whole cents.'
  if (!Number.isSafeInteger(deal.bankroll) || deal.bankroll < deal.wager) return 'Your starting balance must cover the first wager.'
  if (deal.target && !possibleCounts(deal.cards, deal.target.remaining, shoe).includes(deal.target.running)) {
    return 'Choose a reachable count for these cards and shoe depth.'
  }
  return null
}

export function createPracticeGame(deal: PracticeDeal, rules = originalShoe) {
  return createPracticeRound(deal, rules).game
}

export function createPracticeRound(deal: PracticeDeal, rules = originalShoe) {
  const error = validateDeal(deal, rules)
  if (error) throw new RangeError(error)
  const game = createGame(deal.bankroll, rules)
  const shoe = game.shoe.cards
  const random = seededRandom(deal.seed)
  shuffleCards(shoe, random)
  // Reserve all requested cards before filling any unspecified slots.
  const pool = [...shoe]
  const slots = deal.cards.slice(0, 4 + (deal.target?.remaining ?? 2))
  const reserved = slots.map((code) => {
    if (!code) return null
    const index = pool.findIndex((card) => {
      const { rank, suit } = card.attributes()
      return rank + suit === code
    })
    if (index < 0) throw new Error('The requested card is missing from the shoe.')
    return pool.splice(index, 1)[0]
  })
  const previous = deal.target ? priorCards(pool, deal.cards, deal.target, random, rules) : []
  const removed = new Set(previous)
  const rest = pool.filter((card) => !removed.has(card))
  if (deal.target) shuffleCards(rest, random)
  const first = reserved.map((card) => card ?? rest.pop()!)
  shoe.splice(0, shoe.length, ...rest, ...first.reverse(), ...previous.reverse())
  const history = previous.map(() => cardView(game.shoe.drawCard()))
  beginHand(game, deal.wager)
  return { game, history }
}

export function deviationExamples(shoe: ShoeRules): PracticeDeal[] {
  const examples: PracticeDeal[] = []
  function add(title:string, fraction:number, running:number, ranks:string, hint:string) {
    const remaining = Math.round(52*shoe.deckCount*(1-fraction))
    const deal:PracticeDeal = {
      title, hint, hiLoDrill:true, target:{remaining,running}, seed:93,
      cards:[ranks[0]+'h',ranks[1]+'c',ranks[2]+'s','7d','',''], bankroll:10000,wager:1000,
    }
    if (remaining>=23 && !validateDeal(deal,shoe)) examples.push(deal)
  }
  for(const depth of [25,50,75]) {
    add('12 vs 3 · '+depth+'%',depth/100,4,'T32','Keep the running count at +4. Compare the three shoe depths on a six-deck table. Watch how dividing by fewer decks changes the decision.')
  }
  for(const running of [0,2]) {
    add('16 vs 10 · RC '+(running?'+2':'0'),.5,running,'TT6','Use six decks with surrender off. Both examples show a true count of zero after truncation. Compare the full count and the two returns.')
  }
  add('12 vs 5 · negative count',.75,-4,'T52','Compare the index with the full calculation at a negative running count.')
  add('Tens vs 6 · split',.5,3*shoe.deckCount,'T6T','Compare splitting with keeping 20. Check how the remaining balance and hand limit affect resplitting.')
  add('Insurance vs ace',.5,2*shoe.deckCount,'TA6','Enable insurance. Compare the chance of a ten with the break-even probability before the dealer checks.')
  add('15 vs 10 · surrender',.5,shoe.deckCount,'TT5','Enable late surrender and compare the half-wager loss with the other choices.')
  if (shoe.deckCount===6) {
    const drill:PracticeDeal = {
      title:'15 vs 10 · plan the hit',hiLoDrill:true,seed:93,
      hint:'Use S17 and turn off surrender. Open “If you hit next” and check the ace row. Hit once and compare the new recommendation with the plan.',
      cards:['5h','Tc','Ts','7d','Ad',''],bankroll:10000,wager:1000,target:{remaining:156,running:11},
    }
    const followUps:PracticeDeal[] = [
      drill,
      {
        ...drill, title:'10 vs 10 · two hits', cards:['2h','Tc','8s','7d','2d','4s'],
        target:{remaining:156,running:10},
        hint:'Use six decks, S17 and double any two. Compare Hit with Double. Take the two and then the four. Check the updated count at 12 and 16.',
      },
      ...[156,52].map((remaining):PracticeDeal=>({
        ...drill, title:'14 vs 10 · '+remaining+' left',cards:['4h','Tc','Ts','7d','Ad','As'],
        target:{remaining,running:remaining===156?9:3},
        hint:'Use S17 and late surrender. Choose Deep penetration for 52 cards left. Compare Hit with Surrender, then follow the two aces.',
      })),
    ]
    for(const bankroll of [10000,2000])followUps.push({
      ...drill, title:bankroll===10000?'Tens vs 6 · four hands':'Tens vs 6 · last wager',
      hint:bankroll===10000
        ? 'Use S17, double after split and a four-hand limit. Split the tens. Follow the coach and watch how each new pair affects the remaining split slots.'
        : 'Start with $20 and bet $10. Split the tens. Check which actions are still available after you commit the last $10.',
      cards:['Th','6c','Ts','7d','Td','8d'],seed:0,bankroll,target:{remaining:156,running:18},
    })
    followUps.push({
      ...drill, title:'Tens vs 6 · the waiting 12',seed:0,bankroll:2000,
      cards:['Th','6c','Ts','7d','6d','2d'],target:{remaining:156,running:-3},
      hint:'Experiment with two deliberate departures. Split against the advice, then compare two runs. Stand on 16 in one run and hit it in the other. Does the coach change its advice for the 12?',
    })
    if(shoe.casino?.insurance!==false){
      for(const [title,seed] of [['fewer tens',3],['break even',1],['more tens',0]] as const){
        followUps.push({...drill,title:'Insurance · '+title,seed,cards:['Th','Ac','6s','7d','',''],target:{remaining:155,running:9},
          hint:'Compare all three insurance drills. Each starts at +9 with 155 cards left. Switch from Hi-Lo deviations to Composition to see what counting the tens adds.'})
      }
      followUps.push({...drill,title:'Insurance · natural',cards:['Ah','Ac','Ts','7d','',''],target:{remaining:156,running:12},
        hint:'Compare the two possible profits at 3:2. Change the payout to 6:5 and check whether insurance still locks in the same amount.'})
    }
    followUps.push({
      ...drill, title:'Two 12s · shared information',seed:1,bankroll:2000,
      cards:['Th','6c','Ts','7d','2h','2s'],target:{remaining:158,running:-4},
      hint:'Experiment only. Use six decks and S17. Stand is best on 20. Deliberately split once to reach two 12s. Compare standing and hitting on the first 12, then check the advice on the second.',
    })
    for(const running of [12,14])followUps.push({
      ...drill,title:'Tens vs 6 · RC +'+running,cards:['Th','6c','Ts','7d','',''],
      target:{remaining:156,running},
      hint:'With six decks and S17, compare +12 and +14 at 156 cards left. Both truncate to +4. Watch the difference between splitting and keeping 20.',
    })
    for(const deal of followUps)if(!validateDeal(deal,shoe))examples.push(deal)
  }
  return examples
}
