# Phase 2 · Blackjack coach audit

Snapshot of Ser9i02021/Blackjack at 5eab4ced79d31f30ca8a709086d338020350ed91. Tested with Node 24.24.0.

## Start here

Open Blackjack-Split-Audit.html in a current desktop browser. It works offline. Changing the selectors looks up a precomputed result. No project files are needed to read the report.

Try the first preset. The $20 starting balance includes the $10 opening wager. The original coach wants to split fours against a six. This spends the last $10 and removes the option to double. Hit returns about $1.244 on average versus $0.321 for split. Change the balance to $30 and split narrowly overtakes hit.

Try “A shared split slot”. The active hand is 8 + 8 against a ten. There are two waiting hands, 8 + 5 and 8 + 8. The table permits four hands. If you stand, the waiting pair can use the final split. The expected gain from standing over resplitting is about $0.030 per $10. With an 8 + 4 instead of an 8 + 5 the gain falls to $0.017.

## Optional game update

The patch changes the game's Basic Strategy advice for opening pairs and automatically finishes a later split hand on 21. It adds five regression tests. It leaves the play of subsequent hands, counting, composition-dependent advice, and any existing standalone game HTML file unchanged. Changes to the opening chart use fresh-shoe calculations as a baseline even during a shoe. Actual remaining cards can change the best move.

Keep the extracted audit folder outside your project. On macOS, assuming the extracted folder is named Blackjack-Split-Audit under Downloads, run the following in Terminal. Adjust the first path if you extracted elsewhere. Save any local work first.

```sh
AUDIT="$HOME/Downloads/Blackjack-Split-Audit"
cd "$HOME/Documents/BLACKJACK"
git status --short
git apply --check "$AUDIT/blackjack-splits.patch" && git apply "$AUDIT/blackjack-splits.patch"
```

If the check fails, stop and compare your revision and local edits with the base revision above. If it succeeds, the second command applies the source changes. Check the result with the project's installed dependencies.

```sh
git diff --stat
npm test
npm run build
```

Use your existing Vite tab or start one server with `npm run dev` if the game is stopped. No Git commit or push is required. A patch file placed in the project without running Git has no effect.

## What was tested

The evaluator compares the expected net return of every legal immediate action using the game's actual Basic Strategy for subsequent choices. This is a one-decision comparison. Optimizing all subsequent decisions jointly could change the ranking. The scope is exhaustive within these grids.

| Grid | Rows | Original coach below best | Scope |
|---|---:|---:|---|
| Opening pairs | 480,000 | 3,131 | All eight funding levels |
| Immediate redraw with split available | 825,012 | 16,792 | Two or three hands, full funding |
| Immediate redraw at hand limit | 620,064 | 13,364 | Two or three hands, full funding |

The opening grid combines ten pair values, ten dealer values, 1/2/4/6/8 decks, S17 or H17, double after split on or off, double any two or hard 9–11 or hard 10–11, late surrender on or off, and five configurations of the hand limit and resplitting aces. Two hands disables resplitting. Three or four hands allow both ace settings. These 60,000 combinations are evaluated at 1 through 8 initial wager units. Eight is sufficient for four doubled hands. Some rules have no effect in particular rows. These counts do not estimate the probability of a mistake during live play.

The 60,000 fully funded rows are a subset. Twenty differ in two settings. With S17, doubling after a split allowed and doubles restricted to hard 10–11, hit 4 + 4 against 4 with one deck and against 5 with eight decks. The original coach split. With six decks and all default rules, the original coach matched all 100 fully funded opening decisions.

Of 825,012 resplit-eligible rows, 13,366 differences concern whether to split again. The other 3,426 concern which alternative to take. With surrender off, 382,062 rows follow the original opening and any earlier resplit advice. In that subset 2,370 differ, all concerning whether to split. The remaining rows can arise if a player overrides the chart. The default table has 2 differences in 2,730 resplit-eligible cases reached by following the chart. The candidate leaves decisions after splitting alone. A future policy using visible cards on the other hands must be evaluated again from the opening.

Initial shoes are fresh. The dealer has checked for blackjack where relevant and insurance has been declined. Blackjack payout has no effect because a split 21 pays even money. The two-deck 8 + 8 vs ace case assumes H17, four hands, late surrender, full funding and double on any two. Without doubling after a split, surrender returns −0.5 and split returns −0.5005073656. Allowing the double improves split to −0.4939062523. Returns are measured in initial wagers.

The redraw grid uses a pair on the first active hand with one or two other two-card hands waiting, before any hits or doubles. It removes the observed cards and collapses equivalent orders of the waiting hands. It omits impossible deals, automatic split-ace completions and four-hand decisions where no further split is possible. The engine tests cover four hands separately. This audit excludes count deviations, arbitrary mid-shoe compositions, histories involving completed hands and limited-funds redraw decisions as separate grid rows. The opening calculation includes the effect of running out of money on later play.

## Calculation

Let N be the number of unseen cards including the dealer's hole card. Let U count those eligible to be the hole card after the peek. A rank x has count c(x). Its probability as the player's next draw is

    c(x) × (U − 1{x eligible}) / (U × (N − 1)).

Dealer settlement uses a uniform eligible hole card and enumerates subsequent draws without replacement. Standing, hitting, doubling and surrendering are evaluated in net opening wagers. The calculations use double precision. A gain above 1e−10 wager units is counted as a difference.

For fully funded splits, let V be the expected value of one split hand with resplitting disabled, p the chance of drawing the pair rank, and Y the value of playing that pair at the cap. For m pending one-card hands and k spare split slots, F(0,k) = 0 and F(m,0) = mV. When the chart would resplit, with unseen cards C and original pair rank P, the recurrence is

    F(m,k,C) = V − pY + F(m−1,k,C)
               + p [F(m+1,k−1,C−P) − F(m−1,k,C−P)].

The chart uses hand totals, rules and resources. It ignores the unseen order and other exposed ranks. Exchangeability lets the calculation average unobserved draws out of other hands. Linearity of expectation holds even with a shared dealer. The recurrence replaces the repeated-pair branch and tracks how many splits remain. The limited-funds version also conditions on each draw that spends a wager on a double or split and reduces the remaining budget.

For a known waiting pair, spending the final slot on the active hand can displace the waiting pair's split. The redraw evaluator deducts that opportunity cost. With one slot and two identical pairs the order of using the slot is interchangeable under this continuation. With two slots and a waiting pair that the chart would resplit, the incremental split value is 4V − F(2,1). Other waiting-hand values cancel. Compare differences between actions within a redraw row only.

## Evidence and reproduction

The ZIP contains two CSV grids plus the fully funded opening subset. T represents 10/J/Q/K. DAS means doubling after splitting, RSA means resplitting aces, and LS means late surrender. A flag of 1 means enabled. The siblings column lists each waiting hand's second card. Every waiting hand starts with the pair rank. Empty action values indicate illegal moves. The loss column measures the best value minus the original coach value in initial wagers. For opening rows each action value is the expected net round result. For redraw rows action values omit common terms. Only within-row differences have monetary meaning. The report shows dollar figures on a $10 bet.

Use a clean checkout of the revision above with installed dependencies. Copy the split-audit directory into its root, preserving a separate copy of the original outputs. The scripts overwrite their own results. The report is a fixed snapshot. Run the following from the project root.

```sh
node split-audit/pairs.mjs
node split-audit/pairs.mjs --bankroll
python3 split-audit/strata.py
node split-audit/simulate.mjs
node split-audit/check-samples.mjs
node split-audit/engine.mjs
```

The first command takes several minutes. The included results make rerunning optional. The engine script intentionally returns a nonzero status on the base revision for the extra prompts on 21. It records them, stands to continue the round and independently checks balances, totals, legal actions, dealer draws and settlement. The 96,000 scripted rounds include 155,208 splits, 65,208 of them resplits, and 19,608 four-hand rounds. Both payout ratios appear in the scripts. They are paired with soft-17 settings. No settlement errors occurred. The 6,000 extra prompts are a count from deliberately forced deals.

After applying the patch, compare the changed coach with the saved original bankroll.csv and rerun the engine checks.

```sh
node split-audit/verify.mjs
node split-audit/engine.mjs
npm test
npm run build
```

Verify compares with a saved grid because the patch leaves the continuation policy unchanged. A patch that changes subsequent decisions requires a fresh enumeration. The supplied patched-openings.json and patched-engine.json are the saved candidate runs. All 177 project tests passed, the build succeeded and the engine run had zero extra prompts or settlement errors.

Simulation uses paired deals with the same shuffled cards for two actions, a shared dealer, and the actual chart for subsequent choices. It uses separate draw and settlement code from the enumerator. The 30 scenarios use one million paired deals each with reproducible seeds starting at 517700. In cross-check.json, difference is split minus the alternative, se is the paired standard error, exactGap is the enumerated difference and z is the discrepancy in standard errors. These targeted checks test the calculations. They do not independently certify that the chart is globally optimal.
