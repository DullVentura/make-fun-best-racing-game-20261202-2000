// The screenshot scenes behind ?shot=start|race|battle|finish. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by the same AI that drives the rivals (with nitro on the straights),
// so every frame is what a real race looks like — and the same seed always
// gives the same frame.
import { STEP } from './config.js';
import { EVENT_FINISH, TRACK } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

/** The shot autopilot: the rival AI, but committed — nitro on every straight. */
function shotPilot(world, car) {
  const input = world.aiInput(car, STEP);
  const near = world.state.player === car ? null : null;
  void near;
  // Nitro when the road ahead is straight and the tank has something in it.
  input.nitro = car.nitro > 25 && car.speed > 300 && car.targetSpeed > 560;
  // A touch quicker than the pack, so the player is always in the fight.
  input.band = 1.05;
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
 * Set `world` to the named scene and return the screen to draw over it plus
 * debug numbers the screenshot driver logs.
 */
export function stageShot(name, world) {
  const debug = () => {
    const p = world.state.player;
    return {
      lap: p.lap, pos: p.position, speed: Math.round(p.speed * 0.32),
      raceTime: +world.state.raceTime.toFixed(1), phase: world.state.phase,
      s: Math.round(p.s),
    };
  };
  world.reset('pro');
  const player = world.state.player;
  player.aiPace = 1.04; // the shot player is quick, so the fight is on screen
  if (name === 'start') {
    simulate(world, 0.6); // lights still counting down, grid lined up
    return { screen: SCREEN_PLAY, best: 0, debug: debug() };
  }
  if (name === 'battle') {
    simulate(world, 30); // lap 3, duelling for the lead at the hairpin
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

export { TRACK };
