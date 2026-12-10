import Lean

/-!
# Stillwater fishing mechanics

Executable models of the discrete lifecycle, terminal fight rules, line-load
arithmetic and frame clock. Tension/progress use thousandths; time uses
240,000 ticks per second. All proofs are over exact natural numbers.
-/
set_option warningAsError true
namespace Stillwater.Mechanics

inductive Phase where
  | idle | casting | waiting | bite | reeling | caught | escaped
  deriving DecidableEq, Repr

inductive Event where
  | cast | splash | bite | hook | land | escape | cancel | keep | release | expire | spot
  deriving DecidableEq, Repr

/-- Every committed transition in the production engine passes through this table. -/
def phaseStep : Phase → Event → Option Phase
  | .idle, .cast => some .casting
  | .escaped, .cast => some .casting
  | .casting, .splash => some .waiting
  | .waiting, .bite => some .bite
  | .bite, .hook => some .reeling
  | .reeling, .land => some .caught
  | .bite, .escape => some .escaped
  | .reeling, .escape => some .escaped
  | .casting, .cancel => some .idle
  | .waiting, .cancel => some .idle
  | .caught, .keep => some .idle
  | .caught, .release => some .idle
  | .escaped, .expire => some .idle
  | .idle, .spot => some .idle
  | .escaped, .spot => some .idle
  | _, _ => none

theorem caught_requires_land (p : Phase) (e : Event) :
    phaseStep p e = some .caught ↔ p = .reeling ∧ e = .land := by
  cases p <;> cases e <;> decide

theorem hook_requires_bite (p : Phase) :
    phaseStep p .hook = some .reeling ↔ p = .bite := by
  cases p <;> decide

theorem cast_requires_idle_or_escaped (p : Phase) :
    phaseStep p .cast = some .casting ↔ p = .idle ∨ p = .escaped := by
  cases p <;> decide

/-- Gross earnings, not the spendable wallet; purchases are outside this ledger.
A loaded journal starts idle. A caught phase reserves one not-yet-resolved fish. -/
structure Ledger where
  phase : Phase
  landed : Nat
  released : Nat
  earned : Nat
  deriving DecidableEq, Repr

def Ledger.valid (s : Ledger) : Prop :=
  s.released + (if s.phase = .caught then 1 else 0) ≤ s.landed

def apply (s : Ledger) (e : Event) (reward : Nat) : Ledger :=
  match phaseStep s.phase e with
  | none => s
  | some p =>
    ⟨p, s.landed + (if e = .land then 1 else 0),
      s.released + (if e = .release then 1 else 0),
      s.earned + (if e = .land then reward else 0)⟩

theorem apply_valid (s : Ledger) (e : Event) (reward : Nat) (h : s.valid) :
    (apply s e reward).valid := by
  cases s with
  | mk p l r c =>
    cases p <;> cases e <;> simp [Ledger.valid, apply, phaseStep] at * <;> omega

theorem apply_monotone (s : Ledger) (e : Event) (reward : Nat) :
    s.landed ≤ (apply s e reward).landed ∧
    s.released ≤ (apply s e reward).released ∧
    s.earned ≤ (apply s e reward).earned := by
  cases s with
  | mk p l r c =>
    cases p <;> cases e <;> simp [apply, phaseStep] <;> omega

theorem nonlanding_no_credit (s : Ledger) (e : Event) (reward : Nat) (h : e ≠ .land) :
    (apply s e reward).earned = s.earned ∧ (apply s e reward).landed = s.landed := by
  cases s with
  | mk p l r c =>
    cases p <;> cases e <;> simp [apply, phaseStep] at *

theorem duplicate_land_noop (s : Ledger) (r₁ r₂ : Nat) :
    apply (apply s .land r₁) .land r₂ = apply s .land r₁ := by
  cases s with
  | mk p l r c => cases p <;> rfl

theorem duplicate_release_noop (s : Ledger) (r₁ r₂ : Nat) :
    apply (apply s .release r₁) .release r₂ = apply s .release r₁ := by
  cases s with
  | mk p l r c => cases p <;> rfl

def trace (s : Ledger) : List (Event × Nat) → Ledger
  | [] => s
  | (e, reward) :: rest => trace (apply s e reward) rest

theorem trace_valid (s : Ledger) (events : List (Event × Nat)) (h : s.valid) :
    (trace s events).valid := by
  induction events generalizing s with
  | nil => exact h
  | cons x xs ih =>
    rcases x with ⟨e, reward⟩
    exact ih (apply s e reward) (apply_valid s e reward h)

theorem trace_monotone (s : Ledger) (events : List (Event × Nat)) :
    s.landed ≤ (trace s events).landed ∧ s.released ≤ (trace s events).released ∧
      s.earned ≤ (trace s events).earned := by
  induction events generalizing s with
  | nil => simp [trace]
  | cons x xs ih =>
    rcases x with ⟨e, reward⟩
    have a := apply_monotone s e reward
    have b := ih (apply s e reward)
    exact ⟨Nat.le_trans a.1 b.1, Nat.le_trans a.2.1 b.2.1, Nat.le_trans a.2.2 b.2.2⟩

theorem released_never_exceeds_landed (s : Ledger) (events : List (Event × Nat))
    (h : s.valid) : (trace s events).released ≤ (trace s events).landed := by
  have hv := trace_valid s events h
  unfold Ledger.valid at hv
  omega

/-- An accepted transition advances the generation, even if the phase name repeats. -/
def samePhase (captured current : Nat) : Bool := decide (captured = current)

theorem stale_generation_rejected (captured steps : Nat) (h : 0 < steps) :
    samePhase captured (captured + steps) = false := by
  simp [samePhase]
  omega

inductive Move where
  | cruise | tell | run | recover
  deriving DecidableEq, Repr

inductive Outcome where
  | ongoing | tension | slack | land
  deriving DecidableEq, Repr

structure FightInput where
  progress : Nat
  tension : Nat
  tutorial : Bool
  trophy : Bool
  finalRun : Bool
  finalSurge : Bool
  move : Move
  deriving Repr

/-- Closed safety band, no telegraph/run, and all required trophy surges resolved. -/
def safeLanding (f : FightInput) : Bool :=
  decide (160 ≤ f.tension ∧ f.tension ≤ 760 ∧ f.move ≠ .tell ∧ f.move ≠ .run ∧
    f.finalSurge = false ∧ (f.trophy = false ∨ f.finalRun = true))

def trophyBlocked (f : FightInput) : Prop :=
  (f.trophy = true ∧ f.finalRun = false) ∨ f.finalSurge = true

instance (f : FightInput) : Decidable (trophyBlocked f) := by
  unfold trophyBlocked
  infer_instance

def advancedBlocked (f : FightInput) (holding : Bool) : Prop :=
  f.tutorial = false ∧ (holding = false ∨ safeLanding f = false)

instance (f : FightInput) (holding : Bool) : Decidable (advancedBlocked f holding) := by
  unfold advancedBlocked
  infer_instance

def cappedProgress (f : FightInput) (holding : Bool) : Nat :=
  let p := if trophyBlocked f then min 980 f.progress else f.progress
  if advancedBlocked f holding then min 990 p else p

def terminal (progress : Nat) (broken lost : Bool) : Outcome :=
  if broken then .tension else if lost then .slack else
    if 1000 ≤ progress then .land else .ongoing

def settleFight (f : FightInput) (holding broken lost : Bool) : Nat × Outcome :=
  let p := cappedProgress f holding
  (p, terminal p broken lost)

theorem cap_never_increases (f : FightInput) (holding : Bool) :
    cappedProgress f holding ≤ f.progress := by
  unfold cappedProgress
  split <;> split <;> omega

theorem normalized_progress (f : FightInput) (holding : Bool) (h : f.progress ≤ 1000) :
    cappedProgress f holding ≤ 1000 :=
  Nat.le_trans (cap_never_increases f holding) h

theorem trophy_cap (f : FightInput) (holding : Bool) (h : trophyBlocked f) :
    cappedProgress f holding ≤ 980 := by
  unfold cappedProgress
  simp only [if_pos h]
  split <;> omega

theorem advanced_cap (f : FightInput) (holding : Bool) (h : advancedBlocked f holding) :
    cappedProgress f holding ≤ 990 := by
  unfold cappedProgress
  simp only [if_pos h]
  exact Nat.min_le_left _ _

theorem line_break_priority (f : FightInput) (holding lost : Bool) :
    (settleFight f holding true lost).2 = .tension := rfl

theorem slack_priority (f : FightInput) (holding : Bool) :
    (settleFight f holding false true).2 = .slack := rfl

theorem terminal_land (p : Nat) (broken lost : Bool) :
    terminal p broken lost = .land ↔ broken = false ∧ lost = false ∧ 1000 ≤ p := by
  cases broken <;> cases lost <;> simp [terminal]
  split <;> simp_all

theorem land_requires_safe_advanced (f : FightInput) (holding broken lost : Bool)
    (ht : f.tutorial = false) (h : (settleFight f holding broken lost).2 = .land) :
    holding = true ∧ safeLanding f = true ∧ broken = false ∧ lost = false := by
  have hp := (terminal_land (cappedProgress f holding) broken lost).mp h
  have hn : ¬ advancedBlocked f holding := by
    intro hb
    have hc := advanced_cap f holding hb
    omega
  unfold advancedBlocked at hn
  cases holding <;> cases hs : safeLanding f <;> simp_all

theorem no_land_during_trophy_surge (f : FightInput) (holding broken lost : Bool)
    (ht : trophyBlocked f) : (settleFight f holding broken lost).2 ≠ .land := by
  intro h
  have hp := (terminal_land (cappedProgress f holding) broken lost).mp h
  have hc := trophy_cap f holding ht
  omega

theorem safe_finish_lands (f : FightInput) (h : f.progress = 1000)
    (ht : ¬ trophyBlocked f) (hs : safeLanding f = true) :
    settleFight f true false false = (1000, .land) := by
  simp [settleFight, cappedProgress, advancedBlocked, terminal, h, ht, hs]

/-! Line geometry. Lengths use millimetres. Extension's denominator is 900;
slack's is 60,000. The numerator form avoids truncation of fractional loads. -/

def extensionUnits (tension line : Nat) : Nat :=
  (900 + 150 * min 3 line) * min 900 (tension - 100)

def slackUnits (path tension : Nat) : Nat :=
  min 450000 (120000 + 25 * path) * min 60 (100 - tension)

theorem line_load_exclusive (path tension line : Nat) :
    extensionUnits tension line = 0 ∨ slackUnits path tension = 0 := by
  by_cases h : tension ≤ 100
  · left
    simp [extensionUnits, Nat.sub_eq_zero_of_le h]
  · right
    have hl : 100 ≤ tension := by omega
    simp [slackUnits, Nat.sub_eq_zero_of_le hl]

theorem extension_bounded (tension line : Nat) : extensionUnits tension line ≤ 1215000 := by
  have hl : min 3 line ≤ 3 := Nat.min_le_left _ _
  have ht : min 900 (tension - 100) ≤ 900 := Nat.min_le_left _ _
  have hc : 900 + 150 * min 3 line ≤ 1350 := by omega
  exact Nat.mul_le_mul hc ht

theorem slack_bounded (path tension : Nat) : slackUnits path tension ≤ 27000000 := by
  exact Nat.mul_le_mul (Nat.min_le_left _ _) (Nat.min_le_left _ _)

/-- With the 3.2-unit landing floor, even maximum extension leaves positive line. -/
theorem positive_deployed_line (path tension line : Nat) (h : 3200 ≤ path) :
    extensionUnits tension line < path * 900 := by
  have he := extension_bounded tension line
  omega

/-! Exact frame clock: 240,000 ticks/s makes 1/240s, 1/60s and all
production decimal limits integral. JS additionally rejects non-finite inputs. -/

def clampFrame (raw : Nat) : Nat :=
  if raw < 1000 then 1000 else if 60000 < raw then 60000 else raw

def frameDelta (raw : Nat) : Nat :=
  if raw = 0 then 0 else if 120000 < raw then 12000 else clampFrame raw

def substeps (elapsed : Nat) : Nat := (elapsed + 3999) / 4000

theorem clamp_frame_bounds (raw : Nat) : 1000 ≤ clampFrame raw ∧ clampFrame raw ≤ 60000 := by
  unfold clampFrame
  split <;> try split <;> omega

theorem frame_bounds (raw : Nat) : frameDelta raw ≤ 60000 := by
  have hc := clamp_frame_bounds raw
  unfold frameDelta
  split <;> try split <;> omega

theorem frame_positive (raw : Nat) (h : 0 < raw) : 0 < frameDelta raw := by
  have hc := clamp_frame_bounds raw
  unfold frameDelta
  split <;> try split <;> omega

/-- Exact equal-step plan: <=15 steps, each <=1/60s; multiplying the
average step by the number of steps returns the original elapsed time. -/
theorem substep_budget (raw : Nat) :
    substeps (frameDelta raw) ≤ 15 ∧ frameDelta raw ≤ 4000 * substeps (frameDelta raw) := by
  have hb := frame_bounds raw
  unfold substeps
  omega

theorem substeps_nonzero (raw : Nat) (h : 0 < raw) : 0 < substeps (frameDelta raw) := by
  have hp := frame_positive raw h
  unfold substeps
  omega

def clockStep (previous : Option Nat) (now : Nat) (visible : Bool) : Option Nat × Nat :=
  if !visible then (none, 0) else
    match previous with
    | none => (some now, 0)
    | some p => if now ≤ p then (some p, 0) else (some now, clampFrame (now - p))

theorem hidden_clock_resets (previous : Option Nat) (now : Nat) :
    clockStep previous now false = (none, 0) := rfl

theorem first_visible_sample_zero (now : Nat) :
    clockStep none now true = (some now, 0) := rfl

theorem backward_clock_ignored (previous now : Nat) (h : now ≤ previous) :
    clockStep (some previous) now true = (some previous, 0) := by
  simp [clockStep, h]

theorem visible_clock_monotone (previous now : Nat) :
    ∃ next, (clockStep (some previous) now true).1 = some next ∧ previous ≤ next := by
  by_cases h : now ≤ previous
  · exact ⟨previous, by simp [clockStep, h], Nat.le_refl _⟩
  · exact ⟨now, by simp [clockStep, h], by omega⟩

end Stillwater.Mechanics
