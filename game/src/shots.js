// The screenshot scenes behind ?shot=start|race|battle|finish (+race2/battle2
// for the Harbour circuit). Each one plays the real rules forward from a
// fresh world for a fixed number of steps, steered by the same AI that drives
// the rivals (with nitro on the straights), so every frame is what a real
// race looks like — and the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

/** The shot autopilot: the rival AI, but committed — nitro on every straight. */
function shotPilot(world, car) {
  const input = world.aiInput(car, STEP);
  // Nitro when the road ahead is straight and the tank has something in it.
  input.nitro = car.nitro > 25 && car.speed > 300 && car.targetSpeed > 560;
  // A touch quicker than the pack, so the player is always in the fight.
  input.band = 1.05;
  // Show-off oversteer: enter corners hot, full lock, hold the slide, so
  // drift smoke, skid marks and the boost read on camera (a human driver
  // steering full-lock and braking late does the same thing — this only
  // stages it for the shot). The wall keeps a too-hot entry on the road.
  if (car.targetSpeed < 520 && car.speed > 300) {
    if (Math.abs(input.steer) > 0.3) input.steer = Math.sign(input.steer);
    input.brake = car.speed > car.targetSpeed + 140 ? 1 : 0;
    input.throttle = 1;
  }
  return input;
}

function simulate(world, seconds) {
  const steps = Math.round(seconds / STEP);
  let events = 0;
  for (let i = 0; i < steps; i += 1) {
    const player = world.state.player;
    if (world.state.phase === 'finished') break;
    events |= world.step(STEP, shotPilot(world, player));
  }
  return events;
}

/**
 * Step until the race clock reaches `minTime`, then keep stepping (at most
 * `extra` more seconds) until the player is visibly drifting ON the road.
 * The two Harbour shots aim at different corners — the hairpin for the
 * cover, the dock bend for the battle — so the set is not the same frame
 * twice.
 */
function simulateUntilDriftAt(world, minTime, extra = 2.0) {
  const player = world.state.player;
  const deadline = minTime + extra;
  let guard = 0;
  while (world.state.raceTime < deadline && guard < 10000) {
    guard += 1;
    if (world.state.phase === 'finished') break;
    world.step(STEP, shotPilot(world, player));
    if (world.state.raceTime >= minTime && player.drifting && !player.offTrack) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it plus
 * debug numbers the screenshot driver logs.
 */
export function stageShot(name, world) {
  const debug = () => {
    const p = world.state.player;
    return {
      lap: p.lap, pos: p.position, speed: Math.round(p.speed * 0.32),
      raceTime: +world.state.raceTime.toFixed(1), phase: world.state.phase,
      s: Math.round(p.s), track: world.state.trackId,
      drifting: p.drifting, smoke: world.state.particles.filter((x) => x.kind === 'smoke').length,
    };
  };
  const track = name === 'race2' || name === 'battle2' ? 'harbour'
    : name === 'race3' ? 'cliffside' : 'sunset';
  world.reset('pro', track);
  const player = world.state.player;
  player.aiPace = 1.04; // the shot player is quick, so the fight is on screen
  if (name === 'start') {
    simulate(world, 2.4); // four of the five start lights lit, grid lined up
    return { screen: SCREEN_PLAY, best: 0, debug: debug() };
  }
  if (name === 'battle') {
    simulate(world, 30); // lap 3, duelling for the lead at the hairpin
    return { screen: SCREEN_PLAY, best: 0, debug: debug() };
  }
  if (name === 'race2') {
    // The cover: Harbour, lap 2, sliding through the S-curves with smoke
    // and the pack in frame — BEST LAP already shows a real time.
    simulateUntilDriftAt(world, 21.9);
    return { screen: SCREEN_PLAY, best: 0, debug: debug() };
  }
  if (name === 'race3') {
    // The cover: Cliffside, lap 2, sliding through the cliff hairpin with
    // the pack still close — the new track reads at a glance.
    simulateUntilDriftAt(world, 14.0);
    return { screen: SCREEN_PLAY, best: 0, debug: debug() };
  }
  if (name === 'battle2') {
    // Final-lap hairpin duel: late braking, smoke, the pack right behind.
    simulateUntilDriftAt(world, 31.2);
    return { screen: SCREEN_PLAY, best: 0, debug: debug() };
  }
  if (name === 'finish') {
    let events = 0;
    for (let i = 0; i < 400 / STEP; i += 1) {
      events |= world.step(STEP, shotPilot(world, player));
      if (events & EVENT_FINISH) break;
    }
    simulate(world, 0.5);
    return { screen: SCREEN_OVER, best: 0, debug: debug() };
  }
  // Default: 'race', the cover — mid-race, lap 2, flat out on the coast bend.
  // (A full race is ~37 s of simulation, so 20 s lands mid-lap-2.)
  simulate(world, 20);
  return { screen: SCREEN_PLAY, best: 0, debug: debug() };
}
