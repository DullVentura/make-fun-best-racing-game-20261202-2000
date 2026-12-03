// SUNSET COAST GP — the world: a closed-loop coastal circuit, eight cars,
// arcade physics, lap/position tracking, nitro, and a tiny particle system.
// Everything is seeded, so the same seed always gives the same race.
import {
  CAR, CAR_COUNT, COUNTDOWN, DIFFICULTY, DRIVERS, LAPS, ROAD_HALF, STEP, TRACK_POINTS,
} from './config.js';

export const EVENT_GO = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_FINAL_LAP = 8;

const TWO_PI = Math.PI * 2;

/** Catmull-Rom closed spline through the control points, resampled evenly. */
function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  const SEGMENTS = 24;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < SEGMENTS; j += 1) {
      const t = j / SEGMENTS;
      const t2 = t * t;
      const t3 = t2 * t;
      raw.push([
        0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  // Resample to even arc length so "distance along track" is honest.
  const cum = [0];
  for (let i = 1; i <= raw.length; i += 1) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[raw.length];
  const count = 720;
  const step = length / count;
  const points = [];
  let j = 0;
  for (let i = 0; i < count; i += 1) {
    const target = i * step;
    while (j < raw.length - 1 && cum[j + 1] < target) j += 1;
    const a = raw[j];
    const b = raw[(j + 1) % raw.length];
    const segLen = cum[j + 1] - cum[j] || 1;
    const f = (target - cum[j]) / segLen;
    points.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  const tangents = points.map((p, i) => {
    const q = points[(i + 1) % count];
    const r = points[(i - 1 + count) % count];
    const dx = q[0] - r[0];
    const dy = q[1] - r[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  });
  // Curvature per point (for kerbs, AI braking and corner names).
  const curvature = points.map((p, i) => {
    const a = Math.atan2(tangents[i][1], tangents[i][0]);
    const b = Math.atan2(tangents[(i + 1) % count][1], tangents[(i + 1) % count][0]);
    let d = b - a;
    while (d > Math.PI) d -= TWO_PI;
    while (d < -Math.PI) d += TWO_PI;
    return Math.abs(d) / step;
  });
  // Rotate the resampled loop so sample 0 is the start/finish line on the
  // bottom straight: lap 0, the grid and the checkered band all agree.
  let startIdx = 0;
  let startD = Infinity;
  for (let i = 0; i < count; i += 1) {
    const dx = points[i][0] - 1100;
    const dy = points[i][1] - 1275;
    const d = dx * dx + dy * dy;
    if (d < startD) { startD = d; startIdx = i; }
  }
  const rot = (arr) => arr.slice(startIdx).concat(arr.slice(0, startIdx));
  return { points: rot(points), tangents: rot(tangents), curvature: rot(curvature), length, count };
}

export const TRACK = buildTrack();

/** Nearest track sample to (x, y): index and distance. Coarse scan then refine. */
export function nearestTrack(x, y) {
  const { points, count } = TRACK;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < count; i += 16) {
    const dx = points[i][0] - x;
    const dy = points[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  for (let k = -16; k <= 16; k += 1) {
    const i = (best + k + count) % count;
    const dx = points[i][0] - x;
    const dy = points[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TWO_PI;
  while (d < -Math.PI) d += TWO_PI;
  return d;
}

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
    skidding: false,
    wrongWay: false,
    // AI personality.
    aiOffset: (random() - 0.5) * 56,
    aiWobble: random() * TWO_PI,
    aiPace: 0.94 + random() * 0.08,
    targetSpeed: 0,
  };
}

export function createWorld(random) {
  const state = {
    random,
    difficulty: 'pro',
    phase: 'countdown', // countdown | racing | finished
    countdown: COUNTDOWN,
    raceTime: 0,
    cars: [],
    player: null,
    positions: [],
    lapFlash: 0,
    finalLapFlash: 0,
    goFlash: 0,
    skids: [],
    particles: [],
    trees: [],
    message: '',
    messageTime: 0,
  };

  // Scatter trees and tyre stacks in the infield, clear of the road.
  for (let i = 0; i < 90; i += 1) {
    const x = 120 + random() * 2160;
    const y = 120 + random() * 1260;
    if (nearestTrack(x, y).dist < ROAD_HALF + 70) continue;
    state.trees.push({ x, y, r: 12 + random() * 16, kind: random() < 0.72 ? 'tree' : 'tyre' });
  }

  function placeOnGrid() {
    // Start line: the sample nearest the bottom straight, rotated to index 0.
    // The grid sits just behind it, two columns, player at the back for drama.
    const start = nearestTrack(1100, 1275).index;
    for (let i = 0; i < CAR_COUNT; i += 1) {
      const car = state.cars[i];
      const row = Math.floor(i / 2);
      const col = i % 2 === 0 ? -1 : 1;
      const idx = (start - 26 - row * 16 + TRACK.count) % TRACK.count;
      const p = TRACK.points[idx];
      const t = TRACK.tangents[idx];
      const nx = -t[1];
      const ny = t[0];
      car.x = p[0] + nx * col * 30;
      car.y = p[1] + ny * col * 30;
      car.angle = Math.atan2(t[1], t[0]);
      car.speed = 0;
      car.s = ((idx / TRACK.count) * TRACK.length) - TRACK.length; // behind the line
      car.lap = 1;
      car.lapStartTime = 0;
      car.lapTimes = [];
      car.finished = false;
      car.finishTime = 0;
      car.nitro = CAR.nitroMax;
      car.wrongWay = false;
    }
  }

  function reset(difficulty = 'pro') {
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
    state.message = '';
    state.messageTime = 0;
    state.cars = [];
    for (let i = 0; i < CAR_COUNT; i += 1) state.cars.push(makeCar(i, random));
    state.player = state.cars[0];
    placeOnGrid();
    updatePositions();
  }

  function updatePositions() {
    const order = [...state.cars].sort((a, b) => {
      const pa = (a.finished ? 1e9 - a.finishTime : 0) + a.s;
      const pb = (b.finished ? 1e9 - b.finishTime : 0) + b.s;
      return pb - pa;
    });
    order.forEach((car, i) => { car.position = i + 1; });
    state.positions = order.map((c) => c.index);
  }

  /** AI (and the shot autopilot): steer at a point ahead on the racing line. */
  function aiInput(car, dt) {
    const diff = DIFFICULTY[state.difficulty];
    const near = nearestTrack(car.x, car.y);
    const lookAhead = 90 + Math.max(0, car.speed) * 0.42;
    const targetIdx = (near.index + Math.round(lookAhead / (TRACK.length / TRACK.count))) % TRACK.count;
    const tp = TRACK.points[targetIdx];
    const wob = Math.sin(state.raceTime * 0.9 + car.aiWobble) * 8;
    const tx = tp[0] + -TRACK.tangents[targetIdx][1] * (car.aiOffset + wob);
    const ty = tp[1] + TRACK.tangents[targetIdx][0] * (car.aiOffset + wob);
    const wantAngle = Math.atan2(ty - car.y, tx - car.x);
    let steer = Math.max(-1, Math.min(1, angleDiff(wantAngle, car.angle) * 2.4));
    // Overtake: a rival right ahead gets steered around, not rammed.
    for (const other of state.cars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
      const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
      if (ahead > 0 && ahead < 110 && Math.abs(side) < 46) {
        steer = Math.max(-1, Math.min(1, steer + (car.index % 2 === 0 ? 0.55 : -0.55)));
        break;
      }
    }
    // Brake for the corner ahead: the tighter it is, the slower.
    let corner = 0;
    for (let k = 0; k < 26; k += 1) corner = Math.max(corner, TRACK.curvature[(near.index + k) % TRACK.count]);
    const cornerSpeed = Math.max(230, 640 - corner * 62000);
    const pace = CAR.topSpeed * diff.aiPace * car.aiPace * diff.aiSkill;
    const target = Math.min(pace, cornerSpeed);
    car.targetSpeed = target;
    const throttle = car.speed < target ? 1 : 0;
    const brake = car.speed > target + 60 ? 1 : 0;
    // Rubber-band: a little help when last, a little restraint when leading.
    const band = car.position >= 7 ? 1.04 : car.position <= 2 ? 0.985 : 1;
    return { steer, throttle, brake, nitro: false, band };
  }

  function stepCar(car, input, dt, isPlayer) {
    const wasOff = car.offTrack;
    const near = nearestTrack(car.x, car.y);
    car.offTrack = near.dist > ROAD_HALF;
    // Track progress: unwrap the nearest arc position around the previous
    // one, so crossing the start/finish line moves s smoothly past 0/length.
    const arc = (near.index / TRACK.count) * TRACK.length;
    let unwrapped = arc;
    while (unwrapped - car.s > TRACK.length / 2) unwrapped -= TRACK.length;
    while (unwrapped - car.s < -TRACK.length / 2) unwrapped += TRACK.length;
    car.s = unwrapped;
    car.lap = Math.max(1, Math.floor(car.s / TRACK.length) + 1);
    // Wrong way: moving against the track direction while on the road.
    const heading = [Math.cos(car.angle), Math.sin(car.angle)];
    const along = heading[0] * TRACK.tangents[near.index][0] + heading[1] * TRACK.tangents[near.index][1];
    car.wrongWay = !car.offTrack && car.speed > 60 && along < -0.25;

    const band = input.band ?? 1;
    const top = (car.offTrack ? CAR.offTrackTopSpeed : CAR.topSpeed) * band;
    const nitro = isPlayer && input.nitro && car.nitro > 1 && car.speed > 40;
    car.nitroOn = nitro;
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
    const slide = Math.abs(input.steer) > 0.85 && Math.abs(car.speed) > 420 ? 0.35 : 0;
    const vx = Math.cos(car.angle) * car.speed;
    const vy = Math.sin(car.angle) * car.speed;
    car.x += vx * dt * (1 - slide * 0.3);
    car.y += vy * dt * (1 - slide * 0.3);
    car.skidding = slide > 0 || (Math.abs(input.steer) > 0.7 && Math.abs(car.speed) > 500);

    // The wall: the road edge pushes the car back and scrubs speed — but the
    // penalty is rate-limited, so scraping along it does not stop the car dead.
    const after = nearestTrack(car.x, car.y);
    if (after.dist > ROAD_HALF + CAR.radius) {
      const p = TRACK.points[after.index];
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
      if (isPlayer && !wasOff) state.message = '';
    }
    if (car.skidding && Math.abs(car.speed) > 200) {
      state.skids.push({ x: car.x, y: car.y, angle: car.angle, life: 1 });
      if (state.skids.length > 220) state.skids.splice(0, state.skids.length - 220);
    }
    if (nitro) {
      const bx = car.x - Math.cos(car.angle) * 26;
      const by = car.y - Math.sin(car.angle) * 26;
      state.particles.push({ x: bx, y: by, vx: -Math.cos(car.angle) * 120, vy: -Math.sin(car.angle) * 120, life: 0.35, kind: 'flame' });
    } else if (car.offTrack && Math.abs(car.speed) > 120) {
      state.particles.push({ x: car.x, y: car.y, vx: (random() - 0.5) * 60, vy: (random() - 0.5) * 60, life: 0.5, kind: 'dust' });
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

  function lapCompleted(car) {
    const t = state.raceTime - car.lapStartTime;
    car.lapTimes.push(t);
    car.lapStartTime = state.raceTime;
    car.nitro = Math.min(CAR.nitroMax, car.nitro + CAR.nitroLapBonus);
    if (car === state.player) {
      if (car.lap - 1 >= LAPS) {
        car.finished = true;
        car.finishTime = state.raceTime;
        state.phase = 'finished';
        return EVENT_FINISH;
      }
      if (car.lap === LAPS) {
        state.finalLapFlash = 2.2;
        state.message = 'FINAL LAP!';
        state.messageTime = 2.2;
        return EVENT_LAP | EVENT_FINAL_LAP;
      }
      state.lapFlash = 1.6;
      state.message = `LAP ${car.lap} / ${LAPS}`;
      state.messageTime = 1.6;
      return EVENT_LAP;
    }
    if (car.lap - 1 >= LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = state.raceTime;
    }
    return 0;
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
    state.messageTime = Math.max(0, state.messageTime - dt);

    for (const car of state.cars) {
      const beforeLap = car.lap;
      if (car === state.player) {
        if (!car.finished) stepCar(car, playerInput, dt, true);
      } else if (!car.finished) {
        stepCar(car, aiInput(car, dt), dt, false);
      } else {
        // Finished rivals cruise on at parade pace.
        stepCar(car, { steer: 0, throttle: car.speed < 260 ? 1 : 0, brake: 0, nitro: false }, dt, false);
      }
      if (car.lap !== beforeLap && car.lap > beforeLap) events |= lapCompleted(car);
    }
    collideCars();
    updatePositions();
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
  return { state, reset, step, aiInput, TRACK };
}

export { STEP };
