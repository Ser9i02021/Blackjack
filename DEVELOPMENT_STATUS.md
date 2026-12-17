# Development Status

**Project:** Professional Blackjack Strategy and Advantage Play Trainer

**Current date:** 2026-12-17

**Current phase:** Steps 20-24 include empirical bootstrap charts, a seeded paired strategy-comparison simulator, source provenance, exact-EV reference vectors, and local performance baselines; broader validation and final architecture documentation remain pending

**Runtime URL:** `http://127.0.0.1:5173/`

**Primary stack:** React 19, TypeScript, Vite, Vitest, `@blackjacktrainer/blackjack-simulator`, Lucide React, and Fontsource

## Purpose

This project began as a playable simulated-money blackjack table and is being extended into an educational blackjack laboratory. The intended end state is to support basic strategy, composition-aware decisions, card counting, count-dependent deviations, bankroll and risk analysis, exact finite-deck expected values, training modes, and reproducible Monte Carlo simulations.

The application must preserve the original unassisted Classic gameplay. Strategic help must remain optional and must never use private or future card information.

## Original Project Objective

The original objective was to transform the existing blackjack game into a comprehensive professional training simulator that:

- Teaches basic strategy and composition-dependent strategy.
- Tracks publicly revealed cards with multiple counting systems.
- Explains why a decision is mathematically preferable.
- Separates public game information from private simulator state.
- Supports simulated betting and bankroll concepts without real-money wagering.
- Gradually introduces count deviations, exact expected-value analysis, and Monte Carlo study.
- Clearly distinguishes independently derived or validated models from unsupported approximations.
- Never presents a heuristic or simulation as exact mathematics.

## Implementation Roadmap

The roadmap was divided into phases.

### Steps 1-5: Foundation and basic strategy

Status: **Completed**

Includes:

1. Configurable blackjack rules review.
2. Public-information state isolation.
3. Hard, soft, and pair basic strategy.
4. Insurance and even-money educational analysis.
5. Hi-Lo infrastructure and initial Coach UI.

### Steps 6-8: Composition, exact EV foundation, and counting systems

Status: **Completed**

Includes:

6. Finite-deck action EV foundation.
7. Rank-removal effect analysis.
8. Alternative counting-system registry and generic calculations.

### Step 9: Count-dependent playing deviations

Status: **Foundation implemented; verified playable deviations not implemented**

Do not implement Step 9 until the counting infrastructure and ledger corrections in this document are considered stable.

Planned work includes verified Illustrious 18 and, if surrender is supported, Fab 4 indices, index threshold conventions, and count-adjusted explanations. No universal deviation table should be introduced.

### Step 10: Insurance and even-money analysis

Status: **Completed for the active one-deck S17, 3:2, 2:1 insurance rules**

- Exact dealer-hole ten probability is calculated from observable remaining composition while keeping the hidden hole card unknown.
- Insurance expected value is measured per side-bet unit as `3p - 1`; the break-even probability is exactly one third.
- The Coach distinguishes a positive side-bet expected value from overall hand advantage and preserves basic strategy's normal decline guidance.
- Ten-card composition is used directly rather than treating a Hi-Lo count as an exact substitute.
- In card-count practice, hiding the count also hides the exact insurance probability and side-count recommendation.
- Even-money value and variance are compared for a player natural against an ace. No gameplay action was added because the simulator does not expose a distinct even-money prompt.
- Variants beyond the currently configured payout/rules remain unverified.

### Step 11: Count-dependent betting strategies

Status: **Safe policy foundation implemented; calibrated count/risk policies pending**

Advantage-driven ramps, Kelly fractions, and risk-constrained recommendations require a validated overall advantage model; the current action EV engine is not sufficient. Do not infer a positive player edge from a positive true count. The current implementation is restricted to methods that do not require an edge estimate.

Implemented in `src/game/strategy/bettingAnalysis.ts`:

- Flat wagers and fixed fractions of simulated bankroll.
- Configurable minimum and maximum wagers, bankroll affordability checks, and explicit no-legal-wager results.
- Simulated-only policy panel showing bankroll, counts, suggested wager, constraints, and explicit unavailable player/house-edge estimates.
- Count ramps, full/half/quarter Kelly, risk-constrained, and observation-only policies are listed as unavailable; they do not return a fabricated wager.
- No loss-chasing behavior. The fixed-fraction calculation uses current bankroll only.

This is deliberately not a calibrated advantage model. Kelly and count-dependent wagers remain disabled until a rule- and count-system-matched model is independently validated or properly simulated.

### Steps 14-26

Status: **Foundations implemented; exact split valuation is bounded, and full table-level analysis remains incomplete**

The remaining phases include calibrated advantage-based betting, exact recursive EV, betting/removal analysis, table analysis, training modes, dashboards, validated Monte Carlo studies, and final documentation.

## Completed Implementation

### Application shell and gameplay

The existing Vite application now provides:

- A one-deck blackjack table.
- Wager selection.
- Deal, hit, stand, double, split, and insurance controls.
- Dealer hole-card concealment and reveal.
- 3:2 natural blackjack payout.
- 1:1 ordinary win payout.
- 2:1 insurance payout.
- Push, win, loss, blackjack, and bust presentation.
- 75% cut-card penetration.
- Responsive desktop and mobile layouts.
- Optional Strategy Coach.
- Persisted strategy mode and count visibility preferences.

Main gameplay files:

- `src/App.tsx`
- `src/App.css`
- `src/index.css`
- `src/game/blackjack.ts`
- `src/game/blackjack.test.ts`
- `src/blackjack-simulator.d.ts`

### Table configuration

The active rules are:

- Number of decks: 1
- Dealer: stands on all 17s, including soft 17
- Blackjack payout: 3:2
- Ordinary win: 1:1
- Insurance payout: 2:1
- Double after split: enabled
- Maximum split hands: 4
- Resplit aces: disabled
- Hit split aces: disabled by the existing engine configuration
- Late surrender: disabled
- Dealer hole-card peek behavior: handled by the existing simulator
- Continuous shuffling: disabled
- Cut-card penetration: 75%

### Basic strategy

Implemented in `src/game/strategy/basicStrategy.ts`:

- Hard-total classification.
- Soft-total classification.
- Pair/split classification.
- One-deck S17 hard, soft, and pair charts adapted from the package's chart data and independently identifiable Wizard of Odds conventions.
- Hit, stand, double, and split recommendations.
- Fallback behavior when a chart-preferred action is not currently legal.
- Beginner and detailed explanations.
- Source/version labeling in recommendation output.

Surrender is not exposed as a table action because the current game configuration disables late surrender.

### Composition-dependent foundation

Implemented in `src/game/strategy/compositionStrategy.ts`:

- Total-dependent versus composition-dependent labeling.
- Hard 16 composition explanation.
- Soft-hand composition explanation.
- Explicit warning that full composition-dependent EV is not a conventional basic-strategy chart.

This module is descriptive. It does not claim to perform full composition-dependent expected-value optimization.

### Public-information isolation

Implemented in `src/game/strategy/publicGameState.ts`:

- Dealer upcard representation.
- Visible dealer cards only.
- Public player hands.
- Table stage.
- Observable bankroll and remaining-card count.
- Public deck penetration estimate.
- Public exposed-card collection.

The public state must never include:

- Dealer hole-card rank before reveal.
- Future shoe order.
- Hidden burn cards.
- Private engine or upcoming-card state.

### Hi-Lo and shared card ledger

A system-independent ledger is implemented in `src/game/strategy/exposedCardLedger.ts`.

Each ledger record contains:

- Unique physical card ID.
- Original rank.
- Suit.
- Exposure order.
- Shoe/shuffle generation.

The ledger:

- Preserves cards across counting-system changes.
- Preserves cards across strategy-mode changes.
- Preserves cards while the Coach is disabled or hidden.
- De-duplicates repeated snapshots of the same physical card.
- Separates card observations from counting-system calculations.
- Resets on actual shuffle/reset signals.
- Supports physical card-ID reuse in a new shoe generation.

A derived `CountingResult` is calculated through `calculateCount()` rather than storing one mutable count per counting system.

This architecture prevents switching systems from losing observations or changing the exposed-card total.

### Shuffle handling

`src/App.tsx` subscribes to the engine exports:

- `Event.Shuffle`
- `Event.ResetState`

Subscribers are removed during React effect cleanup to remain safe under Strict Mode.

Shuffle behavior:

- `Event.Shuffle` increments the ledger shoe generation and resets observations.
- `Event.ResetState` initializes a new one-deck ledger.
- A new hand without `Event.Shuffle` does not reset observations.
- Counting-system changes do not reset observations.
- Strategy-mode and Coach visibility changes do not reset observations.
- Remaining-card count decreases alone are not treated as shuffle evidence.

The current engine declaration in `src/blackjack-simulator.d.ts` includes the necessary event constants and event subscription methods.

### Count visibility

In `src/App.tsx`:

- Card Counting and Mathematical Analysis default to count visibility when no preference is stored.
- The count panel can be hidden for mental counting practice.
- The hide/reveal preference is persisted using `localStorage` under `blackjack-show-count`.
- Running count zero is displayed as `0`, not as a dash.
- True count zero is displayed as `0`, not as a dash.
- Systems without a conventional true count display `N/A` and explain that the system uses key/pivot or side-count methodology.

### Counting systems

Counting definitions are in `src/game/strategy/countingSystems.ts`.

#### Hi-Lo

Status: Implemented

- Tags: 2-6: +1, 7-9: 0, 10/J/Q/K/A: -1.
- Balanced.
- Initial running count: 0.
- Conventional true count: running count divided by estimated decks remaining.

#### KO

Status: Implemented as a tag-running-count system only

- Tags: 2-7: +1, 8-9: 0, 10/J/Q/K/A: -1.
- Unbalanced.
- No Hi-Lo-style true count is claimed.
- Key-count and pivot data are not implemented.

#### REKO

Status: Reference-only / incomplete

- The public implementation must not present REKO as operationally complete.
- No independently verified REKO key-count, pivot, or true-count convention is included.
- It must not be used for professional recommendations or deviations.

#### Red Seven

Status: Implemented only for suit-aware tag count and displayed as unbalanced

- Red sevens: +1.
- Black sevens: 0.
- 2-6: +1.
- 8-9: 0.
- 10/J/Q/K/A: -1.
- Initial one-deck running count convention: -2 (IRC).
- No conventional Hi-Lo true count is claimed.
- Uses an unbalanced key/pivot methodology rather than Hi-Lo true count.

A full-deck tag sum in the current convention is +2. It is therefore not described as balanced.

#### Hi-Opt I

Status: Implemented as a tag count

- Ace: 0.
- Two: 0.
- Three-six: +1.
- Seven-nine: 0.
- Ten/J/Q/K: -1.
- Conventionally balanced.
- Conventional true-count conversion can be calculated by the generic framework only when treated as supported; no Hi-Opt I side-count or professional index table is included.

#### Hi-Opt II

Status: Implemented as a tag count

- Level-two tags.
- Balanced core tag set.
- No Hi-Opt II side-count or index table is included.
- No professional playing/betting recommendations are generated from this count.

#### Omega II

Status: Implemented as a tag count

- Level-two tags.
- Ace side-count support is not complete.
- No Omega II index table or professional recommendation is included.

#### Zen Count

Status: Implemented as a tag count

- Level-two tags.
- No Zen-specific index table or side-count data is included.
- No professional recommendations are generated from this count.

#### Wong Halves

Status: Implemented as a fractional tag count

- Half-point tags are supported.
- No Wong Halves index table or professional recommendation is included.

#### Ace-Five

Status: Implemented as a simple side-count tag only

- Fives: +1.
- Aces: -1.
- All other ranks: 0.
- True count is `N/A`.
- No validated Ace-Five wager ramp or key-count table is included.

### Finite-deck expected-value foundation

Implemented in `src/game/strategy/expectedValue.ts`.

Current support:

- Observable finite-deck remaining-card composition.
- Sampling without replacement for one-card outcomes.
- Stand, hit, and double stand-alone action estimates.
- Dealer hole-card uncertainty.
- Dealer S17 drawing.
- Natural blackjack and ordinary payouts are not fully recursively modeled by the one-card hit fallback.
- Exact insurance ten-card probability from observable composition.
- Rank-removal effects against the current two-card stand/hit/double foundation.

Current limitations:

- Hit EV is a one-card estimate, not a recursively optimized hit/stand policy.
- Double-down EV is finite-deck one-card EV, not a complete recursive natural/split/surrender model.
- Split hands are not recursively enumerated.
- Resplit and correlated split-outcome probabilities are not modeled.
- Split aces are not modeled by the EV engine.
- Surrender EV is not modeled.
- Natural blackjack dealer/player outcomes are not independently validated for every composition.
- Bust probabilities are only partially represented.
- Action EV output must not be described as mathematically exact for every rule state.

The UI labels this mode as a foundation and explicitly includes an uncertainty statement.

### Removal effect analysis

The removal module currently adjusts each standard rank in the remaining composition and recomputes stand/hit/double values for the same visible hand and upcard.

It demonstrates whether the selected result changes as one rank is hypothetically removed.

It is not a professional effect-of-removal table until independently validated against published or analytical EV references.

### Mathematical explanation model

The explanation modules provide deterministic local templates:

- Beginner-level concise explanations.
- Detailed reasoning and source labels.
- Insurance break-even explanation.
- Composition warnings.
- EV limitations.

No external AI API is used for recommendations or explanations.

## Current Step 9 Status

### Foundation implemented; playable deviations pending rule-matched verification

A rule-safe Step 9 foundation now exists in `src/game/strategy/countDeviations.ts`.

Implemented safely:

- Versioned `Illustrious 18` reference metadata.
- Six-deck S17 reference labeling; blackjack payout is explicitly marked unspecified.
- Positive and negative true-count threshold comparison helpers.
- Exact rule-profile gating against the active public table rules.
- Coach messaging that no rule-matched deviation table is active.
- Tests that prevent the canonical six-deck reference from being applied to the one-deck S17/DAS/3:2 table.

Still not implemented:

- Verified one-deck S17/DAS/3:2 Illustrious 18 thresholds.
- Fab 4 verification and UI.
- Count-adjusted basic-strategy recommendations.
- Surrender deviations.
- Insurance and even-money composition deviations.
- Splitting deviations.
- Risk-averse deviation alternatives.

No count-adjusted action is shown as verified because the canonical published Illustrious 18 set found for this step is described for a six-deck S17 reference context, while no complete independently verified one-deck S17/DAS/3:2 index set was found. The package's internal Hi-Lo deviation engine is not connected.

## Software Architecture

### React UI

- `src/App.tsx`: state, table controls, Strategy Coach, count visibility, event subscriptions, and persisted preferences.
- `src/App.css`: desktop/mobile table and Coach styling.
- `src/index.css`: fonts and global variables.
- `src/main.tsx`: React entry point.

### Gameplay adapter

- `src/game/blackjack.ts`: isolates `@blackjacktrainer/blackjack-simulator` state and exposes sanitized/public snapshots plus legal actions.
- `src/blackjack-simulator.d.ts`: local event and engine TypeScript declarations.

### Strategy modules

- `src/game/strategy/types.ts`: shared types and public-state contracts.
- `src/game/strategy/basicStrategy.ts`: hard, soft, and pair strategy charts.
- `src/game/strategy/compositionStrategy.ts`: composition labels and limitations.
- `src/game/strategy/publicGameState.ts`: public-information snapshot and exposure extraction.
- `src/game/strategy/cardCounting.ts`: legacy count-state helpers retained for compatibility and testing.
- `src/game/strategy/exposedCardLedger.ts`: authoritative shared exposed-card ledger and derived count calculations.
- `src/game/strategy/countingSystems.ts`: counting-system definitions and tag lookup.
- `src/game/strategy/expectedValue.ts`: recursive finite-deck hit/stand/double EV, dealer outcomes, insurance probability, and removal effects.
- `src/game/strategy/tableAnalysis.ts`: cut-card penetration and cards-until-shuffle analysis.
- `src/game/strategy/explanations.ts`: deterministic recommendation text.
- `src/game/strategy/countDeviations.ts`: rule-safe Step 9 reference registry, threshold conventions, and exact rule-profile gating.
- `src/game/strategy/insuranceAnalysis.ts`: exact 2:1 insurance EV and even-money value/variance from observable card composition.
- `src/game/strategy/bettingAnalysis.ts`: conservative flat/fixed-fraction bet recommendations and unavailable-policy guards.
- `src/game/strategy/bankrollRisk.ts`: whole-round empirical discrete Kelly optimization and seeded bootstrap risk analysis.

### Tests

- `src/game/blackjack.test.ts`: gameplay adapter and payout tests.
- `src/game/strategy/strategy.test.ts`: basic strategy and public-state/count tests.
- `src/game/strategy/phase6to8.test.ts`: EV/removal/counting-system tests.
- `src/game/strategy/exposedCardLedger.test.ts`: ledger, shuffle, system switching, hole-card, split, suit, and zero/N/A regressions.
- `src/game/strategy/countDeviations.test.ts`: rule-match gating and positive/negative threshold conventions.
- `src/game/strategy/insuranceAnalysis.test.ts`: exact hidden-card probability, break-even, profitable insurance, and even-money variance tests.
- `src/game/strategy/bettingAnalysis.test.ts`: flat/fraction sizing, limits, affordability, and disabled-policy tests.
- `src/game/strategy/bankrollRisk.test.ts`: discrete Kelly, sample/assumption gates, repeatability, ruin definition, and invalid simulation requests.

## Important Mathematical Decisions

### Expected net return

The conventional action recommendation is based on expected net return, not merely win probability.

Insurance is modeled as a separate side bet. With 2:1 payout, break-even ten-card probability is 1/3. A full unobserved 52-card deck begins with 16 ten-valued cards, giving 16/52 = 30.77%.

### Public card composition

EV composition must include:

- Publicly visible cards from previous rounds.
- The player's exposed cards.
- The dealer upcard.
- Any revealed dealer hole card.

It must not include:

- The unrevealed hole card.
- Undealt future cards by rank/order.
- Cards that were not publicly revealed.

The ledger is the preferred source of earlier exposures. Snapshot state alone must not be the only source because it can miss intermediate exposures.

### Count conversion

Hi-Lo true count uses running count divided by estimated decks remaining.

For one deck, estimated decks remaining is cardsRemaining / 52.

Negative true counts should truncate/floor consistently according to the configured convention. The active UI default convention is floor for Hi-Lo.

KO, Ace-Five, and Red Seven in the current implementation do not claim conventional Hi-Lo true counts.

### Red Seven

Red Seven is suit-sensitive. Two red sevens count +1 each and two black sevens count 0, preserving the unbalanced -2 initial running count convention used for this one-deck configuration.

No independently verified Red Seven pivot/key-count or professional ramp is included.

### Shuffle generations

Physical card IDs are reused after a shuffle in the simulator. Ledger uniqueness is therefore scoped within a shoe generation.

A card ID alone is not globally unique. Each record must include the shoe generation and exposure order.

### No exact EV claims

EV values are not labeled exact unless the finite-deck model is complete enough to justify that label.

The current one-card hit/stand model is approximate for repeated hit decisions. Split and surrender models are unsupported.

## Known Bugs and Resolved Issues

The following issues were found and corrected during development:

- App state previously reset the ledger whenever the selected counting system changed.
- Count was initially hidden by default even in counting modes.
- Remaining-card count increases were previously used as shuffle heuristics.
- Snapshot-only effects could cause a maximum update-depth loop because observation changed state on every render.
- Dealer hole cards could be absent from or incorrectly included in public composition snapshots.
- Red Seven was initially incorrectly labeled balanced.
- REKO was initially represented with placeholder Hi-Lo-like tags and has been marked incomplete.
- The `HandView` public snapshot did not include the double/split eligibility fields needed by EV logic.
- The EV module contained unused variables and dealer-total string/number comparison issues, which were corrected.

Known unresolved or incomplete issues:

- The UI ledger refresh is action-driven; snapshots must be reviewed for intermediate dealer reveal transitions in every engine action path.
- The existing 52-card shoe may physically reuse card objects/IDs after shuffle, but React and ledger generation must remain synchronized with `Event.Shuffle`.
- The actual engine declaration is a local shallow declaration, not a complete package type model.
- `Event.Shuffle` has not been independently browser-integration tested across every cut-card and Strict Mode sequence.
- Full shuffle and dealing events can occur within a single game operation; React must observe shuffle before new cards are added to the ledger.
- The engine's internal `Event.Change` stream is not fully connected to the React ledger.
- Count history is in-memory only; there is no persisted ledger or session replay.
- Visible-card frequencies are derived only for cards still observable in the public snapshot/ledger.
- There is no explicit `Reset Game` control at present.
- No UI test framework is currently configured; browser verification has been manual where used.

## Supported Strategies

### Supported recommendations

- Hard totals by conventional one-deck S17 chart.
- Soft totals by conventional one-deck S17 chart.
- Pair splitting by conventional one-deck S17/DAS chart.
- Hit/stand/double/split action legality fallbacks.
- Basic-strategy insurance baseline plus exact-composition insurance EV for the configured 2:1 payout.
- Ten-card side-count/composition decision, one-third break-even handling, and even-money EV/variance comparison when the player has a natural against an ace.
- Flat and fixed-fraction simulated betting with min/max/bankroll constraints.
- Discrete-return empirical Kelly optimizer using realized whole-round outcomes, with full/half/quarter fractions and no coin-toss shortcut.
- Seeded empirical-bootstrap bankroll risk estimates, with an explicit stationarity assumption, a minimum 30-round sample, configured session horizon, and ruin threshold.
- Beginner/expert explanations based on the active table rules.
- Hi-Lo running and true count.
- Alternative tag counts for display and learning.
- Finite-deck stand/hit/double/removal foundation.

### Unsupported or incomplete strategies

- Count-dependent playing deviations.
- Illustrious 18 and Fab 4.
- Verified H17, European no-hole-card, surrender, and 6/5 rule matrices.
- Full recursive split and resplit EV.
- Hit-split-aces EV.
- Repeated-hit optimality.
- Surrender EV.
- Exact insurance composition EV under every dealer peek/payout/rule combination.
- A separate even-money gameplay action; current logic is educational analysis only.
- Full observable-deck exact EV claims.
- Calibrated count-dependent betting ramps and full/half/quarter Kelly.
- Risk-constrained betting and observation-only rounds.
- Simulation-based advantage estimates.
- Training/exam decision accuracy.
- Monte Carlo bankroll and risk analysis.
- REKO professional recommendations.
- Red Seven pivot/key-count deviation recommendations.
- KO pivot recommendations.
- Hi-Opt, Omega, Zen, Wong Halves, or Ace-Five professional deviations.

## Test and Validation Status

Latest verified results:

- `npm test -- --pool=forks --maxWorkers=1`: 95 tests passed across 10 test files, including deterministic paired simulation, exam grading, progress persistence, independent mixed-shoe S17/H17 references, and peek-conditioned table checks.
- `npm run build`: production build passed.
- `npm run lint`: passed with no warnings.
- `npm audit`: 0 vulnerabilities.
- Live desktop browser: table and Coach render.
- Browser smoke test: completed 30 rounds, opted into the empirical-sample assumption, and verified flat/fixed-fraction risk estimates render with the selected policy.
- Browser smoke test: Mathematical Analysis rendered recursive action EV, S17/H17 sensitivity, and per-rank removal effects without runtime errors.
- Browser smoke test: on-demand starting-hand EV table rendered canonical hard starting-card compositions and per-action values for a selected upcard.
- Browser smoke test: Exam mode displays progress and hides recommendation text and highlighted action buttons; the previous mode was restored after the check.
- Browser smoke test: completed 30 rounds, enabled the exploratory sample assumption, and verified the empirical bootstrap trajectory and profit-distribution charts render.
- Browser smoke test: strategy comparison control runs paired Basic Strategy and Hit-below-17 policies using the same displayed seed, shoe count, rules, and opening wager.
- Responsive accessibility smoke test: Coach and chart data tables remain available at 390px, with no horizontal page overflow.
- Live mobile browser: no horizontal overflow in tested viewports.
- Live system-switch browser check: Hi-Lo/KO switching preserves the same observed-card count and no maximum-update-depth loop remained in the latest check.

Test files:

- `src/game/blackjack.test.ts`
- `src/game/strategy/strategy.test.ts`
- `src/game/strategy/phase6to8.test.ts`
- `src/game/strategy/exposedCardLedger.test.ts`
- `src/game/strategy/countDeviations.test.ts`
- `src/game/strategy/insuranceAnalysis.test.ts`
- `src/game/strategy/bettingAnalysis.test.ts`
- `src/game/strategy/bankrollRisk.test.ts`
- `src/game/strategy/trainingProgress.test.ts`
- `src/game/simulation/strategyComparison.test.ts`

Major tested scenarios include:

- Initial 52-card shoe.
- Stand-on-17 and 3:2 configuration.
- Recursive hit continuation, legal one-card double valuation, and dealer probability normalization.
- Dealer-peek conditioning against ace/ten upcards, 3:2 natural payout/push, and late-surrender rule gating.
- S17/H17 sensitivity, rank-removal effects, and cut-card penetration thresholds.
- Hidden hole card masking.
- Natural blackjack payout.
- Insurance payout.
- Hit, stand, double, split, and settlement flows.
- Hard, soft, and pair basic strategy.
- Hi-Lo duplicate-card prevention.
- Public-state hole-card isolation.
- System switching without losing observations.
- Red/black seven tag behavior.
- Zero and N/A count display primitives.
- Engine shuffle/reset event declaration and emission.
- Physical card-ID reuse after reset.
- Split-card duplicate observation prevention.
- Previous-round composition subtraction.
- Exam decision grading, legal-action gating, insurance-decline mapping, streak tracking, and validated local progress persistence.
- Seeded reproducibility, paired-shoe strategy comparison, rule metadata, progress completion, outcome accounting, and input validation.

Browser UI tests are not yet a fully automated suite. Browser verification was performed manually or by scripted Playwright-style interactions where available.

## Remaining Implementation Steps

### Step 9: Count-dependent playing deviations

Do not begin without completing these prerequisites:

1. Independently validate the Illustrious 18 data for one-deck S17/DAS 3:2 rules.
2. Add a versioned index-table source and threshold convention.
3. Implement the dealer probability and count-state inputs needed to decide whether a deviation applies.
4. Add legal-action restrictions.
5. Display conventional recommendation, deviation recommendation, running count, true count, threshold, and explanation.
6. Add positive and negative deviation tests.
7. Add insurance and even-money composition logic only if separately verified.

### Steps 10-11: Insurance and simulated betting

- Step 10 exact insurance and even-money educational analysis is implemented for the current one-deck rules. Other rule/payout variations remain unvalidated.
- Step 11 supports flat and fixed-fraction betting with configurable min/max constraints. Player/house advantage remains explicitly unavailable; count ramps, Kelly variants, risk-constrained policies, and observation-only rounds remain disabled.
- Next: obtain or generate a validated overall advantage model using the actual active rules and count system, then add a properly calibrated simulation with uncertainty before enabling advantage-based wagers.

### Steps 12-13: Bankroll management and risk

- Whole-round outcomes record net profit, opening wager, and final total amount wagered. Splits, doubles, naturals, and insurance are represented in the observed aggregate return (including their realized correlation). Return per unit actually wagered uses aggregate net profit divided by aggregate total stakes; the bankroll model separately uses return per opening wager.
- Kelly is numerically optimized over the empirical discrete round-return sample using expected logarithmic growth; full, half, and quarter Kelly are educational readouts only and are not connected to active betting.
- Risk projections use the selected flat or fixed-fraction sizing method, configured min/max wager limits, and seeded bootstrap resampling of completed rounds. Fixed-fraction wagers scale with the evolving simulated bankroll and are capped by the table maximum. They report expected profit per 100 rounds at the current opening wager, return on actual total stakes, variance and standard deviation per opening wager, loss/target/ruin probabilities, maximum drawdown, log growth, bankroll percentiles, Wilson 95% Monte Carlo intervals, and N-zero when defined.
- Ruin is explicitly defined as bankroll falling below the next required wager during the selected session horizon: the minimum wager for fixed-fraction sizing, or the greater of the minimum and selected flat wager for flat sizing.
- Estimates require at least 30 completed rounds and explicit opt-in to a representative/stationary-sample assumption. The UI labels these as exploratory empirical bootstrap estimates, not calibrated forecasts.
- SCORE is not reported because the app has no validated advantage/variance model for that metric. Long-run risk is not inferred from a short simulated session.
- Still pending: a sufficiently large, rule-matched, independently validated or properly calibrated outcome model; shoe/count correlation and changing player choices mean observed rounds may not be independent or stationary. The bootstrap does not resample whole shoes. No empirical Kelly estimate may drive live wager sizing.

### Steps 14-16: Full EV and deck analysis

Status: **Core exact foundation, bounded split-round recursion, and on-demand starting-hand EV columns implemented; full-round table analysis remains pending**

- Hit EV now recursively compares hit/stand continuations on the public finite-deck composition; double is exact for a legal one-card double.
- The unknown dealer hole card is represented as a posterior distribution. During active play against an ace/ten upcard, the posterior excludes dealer blackjack after the simulator's peek; visible player draws update the posterior without revealing the hole card.
- Dealer outcome distributions are checked for total probability 1. Player natural EV uses the configured 3:2 payout and pushes against dealer blackjack.
- Late surrender is modeled at -0.5 units only when the rule is enabled and after a no-blackjack peek. It remains disabled by the active simulator rules.
- Mathematical Analysis compares S17/H17 for the same visible composition, displays exact one-rank removal effects, and reports cards until the configured cut card.
- Split EV now recursively models finite-deck split draws, resplits, legal DAS, split-depth restrictions, split-ace completion rules, and ordinary (non-natural) split 21 settlement. Split outcome distributions are labeled as expected hand counts, while EV is per opening wager.
- Exact split analysis is capped at 1,000 memoized states to bound large one-deck searches. A representative full-shoe 8-vs-6 split case took about 429 ms for the focused test under this cap in the local environment; the previous 5,000-state cap took about 598 ms. This end-to-end test timing includes normal action valuation and is not a solver-only benchmark.
- If the state limit is reached, split is explicitly excluded from the recommendation rather than replaced with an approximation. The representative full-shoe case still reaches the cap; exact output is therefore currently limited to compact compositions.
- Focused test vectors now cover DAS enabled/disabled, split-depth restrictions, resplitting aces, split-ace hit restrictions, finite-deck split outcomes, and ordinary 1:1 settlement of split 21s.
- `analyzeCompositionTable` now produces conditional hard-total (5-20), soft-total (13-20), or pair (2-A) EV columns for a selected dealer upcard and one pre-deal composition. Hard totals use one deterministic two-card example, shown with each row; pair hands are a separate family. It removes the hypothetical upcard and starting hand before calculating EV, conditions on the peek at play time, and marks impossible starting states with an explicit reason.
- `compositionBeforeCurrentDeal` reconstructs that pre-deal composition from the observed shoe by restoring visible cards from the current round while retaining prior-round exposed-card removal.
- Mathematical Analysis exposes the three tables on demand and lets the user choose any dealer upcard. The UI presents EV per opening wager and labels recommendations as best evaluated when split EV exceeds the 1,000-state limit.
- Table generation shares recursive hit memoization for rows with the same dealer upcard. Browser verification confirmed the hard table renders and pair rows report capped split EV as unavailable.
- An independent finite-shoe enumeration for a mixed-rank Hard 12 versus dealer 6 now validates all stand/hit/double values under both S17 and H17. Expected EVs (stand, hit, double) are `-131/504`, `-1061/3780`, `-1061/1890` for S17 and `-163/756`, `-2147/7560`, `-2147/3780` for H17.
- These references exposed and fixed a soft-ace classification bug: after an ace had been reduced to one, a hard total could still be labeled soft. Totals and softness are now derived consistently from the low total and ace count, including dealer draws and player continuations.
- Other deterministic references cover hard 20 against a fixed dealer 17 (stand +1, hit -1, double -2), ace/ten-upcard peek conditioning, and exact late-surrender value and gating. Peek-conditioning comparison tests also verify the pre-peek and active-play stages separately; those stage comparisons are behavioral checks rather than independent EV oracles.
- Validation remains incomplete for every generated table row and split EV. Add broader independently generated compositions and rule profiles before treating the tables as generally certified.
- Strategy EV validation: 32 focused tests passed. Latest full suite: 95 tests across 10 files; production build, lint, and dependency audit pass.
- Still pending: validation of every generated table column against independent reference data, more split/resplit validation and optimization, full-round initial-deal EV and house-edge analysis, back-counting entry analysis, and Monte Carlo intervals for cases where exact enumeration is too large.
- Current EV calculations are limited to the configured one-deck rank composition. No house edge or count-based betting advantage is inferred from this action analysis.

### Steps 17-19: Training modes and statistics

- Existing modes: Classic (unassisted), Basic Strategy, Composition, Card Counting, and Mathematical Analysis.
- Exam mode now hides recommendations/highlights and grades legal play and insurance decisions against the existing basic-strategy recommendation. Decisions whose recommended action is unavailable are explicitly not scored.
- Accuracy, correct/answered counts, current streak, and best streak are saved in versioned browser-local storage; the user can reset exam progress. Only aggregate progress is retained, not hands, cards, or bankroll data.
- Accuracy is action agreement, not hand outcome. EV-loss scoring remains deferred until the action-value model and table families receive broader independent validation; no EV-loss estimate is fabricated.
- Still pending: independent validation of the full basic-strategy chart, richer training analytics, and validated advantage-play/professional workflows.

### Steps 20-21: Monte Carlo and UI

- Steps 12-13 provide seeded whole-round bootstrap risk estimates and Monte Carlo sampling intervals; those empirical projections remain separate from the seeded deal simulator below.
- A comparison runner now replays identical deterministic seeded one-deck shoe sequences for two play policies: the app's existing Basic Strategy chart and a deliberately simple Hit-below-17 reference. Both use the same opening wager (the UI allows $10-$500), S17, 3:2, DAS, no surrender, four-hand limit, and 75% cut-card shuffle.
- The runner uses actual engine dealing, splits, doubles, dealer play, and settlement. A user-selected 32-bit seed and 30-5,000 shoe range support reproducibility and bounded runs.
- Results include played rounds/hands, net profit, total stakes, per-round return on opening wager, return on actual total stakes, and approximate 95% confidence intervals clustered by full shoe. The paired difference is calculated from per-shoe average returns, with a paired shoe-cluster confidence interval.
- The Math Analysis panel exposes a UI range of 30-500 shoes, seed, progress, both policy summaries, and paired-difference results. The runner validates 30-5,000 shoes. It labels the model/rules and warns that confidence intervals are approximate Monte Carlo uncertainty, not EV proofs or forecasts. Insurance is declined for both policies.
- The bootstrap now reports per-round P5/P50/P95 bankroll trajectories and a binned distribution of final session profit, generated from the same seeded resampling paths as the risk metrics.
- The Coach renders both results as SVG charts with descriptive accessible names, text summaries, and expandable HTML data tables. Chart data has been manually verified in the browser.
- Keyboard focus indicators, reduced-motion handling, and responsive availability of the Coach on narrower screens were added as focused accessibility improvements.
- Strategy simulation still has limitations: the Basic Strategy chart has documented validation gaps; the comparison covers only these two policies and the listed rules; no side-bets, count-based play deviations, bankroll constraints, or calibrated advantage model are included. Results depend on the specified simulator mechanics and seed.
- The engine's random source is temporarily scoped to a private seeded generator during each synchronous simulation operation and restored in `finally`; engine and shoe-shuffle streams are independent so the production game's random sequence is not consumed and paired shoe order remains aligned.
- Bootstrap charts remain empirical projections of observed user rounds; they are separate from the independent seeded blackjack comparison and require an accepted stationary-sample assumption.
- Still pending: additional independently validated policies/rules, richer uncertainty analysis, full accessibility review, and broader browser automation. Do not treat Monte Carlo outcomes as exact expected values or a prediction of future play.

### Steps 22-26: Architecture and documentation completion

- Dedicated modules now exist for count-deviation gating, insurance, betting, bankroll risk, and cut-card/table analysis.
- Simulation and training modules now exist; further separation into dedicated modules remains optional and should follow concrete needs.
- Step 22 complete: `docs/DATA_PROVENANCE.md` records external basic-strategy references, the existing count-system attributions, the reference-only Illustrious 18 metadata, consultation dates where available, rule scope, and explicit verification limits.
- The provenance ledger distinguishes externally sourced charts, incomplete bibliographic attributions, and project-generated exact-enumeration values. No chart is presented as fully certified.
- Step 23 complete: `docs/VALIDATION_VECTORS.md` documents the independently enumerable hard-20 and mixed-rank hard-12 EV references and describes the split-21 test as a settlement-only fixture, not an independent EV reference. These selected vectors do not certify every generated row.
- Step 24 complete: `src/game/strategy/expectedValue.bench.ts` adds opt-in Vitest baselines for observable action EV, compact hard-hand table generation, and exact compact split recursion. Run with `npm run bench:ev -- --reporter=verbose`.
- Initial local means on Node 23.11.0 / Vitest 5.1.2 / Apple M2: hard-16 action EV 0.1151 ms; compact hard table 1.0675 ms; compact split-8 recursion 0.3251 ms. The inputs and caveats are in `docs/PERFORMANCE_BASELINES.md`; these are machine-specific warm-cache measurements, not CI thresholds.
- Validation after Steps 22-24: 95 tests pass across 10 files; production build, lint, dependency audit (0 vulnerabilities), and the dedicated EV benchmark pass.
- Still pending: complete known-limitations review and architecture documentation (Step 25), followed by final end-state documentation (Step 26).

## Data and Source Guidance

The project should use independently verified sources before adding chart or index data.

Relevant references named in the original roadmap include:

- Edward O. Thorp: Beat the Dealer and Kelly Criterion work.
- Peter A. Griffin: The Theory of Blackjack.
- Stanford Wong: Professional Blackjack.
- Don Schlesinger: Blackjack Attack.
- Arnold Snyder: Blackbelt in Blackjack and counting-system work.
- Bryce Carlson: Blackjack for Blood.
- Wizard of Odds blackjack and expected-value pages.
- QFIT and Casino Vérité documentation for counting-system conventions.
- John L. Kelly Jr.: A New Interpretation of Information Rate.

No proprietary table should be copied without authorization. Future data additions must include:

- Counting system name and version.
- Deck count.
- S17/H17.
- Payout.
- Double/split/surrender restrictions.
- Source URL or publication reference.
- Access or verification date.
- Whether values are exact, simulated, or estimated.

## Working With This Document

Before continuing development:

1. Read this file.
2. Read `src/App.tsx` and `src/game/blackjack.ts`.
3. Read the relevant strategy module instead of reconstructing behavior from UI code.
4. Add pure tests first for any counting or EV change.
5. Preserve public/private state separation.
6. Do not implement count deviations until Step 9 prerequisites are explicit and tested.
7. Run `npm test`, `npm run build`, `npm run lint`, and `npm audit` after substantive edits.

## Known Start State for the Next Session

At this repository state:

- Gameplay works.
- Basic strategy works for the active one-deck S17/DAS configuration.
- Public-state isolation exists.
- The shared ledger exists.
- System switching is non-destructive.
- Shuffle and reset events are declared and subscribed in React.
- Count visibility is persistent and defaulted for counting modes.
- A recursively exact finite-deck hit/stand/double analyzer, dealer-peek conditioning, S17/H17 sensitivity, removal effects, and cut-card reporting now exist.
- Split/resplit is now included when exact recursion completes within its state budget; otherwise it is explicitly marked unavailable. Split EV result counts are not presented as single-hand probabilities.
- Step 10 composition-aware insurance/even-money analysis and Step 11 safe flat/fixed-fraction bet sizing exist.
- Count-dependent, Kelly, and risk-constrained bets remain disabled because no calibrated player-edge/outcome model exists yet.
- Steps 12-13 now include session-only whole-round outcome collection, an educational empirical Kelly optimizer, and reproducible bootstrapped risk analysis. Risk metrics remain gated behind 30 observations and user acceptance of the stationarity assumption.
- The risk model is based on the user's actual simulated rounds/actions and is not a validated general blackjack distribution; SCORE and long-run claims are intentionally omitted.
- Steps 17-19 include basic-strategy exam accuracy and browser-local progress persistence. Steps 20-21 include a seeded paired comparison of the existing Basic Strategy policy and Hit-below-17 reference, plus distinct empirical bootstrap charts.
- Next: expand independent simulator validation and add only appropriately documented policies/rule variations; continue broad independent EV validation before EV-loss training. Do not infer exact EV or overall house edge from Monte Carlo comparison results.
- A rule-safe Step 9 deviation foundation exists, with the canonical Illustrious 18 set retained only as reference metadata.
- The Coach does not apply the six-deck reference set to the active one-deck S17/DAS/3:2 table.
- Verified one-deck count deviations remain not implemented until rule-matched index data is obtained or independently generated and validated.
