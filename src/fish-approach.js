// The underwater encounter is presentation only: never consume fishing RNG
// or change the bite window. All distances are in lake-space world units.
const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = (a, b, value) => {
  const t = clamp01((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const END = .42;
const NOSE_CLEARANCE = .25;
const WAKE_LENGTH = 1.42;
const HALF_WIDTH = .65;

// Prefer open water beyond the cast, alternating sides on successive casts.
// Check the whole swim corridor, including the trailing wake, not just the
// endpoints. Where a cast is close to land, gracefully omit the moving cue.
export function planApproach(target, origin, groundHeight, variant = 0) {
  if (![target?.x, target?.z, origin?.x, origin?.z].every(Number.isFinite)) return null;
  const dx = target.x - origin.x, dz = target.z - origin.z;
  const heading = Math.hypot(dx, dz) > .01 ? Math.atan2(dz, dx) : 0;
  const side = variant % 2 ? -1 : 1;
  const offsets = [32 * side, -32 * side, 0, 65 * side, -65 * side, 100 * side, -100 * side, 180];
  for (const distance of [2.8, 1.8, 1.1]) {
    for (const offset of offsets) {
      const angle = heading + offset * Math.PI / 180;
      const x = Math.cos(angle), z = Math.sin(angle);
      const extent = distance + WAKE_LENGTH;
      let clear = true;
      if (typeof groundHeight === 'function') {
        const steps = Math.ceil((extent + NOSE_CLEARANCE) / .25);
        for (let i = 0; i <= steps && clear; i++) {
          const d = -NOSE_CLEARANCE + (extent + NOSE_CLEARANCE) * i / steps;
          for (const across of [-HALF_WIDTH, 0, HALF_WIDTH]) {
            if (!(groundHeight(target.x + x * d - z * across, target.z + z * d + x * across) < 0)) {
              clear = false;
              break;
            }
          }
        }
      }
      if (clear) return { x, z, distance, heading: Math.atan2(-z, x) };
    }
  }
  return null;
}

// Spinner twitches can jump or briefly rewind the presentation clock.
// A bounded, forward-only visual clock prevents a fish from teleporting or
// swimming backward; it catches up smoothly without affecting actual timing.
export function advanceApproachProgress(previous, desired, dt) {
  const from = Number.isFinite(previous) ? clamp01(previous) : 0;
  const to = Number.isFinite(desired) ? clamp01(desired) : from;
  const step = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) * 1.8 : 0;
  return Math.min(1, from + Math.min(step, Math.max(0, to - from)));
}

// First glide, then linger alongside the float, then close the last few
// centimeters. The wake dies away as the fish slows. The bite itself
// retains the existing splash, bobber dip and audio cue.
export function approachPose(plan, progress, { biting = false, reducedMotion = false } = {}) {
  if (!plan) return null;
  // The bite must remain immediately readable even after a dropped frame.
  // Its splash masks the last small shift to the float.
  if (biting) return { distance: END, shadow: 1, wake: 0 };
  const p = Number.isFinite(progress) ? clamp01(progress) : 0;
  const visibility = smooth(.18, .36, p);
  const glide = smooth(.16, .59, p);
  const settle = smooth(.60, 1, p);
  const distance = .68 + (plan.distance - .68) * (1 - glide) - (.68 - END) * settle;
  const shadow = visibility * (.70 + .30 * smooth(.53, .94, p));
  const wake = visibility * (1 - smooth(.40, .72, p));
  if (reducedMotion) {
    // Keep a stationary, softly appearing silhouette, with no traveling wake.
    return { distance: END, shadow: smooth(.48, .68, p) * .75, wake: 0 };
  }
  return { distance, shadow, wake };
}

// A pair of curved, feathered surface crests. Local +X trails the fish's
// snout (-X); vertex alpha fades both ends instead of drawing hard lines.
export function wakeRibbon() {
  const stations = [
    [.10, .07, .007, 0],
    [.34, .13, .037, .86],
    [.68, .25, .046, .68],
    [1.08, .39, .028, .32],
    [WAKE_LENGTH, .55, .003, 0],
  ];
  const positions = [], colors = [], indices = [];
  for (const side of [-1, 1]) {
    const start = positions.length / 3;
    for (const [x, z, half, alpha] of stations) {
      for (const edge of [-1, 1]) {
        positions.push(x, 0, side * (z + edge * half));
        colors.push(1, 1, 1, alpha);
      }
    }
    for (let i = 0; i < stations.length - 1; i++) {
      const a = start + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return { positions, colors, indices };
}
