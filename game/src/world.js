// SUNSET COAST GP — the world: a circuit (either of the two tracks), eight
// cars, arcade physics, nitro, and particles. Everything is seeded, so the
// same seed always gives the same race. Track definitions live in tracks.js,
// rival racecraft in opponents.js, drift effects in drift.js, lap and
// position bookkeeping in race.js — this file only steps the simulation.
import {
  CAR, CAR_COUNT, COUNTDOWN, DIFFICULTY, DRIVERS, ROAD_HALF, STEP,
} from './config.js';
import { buildTrack, nearestOn, trackDefById } from './tracks.js';
import { aiInput } from './opponents.js';
import { DRIFT_BOOST_MULT, updateDrift } from './drift.js';
import {
  EVENT_FINAL_LAP, EVENT_FINISH, EVENT_GO, EVENT_LAP,
  lapCompleted, updatePositions,
} from './race.js';

export { EVENT_GO, EVENT_LAP, EVENT_FINISH, EVENT_FINAL_LAP };
export { STEP };

const TWO_PI = Math.PI * 2;

/** One car on the grid. */
function makeCar(index, random) {
  const d = DRIVERS[index];
  return {
    index,
    name: d.name,
    short: d.short,
    color: d.color,
    number: d.number,
    x: 0, y: 0, angle: 0,
    speed: 0,
    // Progress: laps completed * length + arc position. The race sorts on this.
    s: 0,
    lap: 1,
    lapStartTime: 0,
    lapTimes: [],
    finished: false,
    finishTime: 0,
    position: index + 1,
    offTrack: false,
    nitro: CAR.nitroMax,
    nitroOn: false,
    braking: false,
    skidding: false,
    drifting: false,
    driftTime: 0,
    driftBoost: false,
    wrongWay: false,
    // AI personality.
    aiOffset: (random() - 0.5) * 56,
    aiWobble: random() * TWO_PI,
    aiPace: 0.94 + random() * 0.08,
    targetSpeed: 0,
  };
}

export function createWorld(random, trackId = 'sunset') {
  const state = {
    random,
    difficulty: 'pro',
    trackId,
    trackDef: trackDefById(trackId),
    track: null, // built by reset() below
    phase: 'countdown', // countdown | racing | finished
    countdown: COUNTDOWN,
    raceTime: 0,
    cars: [],
    player: null,
    positions: [],
    lapFlash: 0,
    finalLapFlash: 0,
    goFlash: 0,
    driftFlash: 0,
    skids: [],
    particles: [],
    trees: [],
    message: '',
    messageTime: 0,
  };

  function scatterTrees() {
    // Trees and tyre stacks in the infield, clear of the road.
    state.trees = [];
    for (let i = 0; i < 90; i += 1) {
      const x = 120 + random() * 2160;
      const y = 120 + random() * 1260;
      if (nearestOn(state.track, x, y).dist < ROAD_HALF + 70) continue;
      state.trees.push({ x, y, r: 12 + random() * 16, kind: random() < 0.72 ? 'tree' : 'tyre' });
    }
  }

  function placeOnGrid() {
    const track = state.track;
    // Start line: the sample nearest the bottom straight, rotated to index 0.
    // The grid sits just behind it, two columns, player at the back for drama.
    const start = nearestOn(track, state.trackDef.startRef[0], state.trackDef.startRef[1]).index;
    for (let i = 0; i < CAR_COUNT; i += 1) {
      const car = state.cars[i];
      const row = Math.floor(i / 2);
      const col = i % 2 === 0 ? -1 : 1;
      const idx = (start - 26 - row * 16 + track.count) % track.count;
      const p = track.points[idx];
      const t = track.tangents[idx];
      const nx = -t[1];
      const ny = t[0];
      car.x = p[0] + nx * col * 30;
      car.y = p[1] + ny * col * 30;
      car.angle = Math.atan2(t[1], t[0]);
      car.speed = 0;
      car.s = ((idx / track.count) * track.length) - track.length; // behind the line
      car.lap = 1;
      car.lapStartTime = 0;
      car.lapTimes = [];
      car.finished = false;
      car.finishTime = 0;
      car.nitro = CAR.nitroMax;
      car.wrongWay = false;
      car.drifting = false;
      car.driftTime = 0;
      car.driftBoost = false;
    }
  }

  function reset(difficulty = 'pro', nextTrackId) {
    if (nextTrackId && nextTrackId !== state.trackId) {
      state.trackId = nextTrackId;
      state.trackDef = trackDefById(nextTrackId);
      state.track = buildTrack(state.trackDef);
      scatterTrees();
    }
    if (!state.track) {
      state.track = buildTrack(state.trackDef);
      scatterTrees();
    }
    state.difficulty = difficulty in DIFFICULTY ? difficulty : 'pro';
    state.phase = 'countdown';
    state.countdown = COUNTDOWN;
    state.raceTime = 0;
    state.positions = [];
    state.skids = [];
    state.particles = [];
    state.lapFlash = 0;
    state.finalLapFlash = 0;
    state.goFlash = 0;
    state.driftFlash = 0;
    state.message = '';
    state.messageTime = 0;
    state.cars = [];
    for (let i = 0; i < CAR_COUNT; i += 1) state.cars.push(makeCar(i, random));
    state.player = state.cars[0];
    placeOnGrid();
    updatePositions(state);
  }

  function stepCar(car, input, dt, isPlayer) {
    const track = state.track;
    const wasOff = car.offTrack;
    const near = nearestOn(track, car.x, car.y);
    car.offTrack = near.dist > ROAD_HALF;
    // Track progress: unwrap the nearest arc position around the previous
    // one, so crossing the start/finish line moves s smoothly past 0/length.
    const arc = (near.index / track.count) * track.length;
    let unwrapped = arc;
    while (unwrapped - car.s > track.length / 2) unwrapped -= track.length;
    while (unwrapped - car.s < -track.length / 2) unwrapped += track.length;
    car.s = unwrapped;
    car.lap = Math.max(1, Math.floor(car.s / track.length) + 1);
    // Wrong way: moving against the track direction while on the road.
    const heading = [Math.cos(car.angle), Math.sin(car.angle)];
    const along = heading[0] * track.tangents[near.index][0] + heading[1] * track.tangents[near.index][1];
    car.wrongWay = !car.offTrack && car.speed > 60 && along < -0.25;

    const band = input.band ?? 1;
    // A drift held through a corner pays a small speed bonus (see drift.js).
    const boost = car.driftBoost ? DRIFT_BOOST_MULT : 1;
    const top = (car.offTrack ? CAR.offTrackTopSpeed : CAR.topSpeed) * band * boost;
    const nitro = isPlayer && input.nitro && car.nitro > 1 && car.speed > 40;
    car.nitroOn = nitro;
    car.braking = !!input.brake;
    if (nitro) {
      car.nitro = Math.max(0, car.nitro - CAR.nitroDrain * dt);
    } else {
      car.nitro = Math.min(CAR.nitroMax, car.nitro + CAR.nitroRefill * dt);
    }
    const maxSpeed = nitro ? CAR.nitroTopSpeed : top;
    if (input.throttle) car.speed += (nitro ? CAR.nitroAccel : CAR.accel) * dt;
    if (input.brake) car.speed -= CAR.brake * dt;
    if (!input.throttle && !input.brake) car.speed -= CAR.drag * 60 * dt * 0.9;
    car.speed -= car.speed * (car.offTrack ? CAR.offTrackDrag : CAR.drag) * dt;
    if (car.speed > maxSpeed) car.speed = Math.max(maxSpeed, car.speed - 500 * dt);
    if (car.speed < -CAR.reverseMax) car.speed = -CAR.reverseMax;
    if (Math.abs(car.speed) < 4 && !input.throttle) car.speed = 0;

    // Steering: sharper when slow, calmer flat-out; no steering while standing still.
    const steerAuthority = Math.min(1, Math.abs(car.speed) / 200) * (1 - Math.min(0.45, Math.abs(car.speed) / 2200));
    car.angle += input.steer * CAR.steerRate * steerAuthority * dt * Math.sign(car.speed || 1);
    // Grip: velocity follows the heading, with a little slide at the limit.
    const slide = Math.abs(input.steer) > 0.85 && Math.abs(car.speed) > 320 ? 0.35 : 0;
    const vx = Math.cos(car.angle) * car.speed;
    const vy = Math.sin(car.angle) * car.speed;
    car.x += vx * dt * (1 - slide * 0.3);
    car.y += vy * dt * (1 - slide * 0.3);
    car.skidding = slide > 0 || (Math.abs(input.steer) > 0.7 && Math.abs(car.speed) > 400);

    // The wall: the road edge pushes the car back and scrubs speed — but the
    // penalty is rate-limited, so scraping along it does not stop the car dead.
    const after = nearestOn(track, car.x, car.y);
    if (after.dist > ROAD_HALF + CAR.radius) {
      const p = track.points[after.index];
      const dx = car.x - p[0];
      const dy = car.y - p[1];
      const d = Math.hypot(dx, dy) || 1;
      const push = (ROAD_HALF + CAR.radius - d);
      car.x += (dx / d) * push;
      car.y += (dy / d) * push;
      if (state.raceTime - (car.wallTime || -9) > 0.3) {
        car.wallTime = state.raceTime;
        car.speed *= 0.88;
      }
      // Wall scrape: orange sparks fly off the wall, so the scrape reads
      // without sound (and the player knows exactly when they touched it).
      if (Math.abs(car.speed) > 300 && state.particles.length < 240) {
        for (let k = 0; k < 3; k += 1) {
          state.particles.push({
            x: car.x + (dx / d) * 22 + (state.random() - 0.5) * 14,
            y: car.y + (dy / d) * 22 + (state.random() - 0.5) * 14,
            vx: (dx / d) * 160 + (state.random() - 0.5) * 120,
            vy: (dy / d) * 160 + (state.random() - 0.5) * 120,
            life: 0.3, maxLife: 0.3, kind: 'spark',
          });
        }
      }
      if (isPlayer && !wasOff) state.message = '';
    }
    // Drift: smoke, skid marks and the boost (drift.js owns the effects).
    updateDrift(state, car, dt, input);
    if (nitro) {
      const bx = car.x - Math.cos(car.angle) * 26;
      const by = car.y - Math.sin(car.angle) * 26;
      state.particles.push({ x: bx, y: by, vx: -Math.cos(car.angle) * 120, vy: -Math.sin(car.angle) * 120, life: 0.35, maxLife: 0.35, kind: 'flame' });
    } else if (car.offTrack && Math.abs(car.speed) > 120) {
      state.particles.push({ x: car.x, y: car.y, vx: (random() - 0.5) * 60, vy: (random() - 0.5) * 60, life: 0.5, maxLife: 0.5, kind: 'dust' });
    }
  }

  function collideCars() {
    // Positional separation only, plus a small penalty for the car behind:
    // averaging speeds (the old rule) ground the whole pack to a crawl.
    for (let i = 0; i < CAR_COUNT; i += 1) {
      for (let j = i + 1; j < CAR_COUNT; j += 1) {
        const a = state.cars[i];
        const b = state.cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = CAR.radius * 2 - 4;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const rear = a.s < b.s ? a : b;
          rear.speed *= 0.985;
        }
      }
    }
  }

  function step(dt, playerInput) {
    let events = 0;
    if (state.phase === 'countdown') {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.phase = 'racing';
        state.goFlash = 1.2;
        state.message = 'GO!';
        state.messageTime = 1.0;
        for (const car of state.cars) car.lapStartTime = 0;
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.phase !== 'racing') return events;
    state.raceTime += dt;
    state.lapFlash = Math.max(0, state.lapFlash - dt);
    state.finalLapFlash = Math.max(0, state.finalLapFlash - dt);
    state.goFlash = Math.max(0, state.goFlash - dt);
    state.driftFlash = Math.max(0, state.driftFlash - dt);
    state.messageTime = Math.max(0, state.messageTime - dt);

    for (const car of state.cars) {
      const beforeLap = car.lap;
      if (car === state.player) {
        if (!car.finished) stepCar(car, playerInput, dt, true);
      } else if (!car.finished) {
        stepCar(car, aiInput(state, car, dt), dt, false);
      } else {
        // Finished rivals cruise on at parade pace.
        stepCar(car, { steer: 0, throttle: car.speed < 260 ? 1 : 0, brake: 0, nitro: false }, dt, false);
      }
      if (car.lap !== beforeLap && car.lap > beforeLap) events |= lapCompleted(state, car);
    }
    collideCars();
    updatePositions(state);
    for (const s of state.skids) s.life -= dt * 0.25;
    state.skids = state.skids.filter((s) => s.life > 0);
    for (const p of state.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    return events;
  }

  reset('pro');
  return { state, reset, step, aiInput: (car, dt) => aiInput(state, car, dt) };
}
