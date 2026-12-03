// SUNSET COAST GP — the circuits: two closed loops with very different
// personalities, built the same way (Catmull-Rom spline, resampled to even
// arc length) so the physics, the AI and the renderer work on either one.
//
// SUNSET COAST — the flowing original: a coastal loop with a hairpin, S-curves
// and a long sweeping bend.
// HARBOUR HAIRPINS — the memorable one: an S-curve that feeds a sharp 180°
// harbour hairpin, then a second tight left-hander on the way home.
// CLIFFSIDE LOOP — the technical one: a top-right cliff hairpin, a fast
// kink, then the CORKSCREW — two lefts folding back on themselves — and a
// long downhill run home. Same spline, very different braking points.
import { ROAD_HALF } from './config.js';

const TWO_PI = Math.PI * 2;

export const TRACK_DEFS = [
  {
    id: 'sunset',
    name: 'SUNSET COAST',
    tagline: '5.1 KM · flowing coastal loop',
    points: [
      [300, 1150], [800, 1260], [1400, 1280], [1900, 1200],
      [2150, 950], [2100, 620], [1850, 420], [1500, 330],
      [1150, 380], [850, 520], [700, 750], [850, 1000],
      [600, 1080], [350, 950],
    ],
    startRef: [1100, 1275],
    labels: [
      { x: 1900, y: 700, text: 'COASTAL BEND', size: 26 },
      { x: 700, y: 880, text: 'HAIRPIN', size: 26 },
      { x: 1100, y: 1180, text: 'SUNSET STRAIGHT', size: 26 },
      { x: 980, y: 640, text: 'S-CURVES', size: 20 },
    ],
    lake: [1180, 620, 150, 80],
    docks: null,
    rocks: null,
    sea: '#1b6f7a',
    grass: '#274d33',
  },
  {
    id: 'harbour',
    name: 'HARBOUR HAIRPINS',
    tagline: '4.9 KM · S-curve + 180° hairpin',
    points: [
      [950, 1300], [1500, 1280], [1950, 1150],
      [2140, 900], [2100, 620], [1900, 430], [1650, 400],
      [1480, 520], [1450, 720], [1250, 800], [1050, 640],
      [850, 560], [680, 700], [720, 950], [600, 1040],
      [480, 1095], [386, 1126], [360, 1190], [386, 1254],
      [480, 1280],
    ],
    startRef: [1100, 1290],
    labels: [
      { x: 1850, y: 560, text: 'HARBOUR HAIRPIN', size: 26 },
      { x: 1080, y: 760, text: 'S-CURVES', size: 22 },
      { x: 500, y: 1180, text: 'DOCK BEND', size: 22 },
      { x: 1100, y: 1180, text: 'QUAYSIDE STRAIGHT', size: 22 },
    ],
    lake: null,
    // Container yard painted on the grass by the harbour (world units).
    docks: [
      { x: 300, y: 240, w: 420, h: 90, color: '#c25e3a' },
      { x: 300, y: 350, w: 300, h: 90, color: '#3a7ac2' },
      { x: 760, y: 240, w: 360, h: 90, color: '#c2a13a' },
      { x: 1900, y: 240, w: 300, h: 90, color: '#4a9a5e' },
    ],
    rocks: null,
    sea: '#16324a',
    grass: '#223d2b',
  },
  {
    id: 'cliffside',
    name: 'CLIFFSIDE LOOP',
    tagline: '4.8 KM · hairpin + corkscrew',
    points: [
      [300, 1150], [800, 1270], [1400, 1290], [1900, 1210],
      [2150, 980], [2120, 680], [1900, 450], [1600, 360],
      [1300, 330], [1080, 430], [1150, 620], [980, 760],
      [760, 700], [560, 820], [420, 980],
    ],
    startRef: [1100, 1285],
    labels: [
      { x: 1980, y: 640, text: 'CLIFF HAIRPIN', size: 26 },
      { x: 1080, y: 520, text: 'CORKSCREW', size: 26 },
      { x: 620, y: 880, text: 'DOUBLE APEX', size: 22 },
      { x: 1150, y: 1190, text: 'RIDGE STRAIGHT', size: 22 },
    ],
    lake: null,
    docks: null,
    // Grey rock slabs on the cliffs above the corkscrew (world units).
    rocks: [
      { x: 850, y: 180, w: 380, h: 80, color: '#5a5f6b' },
      { x: 1300, y: 160, w: 300, h: 80, color: '#4a4f5b' },
      { x: 1650, y: 220, w: 260, h: 70, color: '#646a76' },
      { x: 250, y: 420, w: 220, h: 70, color: '#545964' },
    ],
    sea: '#241a4e',
    grass: '#1e3a2c',
  },
];

export function trackDefById(id) {
  return TRACK_DEFS.find((d) => d.id === id) || TRACK_DEFS[0];
}

/** Catmull-Rom closed spline through the control points, resampled evenly. */
export function buildTrack(def) {
  const pts = def.points;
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
    const dx = points[i][0] - def.startRef[0];
    const dy = points[i][1] - def.startRef[1];
    const d = dx * dx + dy * dy;
    if (d < startD) { startD = d; startIdx = i; }
  }
  const rot = (arr) => arr.slice(startIdx).concat(arr.slice(0, startIdx));
  return {
    def,
    points: rot(points),
    tangents: rot(tangents),
    curvature: rot(curvature),
    length,
    count,
    km: length / 1000,
  };
}

/** Nearest track sample to (x, y): index and distance. Coarse scan then refine. */
export function nearestOn(track, x, y) {
  const { points, count } = track;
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

export { ROAD_HALF };
