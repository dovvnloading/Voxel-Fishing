import Stillwater.Fieldwork

set_option warningAsError true

open Lean Stillwater.Fieldwork

private def progressJson (p : Progress) : Json :=
  match p with
  | .count n => toJson n
  | .distinct xs => toJson xs

private def snapshot (r : Result) : Json :=
  Json.mkObj [
    ("progress", Json.mkObj (r.state.progress.map fun (g, p) => (g.id, progressJson p))),
    ("recent", toJson r.state.recent),
    ("bonus", toJson r.bonus),
    ("completed", toJson r.completed)
  ]

/-- Input: one JSON line containing a list of independent catch traces.
    Output: goal metadata followed by one JSON line per transition. -/
def main : IO Unit := do
  let stdin ← IO.getStdin
  let input ← stdin.getLine
  let traces ← match Json.parse input >>= (fromJson? :
      Json → Except String (List (List (Option Catch)))) with
    | .ok traces => pure traces
    | .error message => throw (IO.userError message)
  IO.println (toJson (goals.map fun g => Json.mkObj [
    ("id", toJson g.id), ("target", toJson g.target), ("reward", toJson g.reward)
  ])).compress
  for trace in traces do
    let mut state := initial
    for caught in trace do
      let result := record state caught
      IO.println (snapshot result).compress
      state := result.state
