/** Keep the fishing simulation tied to elapsed time, even on a busy GPU. */
const MIN_FRAME = 1 / 240;
const MAX_FRAME = .25;
const MAX_STEP = 1 / 60;
const RESUME_GAP = .5;
const RESUME_STEP = .05;

/**
 * Preserve ordinary frame durations; bound unusually short/long ones.
 * Non-finite and non-positive input does not advance time. A gap longer than
 * half a second is treated as a resume, so returning cannot cost a fish.
 */
export function frameDelta(rawSeconds) {
  if (typeof rawSeconds !== 'number' || !Number.isFinite(rawSeconds) || rawSeconds <= 0) return 0;
  if (rawSeconds > RESUME_GAP) return RESUME_STEP;
  return Math.max(MIN_FRAME, Math.min(MAX_FRAME, rawSeconds));
}

/**
 * Advance a frame through small, equal simulation steps. A 100 ms frame gets
 * six updates, preserving the same fishing pace as rendering at 60 fps.
 * Returns the amount of simulation time advanced. Calling with raw time is
 * also safe, although callers normally pass frameDelta(rawSeconds).
 */
export function advanceFishing(game, dt) {
  const elapsed = frameDelta(dt);
  if (elapsed === 0) return 0;
  const steps = Math.ceil(elapsed / MAX_STEP - 1e-10);
  const step = elapsed / steps;
  for (let i = 0; i < steps; i++) game.update(step);
  return elapsed;
}
