import Lean

/-!
# Stillwater fieldwork

Executable model of the normalized expedition state in `src/fieldwork.js`.
Theorems concern natural-number progress and validated landed catches, not
floating-point simulation, storage, or the browser.
-/

set_option warningAsError true

namespace Stillwater.Fieldwork

/-- Count a matching landed catch only while the goal is incomplete. -/
def countStep (target n : Nat) (eligible : Bool) : Nat :=
  if eligible = true ∧ n < target then n + 1 else n

theorem countStep_bounds (target n : Nat) (eligible : Bool) (h : n ≤ target) :
    n ≤ countStep target n eligible ∧ countStep target n eligible ≤ target := by
  unfold countStep
  split <;> omega

theorem countStep_complete (target : Nat) (eligible : Bool) :
    countStep target target eligible = target := by
  simp [countStep]

/-- Distinct progress preserves insertion order. None represents an absent
    value or a catch that does not match the goal's predicate. -/
def uniqueStep [DecidableEq α] (target : Nat) (xs : List α) (value : Option α) :
    List α :=
  match value with
  | none => xs
  | some x => if xs.length < target ∧ x ∉ xs then xs ++ [x] else xs

theorem uniqueStep_bounds [DecidableEq α] (target : Nat) (xs : List α)
    (value : Option α) (h : xs.length ≤ target) :
    xs.length ≤ (uniqueStep target xs value).length ∧
      (uniqueStep target xs value).length ≤ target := by
  cases value with
  | none => simp [uniqueStep, h]
  | some x =>
    simp only [uniqueStep]
    split
    · rename_i hAdd
      simp only [List.length_append, List.length_cons, List.length_nil]
      omega
    · exact ⟨Nat.le_refl _, h⟩

theorem uniqueStep_nodup [DecidableEq α] (target : Nat) (xs : List α)
    (value : Option α) (h : xs.Nodup) :
    (uniqueStep target xs value).Nodup := by
  cases value with
  | none => exact h
  | some x =>
    simp only [uniqueStep]
    split
    · rename_i hAdd
      rw [List.Nodup, List.pairwise_append]
      refine ⟨h, by simp, ?_⟩
      intro a ha b hb hab
      have hbx : b = x := by simpa using hb
      exact hAdd.2 ((hab.trans hbx) ▸ ha)
    · exact h

theorem uniqueStep_duplicate [DecidableEq α] (target : Nat) (xs : List α)
    (x : α) (h : x ∈ xs) :
    uniqueStep target xs (some x) = xs := by
  simp [uniqueStep, h]

theorem uniqueStep_complete [DecidableEq α] (target : Nat) (xs : List α)
    (value : Option α) (h : xs.length = target) :
    uniqueStep target xs value = xs := by
  cases value <;> simp [uniqueStep, h]

/-- Only the transition into completion pays, not subsequent catches. -/
def completionBonus (target reward before after : Nat) : Nat :=
  if before < target ∧ after = target then reward else 0

def paid (target reward progress : Nat) : Nat :=
  if target ≤ progress then reward else 0

theorem bonus_telescope (target reward before after : Nat)
    (hMono : before ≤ after) (hBound : after ≤ target) :
    paid target reward before + completionBonus target reward before after =
      paid target reward after := by
  unfold paid completionBonus
  split <;> split <;> split <;> omega

/-- A finite sequence of catches, accumulating the actual per-transition bonus. -/
def run (step : σ → ι → σ) (progress : σ → Nat) (target reward : Nat)
    (state : σ) (inputs : List ι) : σ × Nat :=
  match inputs with
  | [] => (state, 0)
  | input :: rest =>
    let next := step state input
    let tail := run step progress target reward next rest
    (tail.1, completionBonus target reward (progress state) (progress next) + tail.2)

/-- For every finite trace of bounded monotone transitions, total payout is
    exactly the difference in completion entitlements, including a resumed
    trace whose initial state was already complete. -/
theorem run_sound (step : σ → ι → σ) (progress : σ → Nat) (target reward : Nat)
    (hStep : ∀ s i, progress s ≤ target →
      progress s ≤ progress (step s i) ∧ progress (step s i) ≤ target)
    (state : σ) (inputs : List ι) (h : progress state ≤ target) :
    progress state ≤ progress (run step progress target reward state inputs).1 ∧
      progress (run step progress target reward state inputs).1 ≤ target ∧
      paid target reward (progress state) + (run step progress target reward state inputs).2 =
        paid target reward (progress (run step progress target reward state inputs).1) := by
  induction inputs generalizing state with
  | nil => simp [run, h]
  | cons input rest ih =>
    have hNext := hStep state input h
    have hTail := ih (step state input) hNext.2
    have hBonus := bonus_telescope target reward (progress state)
      (progress (step state input)) hNext.1 hNext.2
    simp only [run]
    exact ⟨Nat.le_trans hNext.1 hTail.1, hTail.2.1, by omega⟩

/-- A bounded, newest-first log; entry data is opaque to the length proof. -/
def pushLog (limit : Nat) (entry : α) (recent : List α) : List α :=
  (entry :: recent).take limit

theorem pushLog_bounded (limit : Nat) (entry : α) (recent : List α) :
    (pushLog limit entry recent).length ≤ limit := by
  rw [pushLog, List.length_take]
  exact Nat.min_le_left _ _

theorem pushLog_newest (limit : Nat) (entry : α) (recent : List α) :
    pushLog (limit + 1) entry recent = entry :: recent.take limit := by
  rfl

open Lean

/-- Projection of the validated log entry. Weight and length are intentionally
    omitted: neither affects expedition progress. -/
structure LogEntry where
  fishId : String
  spot : String
  season : String
  period : String
  rig : String
  zone : Option String
  deriving FromJson, ToJson

/-- Catalog-authoritative rarity and normalized Boolean flags are supplied
    at the validation boundary. -/
structure Catch where
  entry : LogEntry
  rarity : String
  lureWorked : Bool
  hookRating : String
  cleanFight : Bool
  experienced : Bool
  deriving FromJson

inductive GoalKind where
  | count (eligible : Catch → Bool)
  | distinct (value : Catch → Option String)

structure Goal where
  id : String
  target : Nat
  reward : Nat
  kind : GoalKind

inductive Progress where
  | count (n : Nat)
  | distinct (xs : List String)

def Progress.size : Progress → Nat
  | .count n => n
  | .distinct xs => xs.length

def Goal.initial (g : Goal) : Progress :=
  match g.kind with
  | .count _ => .count 0
  | .distinct _ => .distinct []

def Goal.advance (g : Goal) (p : Progress) (c : Catch) : Progress :=
  match g.kind, p with
  | .count eligible, .count n => .count (countStep g.target n (eligible c))
  | .distinct value, .distinct xs => .distinct (uniqueStep g.target xs (value c))
  | _, _ => p

/-- The generic transition guarantees apply to the concrete goal dispatcher. -/
theorem goalStep_bounds (g : Goal) (p : Progress) (c : Catch)
    (h : p.size ≤ g.target) :
    p.size ≤ (g.advance p c).size ∧ (g.advance p c).size ≤ g.target := by
  cases g with
  | mk id target reward kind =>
    cases kind <;> cases p <;> simp only [Goal.advance, Progress.size] at *
    all_goals first
      | exact ⟨Nat.le_refl _, h⟩
      | exact countStep_bounds _ _ _ h
      | exact uniqueStep_bounds _ _ _ h

/-- Instantiation of the arbitrary-trace reward theorem for any expedition. -/
theorem goalTrace_sound (g : Goal) (p : Progress) (catches : List Catch)
    (h : p.size ≤ g.target) :
    let result := run g.advance Progress.size g.target g.reward p catches
    p.size ≤ result.1.size ∧ result.1.size ≤ g.target ∧
      paid g.target g.reward p.size + result.2 =
        paid g.target g.reward result.1.size := by
  exact run_sound g.advance Progress.size g.target g.reward
    (fun s c hs => goalStep_bounds g s c hs) p catches h

private def countGoal (id : String) (target reward : Nat)
    (eligible : Catch → Bool) : Goal :=
  ⟨id, target, reward, .count eligible⟩

private def uniqueGoal (id : String) (target reward : Nat)
    (value : Catch → Option String) : Goal :=
  ⟨id, target, reward, .distinct value⟩

/-- The thirteen authored goals, in the order used for completion receipts. -/
def goals : List Goal :=
  [ countGoal "pier-regular" 3 12 (fun c => c.entry.spot == "willow")
  , countGoal "first-light" 3 15 (fun c => c.entry.period == "dawn")
  , countGoal "night-watch" 3 18 (fun c => c.entry.period == "night")
  , uniqueGoal "casting-study" 3 18 (fun c => c.entry.zone)
  , uniqueGoal "tackle-study" 3 20 (fun c => some c.entry.rig)
  , countGoal "spinner-study" 2 16 (fun c => c.entry.rig == "spinner" && c.lureWorked)
  , countGoal "steady-hands" 3 24 (fun c =>
      c.experienced && c.hookRating == "clean" && c.cleanFight)
  , uniqueGoal "four-seasons" 4 30 (fun c => some c.entry.season)
  , uniqueGoal "pinehaven" 3 24 (fun c =>
      if c.entry.spot == "pines" then some c.entry.fishId else none)
  , uniqueGoal "moonfall" 4 36 (fun c =>
      if c.entry.spot == "moonfall" then some c.entry.fishId else none)
  , uniqueGoal "across-lake" 3 30 (fun c => some c.entry.spot)
  , uniqueGoal "rare-finds" 2 35 (fun c =>
      if c.rarity == "rare" || c.rarity == "legendary" then some c.entry.fishId else none)
  , uniqueGoal "living-journal" 10 45 (fun c => some c.entry.fishId)
  ]

theorem goal_count : goals.length = 13 := by decide

theorem goal_reward_total : (goals.map Goal.reward).sum = 323 := by decide

structure State where
  progress : List (Goal × Progress)
  recent : List LogEntry

def initial : State :=
  ⟨goals.map (fun g => (g, g.initial)), []⟩

structure Result where
  state : State
  bonus : Nat
  completed : List String

/-- An invalid catch (none) is a no-op. Each valid catch updates all goals and
    prepends exactly one log entry, independently of keep/release. -/
def record (s : State) (caught : Option Catch) : Result :=
  match caught with
  | none => ⟨s, 0, []⟩
  | some c =>
    let updates := s.progress.map fun (g, p) =>
      let next := g.advance p c
      ((g, next), completionBonus g.target g.reward p.size next.size)
    ⟨⟨updates.map Prod.fst, pushLog 12 c.entry s.recent⟩,
      (updates.map Prod.snd).sum,
      updates.filterMap (fun u => if u.2 > 0 then some u.1.1.id else none)⟩

theorem record_invalid (s : State) : record s none = ⟨s, 0, []⟩ := rfl

theorem record_log_bounded (s : State) (c : Catch) :
    (record s (some c)).state.recent.length ≤ 12 := by
  exact pushLog_bounded 12 c.entry s.recent

end Stillwater.Fieldwork
