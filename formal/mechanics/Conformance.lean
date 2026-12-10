import Stillwater.Mechanics

set_option warningAsError true
open Lean Stillwater.Mechanics

private def phases : List Phase := [.idle, .casting, .waiting, .bite, .reeling, .caught, .escaped]
private def events : List Event :=
  [.cast, .splash, .bite, .hook, .land, .escape, .cancel, .keep, .release, .expire, .spot]
private def moves : List Move := [.cruise, .tell, .run, .recover]
private def flags : List Bool := [false, true]

private def phaseName : Phase → String
  | .idle => "idle" | .casting => "casting" | .waiting => "waiting" | .bite => "bite"
  | .reeling => "reeling" | .caught => "caught" | .escaped => "escaped"

private def eventName : Event → String
  | .cast => "cast" | .splash => "splash" | .bite => "bite" | .hook => "hook"
  | .land => "land" | .escape => "escape" | .cancel => "cancel" | .keep => "keep"
  | .release => "release" | .expire => "expire" | .spot => "spot"

private def moveName : Move → String
  | .cruise => "cruise" | .tell => "tell" | .run => "run" | .recover => "recover"

private def outcomeName : Outcome → Option String
  | .ongoing => none | .tension => some "tension" | .slack => some "slack" | .land => some "land"

private def row (kind : String) (values : List Json) : IO Unit :=
  IO.println (toJson (toJson kind :: values)).compress

def main : IO Unit := do
  for p in phases do
    for e in events do
      row "phase" [toJson (phaseName p), toJson (eventName e),
        toJson ((phaseStep p e).map phaseName)]
  for a in [0, 1, 2, 10, 1000000] do
    for b in [0, 1, 2, 10, 1000000] do
      row "generation" [toJson a, toJson b, toJson (samePhase a b)]
  for move in moves do
    for tension in [40, 159, 160, 161, 500, 759, 760, 761, 1000] do
      for progress in [0, 979, 980, 989, 990, 999, 1000] do
        for tutorial in flags do
          for trophy in flags do
            for finalRun in flags do
              for finalSurge in flags do
                for holding in flags do
                  for broken in flags do
                    for lost in flags do
                      let f : FightInput := ⟨progress, tension, tutorial, trophy, finalRun, finalSurge, move⟩
                      let result := settleFight f holding broken lost
                      row "fight" [toJson (moveName move), toJson tension, toJson progress,
                        toJson tutorial, toJson trophy, toJson finalRun, toJson finalSurge,
                        toJson holding, toJson broken, toJson lost, toJson (safeLanding f),
                        toJson result.1, toJson (outcomeName result.2)]
  for path in [3200, 4000, 10000, 13200, 26000] do
    for tension in [0, 39, 40, 99, 100, 101, 160, 760, 999, 1000, 1100] do
      for line in [0, 1, 2, 3, 4] do
        row "line" [toJson path, toJson tension, toJson line, toJson (extensionUnits tension line),
          toJson (slackUnits path tension)]
  let boundaries := [0, 1, 999, 1000, 1001, 59999, 60000, 60001, 119999, 120000, 120001, 240000]
  let rawFrames := boundaries ++ (List.range 16).flatMap (fun n => [n*4000-1, n*4000, n*4000+1])
    ++ (List.range 521).map (fun n => n*251)
  for raw in rawFrames do
    row "frame" [toJson raw, toJson (frameDelta raw), toJson (substeps (frameDelta raw))]
  let mut previous := none
  for (ms, visible) in ([(1000,true),(990,true),(1000,true),(1016,true),
      (1017,true),(1034,true),(3000,true),(3100,false),(40000,false),
      (40000,true),(40016,true),(40010,true),(40032,true)] : List (Nat × Bool)) do
    let result := clockStep previous (ms * 240) visible
    row "clock" [toJson ms, toJson visible, toJson result.2]
    previous := result.1
