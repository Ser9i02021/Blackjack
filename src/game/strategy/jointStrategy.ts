import { legalPlayActions, type HandView } from '../blackjack'
import { canDoubleTotal } from '../casinoRules'
import { composeRemainingDeck, type ActionEV } from './expectedValue'
import type { PublicGameState } from './types'
import { sharedEightsValues } from './sharedEights'

type Move = ActionEV['action']
export type JointResult = {
  method: 'exact' | 'limited'
  exactTable?: 'shared-eights'
  actions: { action: Move; ev: number }[]
  unseen: number[]
  bustOnHit: number | null
  hands: number
  spare: number
  slots: number
}

class Budget extends Error {}
class ShortShoe extends Error {}

function rank(s: string | null) {
  if (!s) throw new ShortShoe()
  if (s === 'A') return 1
  if (['T', '10', 'J', 'Q', 'K'].includes(s)) return 10
  if (!/^[2-9]$/.test(s)) throw new ShortShoe()
  return Number(s)
}

// A hand keeps its low total (ace = 1), usable ace flag and two-card rights.
type Hand = { low: number; ace: boolean; two: boolean; pair: number; lock: boolean }
function start(h: HandView): Hand {
  const values = h.cards.map(c => rank(c.faceUp ? c.rank : null))
  return {
    low: values.reduce((a,b) => a+b, 0), ace: values.includes(1), two: values.length === 2,
    pair: values.length === 2 && values[0] === values[1] ? values[0] : 0, lock: h.fromAceSplit,
  }
}
function dealt(a: number, b: number): Hand {
  return { low:a+b, ace:a===1 || b===1, two:true, pair:a===b ? a : 0, lock:a===1 }
}
const score = (low: number, ace: boolean) => low + (ace && low <= 11 ? 10 : 0)
const handKey = (h: Hand) => h.low + 32 * (+h.ace + 2 * (+h.two + 2 * (+h.lock + 2 * h.pair)))

// Dealer order matters for stopping and the peek. Enumerate orders once,
// then combine identical multisets. Each distinct order of a given multiset
// has the same probability. Bust is the complement of 17 through 21.
function dealerPaths(up: number, h17: boolean, ban: number) {
  const paths = new Map<string, { cards:number[]; total:number; ways:number }>()
  const stack: number[] = []
  function visit(low: number, ace: boolean) {
    const t = score(low,ace)
    if (t>17 || (t===17 && !(h17 && t!==low))) {
      const cards = [...stack].sort((a,b)=>a-b)
      const key = cards.join(',')
      const row = paths.get(key)
      if (row) row.ways++
      else paths.set(key,{cards,total:t-16,ways:1})
      return
    }
    for (let x=1; x<=10 && low+x<=21; x++) {
      if (!stack.length && x===ban) continue
      stack.push(x)
      visit(low+x,ace||x===1)
      stack.pop()
    }
  }
  visit(up,up===1)
  // Store the distinct prefixes in traversal order. Reuse the product
  // for their shared prefix, including the multiplicity of repeated ranks.
  const rows = [...paths.values()].sort((a,b) => {
    for (let i=0;i<Math.min(a.cards.length,b.cards.length);i++) {
      if (a.cards[i]!==b.cards[i]) return a.cards[i]-b.cards[i]
    }
    return a.cards.length-b.cards.length
  })
  const depth:number[] = [], value:number[] = [], repeat:number[] = [], target:number[] = [], ways:number[] = []
  let prev:number[] = []
  for (const row of rows) {
    let i=0
    while (prev[i]===row.cards[i] && i<row.cards.length) i++
    for (;i<row.cards.length;i++) {
      depth.push(i)
      value.push(row.cards[i])
      repeat.push(i-row.cards.indexOf(row.cards[i]))
      target.push(i===row.cards.length-1 ? row.total : 0)
      ways.push(row.ways)
    }
    prev=row.cards
  }
  const max = Math.max(...depth)+1
  const mass = new Float64Array(max+1)
  return { size:depth.length, max, evaluate(c:number[], n:number) {
    const p = new Float64Array(6)
    mass[0]=1
    for (let i=0;i<depth.length;i++) {
      const j=depth[i]
      const next=mass[j]*(c[value[i]]-repeat[i])/(j ? n-j : n-c[ban])
      mass[j+1]=next
      if (target[i]) p[target[i]]+=next*ways[i]
    }
    p[0]=1-p[1]-p[2]-p[3]-p[4]-p[5]
    return p
  } }
}

// Compare the net return of *all unresolved hands* per original wager.
// A finished hand can be valued when it stops. Later draws cannot change its
// conditional expectation before we see them, even with a shared dealer.
export function analyzeJoint(state: PublicGameState, exactBudget = 6_000_000): JointResult | null {
  const { rules, focusedHandIndex: index } = state
  const active = state.hands[index]
  if (state.stage !== 'playing' || !active || active.betCents <= 0 ||
      !state.dealerUpcard?.rank || state.cardsRemaining < 10) return null
  const unseen = composeRemainingDeck(state)
  const n = unseen.reduce((a,b) => a+b, 0)
  // Unexposed discards, if any, remain exchangeable with the unknown cards.
  if (n < state.cardsRemaining + 1 || state.hands.slice(index).some(h => h.betCents !== active.betCents)) return null
  const spare = Math.floor(state.bankrollCents / active.betCents)
  const slots = rules.maxSplitHands - state.hands.length
  const legal = legalPlayActions(active, active.betCents, state.bankrollCents)
  const pending = state.hands.slice(index)
  const c = [0, ...unseen]
  let left = n
  let id = 0
  // At most four hands, each drawing at most 20 more points. Cache by
  // multiplicities of removed ranks, never by the dealer's actual hole card.
  const digits = c.map((_, i) => 32 ** (i-1))
  const removed = Array<number>(11).fill(0)
  let wide = 0
  function key() { return wide ? removed.join(',') : id }
  function take(x: number) {
    if (++removed[x] === 32) wide++
    c[x]--; left--; id += digits[x]
  }
  function undo(x: number) {
    if (removed[x]-- === 32) wide--
    c[x]++; left++; id -= digits[x]
  }
  const up = rank(state.dealerUpcard.rank)
  const ban = up === 1 ? 10 : up === 10 ? 1 : 0
  if (n === c[ban]) return null
  let work = legal.includes('split') ? exactBudget : exactBudget * 6
  function draw(f: (x: number) => number) {
    const valid = left - c[ban]
    if (left <= 1 || !valid || n-left >= state.cardsRemaining) throw new ShortShoe()
    let sum = 0
    for (let x=1; x<=10; x++) {
      // Average over eligible hidden cards after a negative dealer peek.
      const weight = c[x] * (valid - Number(x !== ban))
      if (!weight) continue
      take(x)
      sum += weight * f(x)
      undo(x)
    }
    return sum / (valid * (left-1))
  }

  const certified = sharedEightsValues(state, unseen)
  if (certified && legal.length === 4 && legal.every(move => move in certified)) {
    const actions = Object.entries(certified).map(([action, ev]) => ({ action: action as Move, ev }))
    actions.sort((a, b) => b.ev - a.ev)
    return {
      method: 'exact', exactTable: 'shared-eights', actions, unseen,
      bustOnHit: draw(x => Number(x > 5)), hands: 3, spare, slots,
    }
  }
  const paths = dealerPaths(up,rules.hitSoft17,ban)
  const dealers = new Map<number|string, Float64Array>()
  function dealer() {
    const k = key()
    const old = dealers.get(k)
    if (old) return old
    if (state.cardsRemaining-(n-left)+1 >= paths.max) {
      work -= paths.size
      if (work < 0) throw new Budget()
      const result = paths.evaluate(c,left)
      dealers.set(k,result)
      return result
    }
    // Final dealer probabilities in order bust, 17, 18, 19, 20, 21.
    const p = new Float64Array(6)
    function visit(low: number, ace: boolean, count: number, mass: number, hole: boolean) {
      if (--work < 0) throw new Budget()
      const t = score(low, ace)
      if (t > 17 || (t === 17 && !(rules.hitSoft17 && t !== low))) {
        p[t>21 ? 0 : t-16] += mass
        return
      }
      const denom = hole ? count-c[ban] : count
      if (!denom || (!hole && n-count-1 >= state.cardsRemaining)) throw new ShortShoe()
      for (let x=1; x<=10; x++) {
        if (!c[x] || (hole && x === ban)) continue
        const prob = c[x] / denom
        c[x]--
        visit(low+x, ace || x===1, count-1, mass*prob, false)
        c[x]++
      }
    }
    visit(up, up===1, left, 1, true)
    dealers.set(k,p)
    return p
  }
  function stand(t: number) {
    if (t>21) return -1
    const p = dealer()
    let net = p[0]
    for (let i=1;i<=5;i++) net += p[i]*Math.sign(t-16-i)
    return net
  }

  const single = Array.from({length:64}, () => new Map<number|string, [number,number]>())
  // The hit branch optimizes every later hit/stand choice. A double receives
  // precisely one card. Neither branch re-opens the two-card options.
  function draws(low: number, ace: boolean): [number,number] {
    const cache = single[low + (ace ? 32 : 0)]
    const k = key()
    const old = cache.get(k)
    if (old) return old
    const one = draw(x => stand(score(low+x, ace || x===1)))
    const extra = draw(x => {
      const l = low+x, a = ace || x===1, t = score(l,a)
      if (t>=21) return 0
      const s = stand(t)
      if (l>=17) {
        // Even winning on every non-busting card may not beat standing.
        let safe = 0
        for (let y=1;y<=21-l;y++) safe += c[y]*(left-c[ban]-Number(y!==ban))
        if (s >= 2*safe/((left-c[ban])*(left-1))-1) return 0
      }
      return Math.max(0, draws(l,a)[0]-s)
    })
    const result: [number,number] = [one+extra,2*one]
    cache.set(k,result)
    return result
  }

  const memo = new Map<string,number>()
  const actions: JointResult['actions'] = []
  // In the restricted policy a later hand ignores extra hits/doubles on
  // earlier hands. Split draws, all visible cards and shared resources still
  // enter the recursion. This gives a feasible policy by exchangeability.
  let limited = false
  function play(queue: Hand[], funds: number, room: number, root = false): number {
    if (!queue.length) return 0
    if (--work < 0 || memo.size > 180_000) throw new Budget()
    const h = queue[0], t = score(h.low,h.ace)
    const k = key()+'|'+queue.map(handKey).join('.')+'|'+funds+'|'+room
    const prior = memo.get(k)
    if (prior !== undefined && !root) return prior
    const rest = queue.slice(1)
    const future = (cost=0) => play(rest, funds-cost, room)
    const finish = stand(t) + future()
    let best = finish
    function consider(action: Move, ev: number) {
      if (root) actions.push({action,ev})
      best = Math.max(best,ev)
    }
    consider('stand',finish)
    if (t<21 && !h.lock) {
      const double = funds>0 && h.two && (root ? legal.includes('double') : rules.doubleAfterSplit) &&
        canDoubleTotal(rules.doubleRule, t, t!==h.low)
      if (!rest.length || limited) {
        const [hit, doubled] = draws(h.low,h.ace)
        consider('hit', hit + future())
        if (double) consider('double', doubled + future(1))
      } else {
        consider('hit',draw(x => {
          const next = {low:h.low+x, ace:h.ace||x===1, two:false, lock:false, pair:0}
          return play([next,...rest],funds,room)
        }))
        if (double) consider('double',draw(x => 2*stand(score(h.low+x,h.ace||x===1)) + future(1)))
      }
    }
    if (root && legal.includes('surrender') && !active.fromSplit && rules.lateSurrender) consider('surrender',-0.5)
    if (h.pair && room>0 && funds>0 && (!h.lock || rules.resplitAces) && (!root || legal.includes('split'))) {
      // The engine deals both second cards before asking for input and
      // appends the new hand after any hands already waiting.
      consider('split',draw(x => draw(y => play(
        [dealt(h.pair,x),...rest,dealt(h.pair,y)], funds-1,room-1,
      ))))
    }
    memo.set(k,best)
    return best
  }

  try {
    const queue = pending.map(start)
    const bustOnHit = legal.includes('hit') ? draw(x => Number(queue[0].low+x>21)) : null
    try {
      play(queue,spare,slots,true)
    } catch (e) {
      if (!(e instanceof Budget)) throw e
      // Restart every action in the same policy class. Discard the partial
      // search, retaining only complete dealer and single-hand subproblems.
      limited = pending.length > 1 || legal.includes('split')
      work = 325_000_000
      memo.clear()
      actions.length = 0
      left = n; id = wide = 0
      removed.fill(0)
      unseen.forEach((count,i) => { c[i+1] = count })
      play(queue,spare,slots,true)
    }
    if (actions.length !== legal.length || legal.some(a => !actions.some(v => v.action === a && Number.isFinite(v.ev)))) return null
    actions.sort((a,b) => b.ev-a.ev)
    return { method:limited ? 'limited' : 'exact', actions, unseen, bustOnHit, hands:queue.length, spare, slots }
  } catch (e) {
    if (e instanceof ShortShoe || e instanceof Budget) return null
    throw e
  }
}
