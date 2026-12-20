# Blackjack coach audit

Tested the TypeScript game at [2825b2c](https://github.com/Ser9i02021/Blackjack/commit/2825b2c2e10cc86744a799bd9bfde8551d69f431). The HTML report and results folder describe the original revision. Open Coach-Audit.html locally to explore it. The game runs separately.

## Main finding

In a fresh two-deck game with the dealer standing on soft 17, unrestricted doubling and A+3 against 4, Hit returns 0.08520460 per original wager and Double returns 0.08385690. The difference is small and real. It persists with the current coach making subsequent decisions. Under H17, Double returns 0.08705855 and Hit returns 0.08653112. A 20-million-trial independent follow-up for S17 estimates the advantage of hitting at 0.00132315, with simultaneous interval [0.00027981, 0.00236649].

The optional patch changes this S17 entry, updates a prior test that expected Double, and adds five regression cases. Applying it in a separate checkout gave 172 passing tests, a successful build and zero disagreements across 13,800 non-pair chart entries. The after-fix summary covers the deterministic opening and exact table checks only. The patch updates source and tests. Any existing standalone HTML export of the game remains unchanged.

## Apply only the optional correction

Place blackjack-soft14.patch in the project root. Run the following from that directory on the matching revision.

```sh
git apply --check blackjack-soft14.patch && git apply blackjack-soft14.patch
npm test
npm run build
```

To see the corrected decision use Practice Hands, two decks, S17, any two cards and Basic Strategy. Set the player cards to A and 3 and the dealer upcard to 4. Switch to H17 and replay.

## Repeat the validation

Copy the audit folder to the project root. Use the project's installed dependencies. On a fresh checkout run npm ci first. Then run the following command.

```sh
node audit/check.mjs
```

The run writes audit/rerun, leaves the original reference results untouched and uses no network calls. Allow several minutes. It does not open a Vite port. The script is a diagnostic, so disagreements are reported in the output instead of forcing a nonzero exit. Failed numerical or state assertions do stop the run. The packaged report is a snapshot. Reruns write new CSV and JSON files. Results can change when the coach changes.

## How to read the files

- **summary.json** reports counts and maximum losses. Loss is the best action EV minus the recommendation EV, per original wager. A 0.005 loss represents half a percent of the initial bet.
- **chart.csv** covers 23 non-pair totals by ten dealer upcards, five deck counts, two dealer soft-17 rules, three double rules and two surrender rules. The cutoff is 1e-9 units. Each total is weighted by rank multiplicities and the chance of passing the dealer peek. The 230 default rows use six decks, S17, unrestricted doubling and no surrender.
- **compositions.csv** separates the 44 non-pair, non-natural starting rank combinations. T groups all ten-valued cards. Among the 146 original disagreements, two are the chart entry above. The other 144 reflect the limits of grouping hands by total. For example, the six-deck S17 chart correctly stands on hard 12 vs 4 in aggregate. With exactly T+2, Hit improves EV by about 0.00075 per wager. These cases have unequal frequencies. Do not treat a fraction of test cases as a live error rate.
- **histories.csv** uses the Practice Hands generator, ledger and recommendation functions. Each depth, count and deck combination has 10 seeded histories. The dealer hole is fixed to a nine to ensure the intended decision occurs. The independent evaluator uses only exposed information, with the appropriate peek condition. It checks hard 16 (T+6) against T and the insurance side bet with an ace up. Insurance EV is per insurance unit. Insurance loss is per original wager. No full count-deviation system or unrelated playing states are validated by this test.
- **paired.csv** records 25 initial scenarios at one million deals each. **confirmation.csv** records eight independent follow-ups at 20 million each. The latter takes precedence for those eight scenarios. The 185 million trials include many deliberately repeated, challenging situations. Each paired trial evaluates all legal first moves against the same randomly sampled hidden hole and ordered remaining cards. Subsequent play uses the existing coach. Splits, doubling, surrender and dealer play settle in a separate simulator. Results are net of all stakes. A positive difference favors the coach. Intervals use the sample standard error of paired differences times 3.5, giving approximately 95% or better family coverage under a normal approximation across 95 contrasts. The follow-up uses fresh seeds. Sampling uncertainty excludes simulator implementation errors.
- **after-fix.json** gives the exact and legal-move checks in a clean copy with the optional patch applied. The full Monte Carlo results and mid-shoe checks refer to the original revision.

## Scope

The 64,800 legality checks include 540 non-natural openings, each tested across 120 settings including doubling after split on and off. They compare the actual engine action list, coach alternatives and a separate rule calculation. They assume sufficient bankroll, insurance declined and no dealer blackjack. They do not inspect individual rendered buttons. Payout ratios affect naturals and insurance decisions involving a natural. Neither payout ratio changes the non-natural post-peek comparisons tested here.

The independent calculation deals without replacement. Given N unseen cards including the hole, U permitted hole cards and c copies of a player draw rank, the next-card probability is c times (U minus 1 if that rank can be the hole, otherwise U), divided by U times (N minus 1). Dealer play is enumerated once the player stands. Hit EV uses optimal subsequent hit or stand decisions. The fixed columns instead use the existing coach after the first action. Both methods identify the same chart discrepancy.

One close split remains unresolved. For 8+8 against A under two-deck H17 with late surrender and no doubling after split, the fresh sample estimates surrender minus split at +0.000519 with interval [−0.000722, +0.001759]. Leave the chart unchanged pending a more precise comparison. Checks do not establish optimal play across every pair, bankroll, count or rule combination.
