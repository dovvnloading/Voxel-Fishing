/** Discrete fishing rules shared by the simulation and the Lean conformance check.
 * No rendering, time, random numbers, or mutable state.
 */

/** Return null for a forbidden event; legal self-transitions reset phase time. */
export function phaseStep(phase, event) {
  switch (event) {
    case 'cast': return phase === 'idle' || phase === 'escaped' ? 'casting' : null;
    case 'splash': return phase === 'casting' ? 'waiting' : null;
    case 'bite': return phase === 'waiting' ? 'bite' : null;
    case 'hook': return phase === 'bite' ? 'reeling' : null;
    case 'land': return phase === 'reeling' ? 'caught' : null;
    case 'escape': return phase === 'bite' || phase === 'reeling' ? 'escaped' : null;
    case 'cancel': return phase === 'casting' || phase === 'waiting' ? 'idle' : null;
    case 'keep':
    case 'release': return phase === 'caught' ? 'idle' : null;
    case 'expire': return phase === 'escaped' ? 'idle' : null;
    case 'spot': return phase === 'idle' || phase === 'escaped' ? 'idle' : null;
    default: return null;
  }
}

/** The generation, not the phase name, identifies an in-flight update. */
export const samePhase = (captured, current) => captured === current;

export function safeLanding(f) {
  return f.tension >= .16 && f.tension <= .76 &&
    f.move !== 'tell' && f.move !== 'run' && !f.finalSurge && (!f.trophy || f.finalRun);
}

/** Resolve the normalized terminal state after integration. Loss has priority
 * over landing, even if retrieval reaches 100% on the same simulation step.
 * Tutorial fights retain their original forgiving finish.
 */
export function settleFight(f, holding, lineBroken, hookLost) {
  let progress = f.progress;
  if ((f.trophy && !f.finalRun) || f.finalSurge) progress = Math.min(.98, progress);
  if (!f.tutorial && (!holding || !safeLanding(f))) progress = Math.min(.99, progress);
  const outcome = lineBroken ? 'tension' : hookLost ? 'slack' : progress >= 1 ? 'land' : null;
  return { progress, outcome };
}
