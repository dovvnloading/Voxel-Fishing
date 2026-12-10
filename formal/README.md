# Stillwater · formal model

This directory adds a dependency-free Lean 4 specification of Stillwater's
fieldwork expeditions. It does not change the game or its deployment.

## Run locally

Install [Elan](https://github.com/leanprover/elan) and Node.js 24+. From the
repository root:

```sh
cd formal
lake build --wfail
node check.mjs
```

The pinned toolchain is in `lean-toolchain`. There is no Mathlib or npm
installation required for these checks. CI runs the same build and differential
check. Lean warnings are errors.

## What is proved

| Property | Lean declaration |
| --- | --- |
| Count progress is monotone and bounded; completion is absorbing | `countStep_bounds`, `countStep_complete` |
| Distinct progress is monotone, bounded, and preserves uniqueness | `uniqueStep_bounds`, `uniqueStep_nodup` |
| Repeated values and completed distinct goals do not change progress | `uniqueStep_duplicate`, `uniqueStep_complete` |
| The bonus is paid only on the transition to completion | `bonus_telescope` |
| For every finite catch trace, each goal pays at most its reward, and an already-complete starting goal pays nothing | `run_sound`, `goalTrace_sound` |
| Newest-first history is bounded; valid catches retain at most 12 entries | `pushLog_bounded`, `pushLog_newest`, `record_log_bounded` |
| Invalid catches are identity transitions with no bonus | `record_invalid` |
| The authored catalog has 13 goals and 323 total available bonus tokens | `goal_count`, `goal_reward_total` |

The trace theorem is stronger than testing a particular playthrough: the initial
progress is any bounded state and the catch sequence is arbitrary. Its equation
says that initially paid entitlement plus all transition bonuses equals the final
entitlement (zero or the configured reward). The proof does not assert that
every arbitrary sequence eventually completes a goal.

## Correspondence to production

- `countStep`, `uniqueStep`, `completionBonus` and `record` model
  `recordFieldCatch` in [src/fieldwork.js](../src/fieldwork.js).
- `goals` contains all 13 authored IDs, target counts, reward values and
  catch predicates, in receipt order. The production catalog is the source of
  rarity. A missing or invalid cast zone becomes `none` after validation.
- `Conformance.lean` runs the executable model; `check.mjs` feeds it
  deterministic traces, compares **every** transition's progress (including
  ordered distinct values), bonus, completion receipt IDs and projected log
  against the actual JavaScript functions, and checks valid-save round trips.
  Traces include duplicate catches, invalid entries, untrusted rarity/flags,
  missing zones, all authored habitat combinations and opposite catch orders.
  The catalog traces must complete all 13 goals, pay 323 tokens, and retain
  only 12 log entries.

## Trust boundary and limitations

This is a proof of the Lean model, not a verification of the JavaScript runtime.
Differential tests are finite evidence of correspondence, not a refinement
proof. The model accepts validated catches or an invalid-catch marker and assumes
normalized, bounded progress; arbitrary saved JSON parsing, catalog validity,
weight/length clamping, browser persistence/atomicity, UI, timing, randomness,
fight physics and WebGL are outside its proof boundary. The projected catch log
omits weight and length. No claim is made about adversarial save edits or
rollback to an earlier save. The existing JavaScript integration tests remain
responsible for these behaviors.

When editing fieldwork goal predicates, targets or rewards, update the Lean
specification and conformance traces in the same PR. Do not weaken a proof or
remove a conformance check just to make CI pass.
