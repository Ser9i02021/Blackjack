# Development Status

**Project:** Professional Blackjack Strategy and Advantage Play Trainer

**Current date:** 2026-12-10

**Current phase:** Counting infrastructure completed; Step 9 has not been implemented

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

Status: **Not implemented**

Do not implement Step 9 until the counting infrastructure and ledger corrections in this document are considered stable.

Planned work includes verified Illustrious 18 and, if surrender is supported, Fab 4 indices, index threshold conventions, and count-adjusted explanations. No universal deviation table should be introduced.

### Steps 10-26

Status: **Not implemented or not completed**

The later phases include insurance composition corrections, betting strategies, Kelly and bankroll management, risk of ruin, exact recursive EV, betting/removal analysis, table analysis, training modes, dashboards, Monte Carlo simulation, and final documentation.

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

### Not implemented

Step 9, count-dependent playing deviations, is not implemented.

This includes:

- Illustrious 18 verification and UI.
- Fab 4 verification and UI.
- Count thresholds.
- Threshold comparison conventions.
- Positive and negative deviations.
- Surrender deviations.
- Insurance and even-money composition deviations.
- Splitting deviations.
- Double/hit and double/stand deviations.
- Risk-averse deviation alternatives.

No count-adjusted action should be shown as a verified deviation until source, deck count, and rules are confirmed for the active one-deck S17/DAS configuration.

The package contains an internal Hi-Lo deviation engine, but this project does not yet expose or validate it as a public Step 9 feature. It must not be connected until the ledger and public-state architecture are accepted as authoritative.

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
- `src/game/strategy/expectedValue.ts`: finite-deck EV, dealer probability, insurance probability, and removal effects.
- `src/game/strategy/explanations.ts`: deterministic recommendation text.

### Tests

- `src/game/blackjack.test.ts`: gameplay adapter and payout tests.
- `src/game/strategy/strategy.test.ts`: basic strategy and public-state/count tests.
- `src/game/strategy/phase6to8.test.ts`: EV/removal/counting-system tests.
- `src/game/strategy/exposedCardLedger.test.ts`: ledger, shuffle, system switching, hole-card, split, suit, and zero/N/A regressions.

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
- Insurance decline recommendation under basic strategy.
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
- Full observable-deck exact EV claims.
- Professional betting ramps and Kelly.
- Simulation-based advantage estimates.
- Training/exam decision accuracy.
- Monte Carlo bankroll and risk analysis.
- REKO professional recommendations.
- Red Seven pivot/key-count deviation recommendations.
- KO pivot recommendations.
- Hi-Opt, Omega, Zen, Wong Halves, or Ace-Five professional deviations.

## Test and Validation Status

Latest verified results:

- `npm test`: 37 tests passed across 4 test files.
- `npm run build`: production build passed.
- `npm run lint`: passed with no warnings.
- `npm audit`: 0 vulnerabilities.
- Live desktop browser: table and Coach render.
- Live mobile browser: no horizontal overflow in tested viewports.
- Live system-switch browser check: Hi-Lo/KO switching preserves the same observed-card count and no maximum-update-depth loop remained in the latest check.

Test files:

- `src/game/blackjack.test.ts`
- `src/game/strategy/strategy.test.ts`
- `src/game/strategy/phase6to8.test.ts`
- `src/game/strategy/exposedCardLedger.test.ts`

Major tested scenarios include:

- Initial 52-card shoe.
- Stand-on-17 and 3:2 configuration.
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

### Steps 10-13: Betting and bankroll risk

- Insurance composition analysis.
- Betting policy module.
- Kelly and fractional Kelly.
- Bankroll constraints.
- Risk of ruin and drawdown analysis.
- Session and long-run risk distinctions.

### Steps 14-16: Full EV and deck analysis

- Recursive hit/stand EV.
- Recursive double, split, and resplit EV.
- Surrender EV.
- Dealer outcome validation.
- Monte Carlo confidence bounds where exact enumeration is too expensive.
- Public deck-composition optimization.
- Removal table implementation.
- Table-rule comparison and penetration/back-counting tools.

### Steps 17-19: Training modes and statistics

- Classic mode remains unassisted.
- Basic and composition modes.
- Count-practice mode.
- Advantage-play mode.
- Professional mode.
- Mathematical analysis mode.
- Exam mode.
- Training accuracy and EV-loss statistics.
- Learning persistence.

### Steps 20-21: Monte Carlo and UI

- Seeded simulation laboratory.
- Strategy comparison.
- Profit distributions and trajectories.
- Drawdown and risk calculations.
- Statistical confidence intervals.
- Optional charts and progressive panels.
- Complete UI accessibility review.

### Steps 22-26: Architecture and documentation completion

- Add missing dedicated modules for deviations, betting, bankroll, risk, simulation, training, and deck analysis.
- Add independently verified data provenance.
- Add test vectors and reference-table results.
- Add performance benchmarks.
- Complete remaining known limitations.
- Provide final end-state documentation.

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
- A finite-deck stand/hit/double/removal foundation exists.
- Step 9 count deviations are intentionally not implemented.
- The next development work should begin with verified Step 9 index data and not with another counting-system tag implementation.
