// SUNSET COAST GP — the rivals: their racecraft (the AI that steers, brakes
// for corners and overtakes) and their silhouettes. The eight cars are told
// apart by BODY SHAPE, not just paint: a hatchback, a coupe, an open-wheeler,
// a pickup, a sedan, a wagon, a roadster and a van — so the grid reads as
// eight different cars in a single screenshot.
import { CAR, DIFFICULTY } from './config.js';
import { nearestOn } from './tracks.js';

/** Body shape per driver, in grid order (index 0 is the player). */
export const BODY_BY_DRIVER = [
  'coupe', 'hatchback', 'formula', 'roadster',
  'pickup', 'sedan', 'wagon', 'van',
];

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Steer at a point ahead on the racing line; brake for the corner ahead. */
export function aiInput(state, car, dt) {
  const track = state.track;
  const diff = DIFFICULTY[state.difficulty];
  const near = nearestOn(track, car.x, car.y);
  const lookAhead = 90 + Math.max(0, car.speed) * 0.42;
  const targetIdx = (near.index + Math.round(lookAhead / (track.length / track.count))) % track.count;
  const tp = track.points[targetIdx];
  const wob = Math.sin(state.raceTime * 0.9 + car.aiWobble) * 8;
  const tx = tp[0] + -track.tangents[targetIdx][1] * (car.aiOffset + wob);
  const ty = tp[1] + track.tangents[targetIdx][0] * (car.aiOffset + wob);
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
  for (let k = 0; k < 26; k += 1) corner = Math.max(corner, track.curvature[(near.index + k) % track.count]);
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

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Paint one car's body in its silhouette. The canvas is already translated
 * to the car's centre and rotated to its heading; forward is +x. Every
 * shape fits the same ~48x26 footprint so collisions stay fair, but the
 * outline, cabin and wings are all different.
 */
export function paintCarBody(ctx, car) {
  const color = car.color;
  const body = BODY_BY_DRIVER[car.index] || 'sedan';
  const dark = '#101216';
  const glass = '#141a26';
  ctx.fillStyle = dark;
  if (body === 'formula') {
    // Open-wheeler: long needle nose, exposed wheels, big wings.
    ctx.fillStyle = color;
    ctx.fillRect(-26, -13, 6, 26); // rear wing
    ctx.fillRect(18, -12, 8, 24); // front wing
    roundRect(ctx, -20, -6, 40, 12, 5);
    ctx.fill();
    ctx.fillStyle = glass;
    roundRect(ctx, -6, -5, 12, 10, 3);
    ctx.fill();
    ctx.fillStyle = dark;
    for (const [wx, wy] of [[-16, -12], [-16, 12], [14, -12], [14, 12]]) {
      ctx.fillRect(wx - 4, wy - 3, 8, 6);
    }
  } else if (body === 'pickup') {
    // Pickup: cab up front, open bed at the back.
    ctx.fillStyle = color;
    roundRect(ctx, -22, -11, 44, 22, 6);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.fillRect(-22, -9, 16, 18); // bed
    ctx.fillStyle = glass;
    roundRect(ctx, 0, -8, 13, 16, 3); // cab
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(14, -11, 8, 22); // hood
  } else if (body === 'van') {
    // Van: tall box, flat nose, sliding-door stripe.
    ctx.fillStyle = color;
    roundRect(ctx, -24, -12, 48, 24, 4);
    ctx.fill();
    ctx.fillStyle = glass;
    ctx.fillRect(12, -9, 9, 18); // windscreen
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(-14, -12, 4, 24);
  } else if (body === 'hatchback') {
    // Hatchback: short tail, big cabin pushed back.
    ctx.fillStyle = color;
    roundRect(ctx, -20, -11, 40, 22, 9);
    ctx.fill();
    ctx.fillStyle = glass;
    roundRect(ctx, -14, -8, 18, 16, 5);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(6, -11, 14, 22); // short hood
  } else if (body === 'roadster') {
    // Roadster: long hood, tiny cockpit, no roof.
    ctx.fillStyle = color;
    roundRect(ctx, -22, -10, 44, 20, 9);
    ctx.fill();
    ctx.fillStyle = glass;
    roundRect(ctx, -12, -7, 10, 14, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-2, -2, 24, 4); // bonnet stripe
  } else if (body === 'wagon') {
    // Wagon: long roof all the way to the tail.
    ctx.fillStyle = color;
    roundRect(ctx, -24, -11, 48, 22, 6);
    ctx.fill();
    ctx.fillStyle = glass;
    roundRect(ctx, -16, -8, 28, 16, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-24, -2, 48, 4);
  } else if (body === 'coupe') {
    // Coupe: sloped fastback, cockpit in the middle (the player's car).
    ctx.fillStyle = color;
    roundRect(ctx, -22, -11, 44, 22, 10);
    ctx.fill();
    ctx.fillStyle = glass;
    roundRect(ctx, -6, -8, 15, 16, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-6, -3, 30, 6);
  } else {
    // Sedan: the default three-box shape.
    ctx.fillStyle = color;
    roundRect(ctx, -22, -11, 44, 22, 7);
    ctx.fill();
    ctx.fillStyle = glass;
    roundRect(ctx, -4, -8, 16, 16, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-6, -3, 30, 6);
  }
  // Rear wing for the closed-body cars (not the formula, which has its own).
  if (body !== 'formula' && body !== 'van') {
    ctx.fillStyle = color;
    ctx.fillRect(-24, -12, 5, 24);
  }
  // Number roundel.
  ctx.fillStyle = dark;
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), body === 'pickup' ? 8 : -14, 0.5);
  ctx.textBaseline = 'alphabetic';
}
