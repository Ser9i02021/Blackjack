# EV validation vectors

These deterministic vectors exercise the finite-deck action evaluator. They
are selected correctness checks, not a certification of all table rows.

Rank-count arrays use the order `A, 2, 3, 4, 5, 6, 7, 8, 9, T`, with J/Q/K
aggregated into T. EV is net return per opening wager.

| Case | Pre-deal composition | Starting hand | Dealer upcard | Rules | Action EV |
| --- | --- | --- | --- | --- | --- |
| Fixed hard 20 | `[0,0,0,0,0,0,1,0,0,8]` | T,T | 7 | S17 | Stand `1`; hit `-1`; double `-2` |
| Mixed-rank hard 12 | `[1,2,0,1,1,2,0,1,0,4]` | 2,T | 6 | S17 | Stand `-131/504`; hit `-1061/3780`; double `-1061/1890` |
| Mixed-rank hard 12 | `[1,2,0,1,1,2,0,1,0,4]` | 2,T | 6 | H17 | Stand `-163/756`; hit `-2147/7560`; double `-2147/3780` |

The independent reference values are asserted by these tests:

- `matches independently enumerable EV for a deterministic hard 20 versus dealer 17`
- `matches independent finite-shoe enumeration for mixed-rank hard 12 under S17 and H17`

Both are in `src/game/strategy/phase6to8.test.ts`. The hard-12 fractions come
from enumerating finite-shoe draws without replacement and dealer outcomes
under each soft-17 rule.

## Split-21 settlement fixture (not an independent EV reference)

The test `treats split 21 as an ordinary 1:1 win, not a natural` in
`src/game/strategy/phase6to8.test.ts` uses a deliberately tiny composition to
isolate settlement and the expected-hand-count unit. It asserts split EV `2`
across two hands. Because that fixture does not model a complete realistic
dealer draw sequence, this number is a focused implementation check, not an
independently validated blackjack EV reference.

Other useful invariants in that test file include normalized dealer outcome
probabilities, peek conditioning against ace/ten upcards, late-surrender
gating, split restrictions, and split-state-limit behavior. Those invariants
are not independent reference-table values.

The tested states do not cover every generated hard/soft/pair table row, all
possible shoe compositions, or every rule profile. In particular, a split
value that exceeds the solver's state budget remains unavailable rather than
being replaced with an approximation.
