# Fishing mechanics: executable Lean specification

This package targets the adaptive fishing engine (PR #12), independently of the
fieldwork package (PR #13). It contains no Mathlib or npm dependencies.

## Run locally

From this directory, with Elan/Lean and Node 24 installed:

```sh
lake build --wfail
node check.mjs
```

From the repository root, `npm ci && npm test && npm run build` exercises the
production engine, including the callback regressions.

## Verification boundary

| Component | Proven over the exact model | Production comparison |
| --- | --- | --- |
| Fishing lifecycle | Only reeling can land; only a bite can hook; illegal events are no-ops; release never exceeds landings across arbitrary traces; duplicate land/release cannot repeat a transaction | All 77 phase/event pairs; actual engine routes transitions through the checked table |
| Encounter generation | Every positive number of transitions invalidates a captured generation | Generation comparisons and adversarial callback regressions |
| Fight terminal rules | Advanced landing requires safe tension, holding, no active attack and resolved trophy surge; break/slack take priority; caps never increase progress | Cartesian grid of moves, flags and threshold-adjacent inputs against actual `settleFight` and `safeLanding` |
| Tackle load | Extension and slack are mutually exclusive, individually bounded, and leave positive line above the landing floor | Actual `lineState` against exact numerator formulas |
| Frame clock | Bounded elapsed and step budget, nonzero progress for positive input, hidden reset, backward samples ignored, visible timestamps never regress | Real `frameDelta`, `advanceFishing` and `createFrameClock`, including exact and near-boundary inputs |

The abstract ledger counts gross landing rewards, not the spendable wallet.
The Lean model uses integer thousandths for normalized quantities, millimetres
for line lengths, and 240,000 ticks/second for elapsed time. The load formulas
retain exact fractional numerators. A positive step plan satisfies
`elapsed <= 4000 * steps` and `steps <= 15`, so equal rational substeps
conserve elapsed time while never exceeding 1/60s. JavaScript may use an extra
substep at a floating-point boundary to preserve that strict upper bound.

**What is not proved:** IEEE-754 refinement for arbitrary floating-point inputs,
the nonlinear spring integrator or fish behavior's eventual success, the entire
save/storage/browser system, event listener behavior or timing, rendering,
probability distributions, and the correctness of the complete JavaScript
implementation. The differential grid, full engine tests and targeted
regressions are finite evidence; they do not turn a model proof into a
whole-program proof.

## Audit

The baseline run for this PR reproduces six independent failures:
a callback advancing a new cast recursively, hook notification ordering, aliased
receipt arrays, a reward event reporting a later balance, backwards time
double-counting, and an epsilon in substep rounding allowing an oversized step.
The unchanged seventh test is a cancellation control. The production fixes
preserve gameplay thresholds, catch prices, saves and browser deployment.
