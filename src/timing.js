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
 * The renderer knows whether the page is visible. A slow *visible* frame
 * must not be mistaken for a suspended tab: at 1 FPS the old resume branch
 * advanced just 50 ms per second. Cap the catch-up at 250 ms so a stalled
 * frame cannot consume a whole bite or break a line in one render.
 * Explicit visibility changes reset the clock, so hidden time never advances
 * fishing, even if the browser stops invoking animation callbacks.
 */
export function createFrameClock() {
  let previous = null;
  return {
    reset() { previous = null; },
    sample(now, visible = true) {
      if (!visible) { previous = null; return 0; }
      if (!Number.isFinite(now)) return 0;
      if (previous === null) { previous = now; return 0; }
      // Ignore duplicate or out-of-order timestamps without moving the clock
      // backwards and counting the same interval again on the next sample.
      if (now <= previous) return 0;
      const elapsed = (now - previous) / 1000;
      previous = now;
      return Math.max(MIN_FRAME, Math.min(MAX_FRAME, elapsed));
    },
  };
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
  let steps = Math.ceil(elapsed / MAX_STEP - 1e-10);
  // The tolerance avoids extra steps at roundoff-level exact multiples, but
  // never permit it to create a step larger than the actual safety bound.
  if (elapsed / steps > MAX_STEP) steps += 1;
  const step = elapsed / steps;
  for (let i = 0; i < steps; i++) game.update(step);
  return elapsed;
}
