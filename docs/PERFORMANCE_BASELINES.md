# Finite-deck EV performance baselines

Run the benchmark with:

```sh
npm run bench:ev -- --reporter=verbose
```

The benchmarks are implemented in `src/game/strategy/expectedValue.bench.ts`.
They exercise observable hard-16 action valuation, hard-hand table generation
from a compact finite shoe, and exact split-8 recursion from a compact finite
shoe. Each case runs independently. Inputs and rules are fixed in the benchmark
source for reproducibility.

## Initial local baseline

Measured 2026-12-17 with Node.js 23.11.0, Vitest 5.1.2, on an Apple M2
(arm64):

| Scenario | Mean time | Throughput |
| --- | ---: | ---: |
| Observable hard-16 action EV (one deck, S17) | 0.1151 ms | 8,781 ops/s |
| Hard-hand table generation (compact finite shoe) | 1.0675 ms | 941 ops/s |
| Exact split-8 recursion (compact finite shoe) | 0.3251 ms | 3,090 ops/s |

These are local microbenchmark observations, not performance guarantees.
Repeated fixed inputs benefit from process-local memoization after warm-up.
They do not measure cold-start behavior, browser rendering, a full-shoe split
search, or the whole application. Do not compare results across machines or
runtime versions as if they were controlled performance tests. No machine-
specific threshold is enforced in CI.
