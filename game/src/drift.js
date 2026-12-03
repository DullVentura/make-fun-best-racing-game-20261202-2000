// SUNSET COAST GP — drift: tyre smoke, skid marks and the drift boost.
// A car that holds a slide through a corner leaves visible proof (smoke
// puffs at the rear wheels, dark skid marks on the asphalt) and, if the
// slide lasts, earns a small speed boost out of the corner — so drifting is
// something you can SEE, not just hear.

/** How long a slide must last before the boost kicks in (seconds). */
export const DRIFT_BOOST_AFTER = 0.6;
/** Top-speed multiplier while the boost is live. */
export const DRIFT_BOOST_MULT = 1.08;

/**
 * Called once per car per step, after the car has moved and `car.skidding`
 * is known. Emits smoke + skid marks, tracks the slide, and sets
 * `car.drifting` / `car.driftBoost` for the physics and the renderer.
 */
export function updateDrift(state, car, dt, input) {
  const sliding = car.skidding && Math.abs(car.speed) > 200;
  if (sliding) {
    car.driftTime = (car.driftTime || 0) + dt;
    // Smoke puffs from both rear wheels.
    const bx = car.x - Math.cos(car.angle) * 20;
    const by = car.y - Math.sin(car.angle) * 20;
    const px = -Math.sin(car.angle);
    const py = Math.cos(car.angle);
    for (const side of [-1, 1]) {
      state.particles.push({
        x: bx + px * side * 10,
        y: by + py * side * 10,
        vx: -Math.cos(car.angle) * 40 + (state.random() - 0.5) * 50,
        vy: -Math.sin(car.angle) * 40 + (state.random() - 0.5) * 50,
        life: 0.9,
        maxLife: 0.9,
        kind: 'smoke',
        size: 10,
      });
    }
    // Skid marks on the asphalt.
    state.skids.push({ x: car.x, y: car.y, angle: car.angle, life: 1 });
    if (state.skids.length > 220) state.skids.splice(0, state.skids.length - 220);
  } else {
    car.driftTime = 0;
  }
  car.drifting = sliding;
  const boosted = sliding && car.driftTime >= DRIFT_BOOST_AFTER;
  if (boosted && !car.driftBoost && car === state.player) {
    state.driftFlash = 1.4;
  }
  car.driftBoost = boosted;
}
