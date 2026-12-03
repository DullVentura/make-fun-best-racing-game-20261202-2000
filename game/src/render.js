// SUNSET COAST GP — the renderer: a sunset coastal circuit seen from above,
// a camera that follows the player, a HUD that always shows lap, position,
// time, best lap and speed, and title / paused / results screens.
import {
  CAMERA_VIEW_WIDTH, CAR, COUNTDOWN, DIFFICULTY, LAPS, PALETTE, ROAD_HALF, VIEW, WORLD,
} from './config.js';
import { nearestOn, TRACK_DEFS } from './tracks.js';
import { paintCarBody } from './opponents.js';
import { resultGap } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

export const TITLE_UI = {
  startBtn: { x: 90, y: 560, w: 420, h: 64 },
  diffBtns: [
    { key: 'rookie', x: 90, y: 462, w: 128, h: 52 },
    { key: 'pro', x: 230, y: 462, w: 128, h: 52 },
    { key: 'ace', x: 370, y: 462, w: 128, h: 52 },
  ],
  trackBtns: [
    { id: 'sunset', x: 90, y: 366, w: 128, h: 48 },
    { id: 'harbour', x: 226, y: 366, w: 128, h: 48 },
    { id: 'cliffside', x: 362, y: 366, w: 128, h: 48 },
  ],
};

export function formatTime(ms) {
  if (!Number.isFinite(ms)) return '--:--.--';
  const total = Math.max(0, ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const c = Math.floor((total % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

export function kmh(speed) {
  return Math.round(Math.max(0, speed) * 0.32);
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

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;

  // Per-track geometry, rebuilt when the selected circuit changes: the
  // circuit path, the red/white kerbs on the corners, the racing line
  // through the sharp corners, and the grandstand by the start straight.
  let builtFor = null;
  let trackPath = null;
  let kerbPath = null;
  let raceLinePath = null;
  let brakePath = null;
  let standBase = null;
  let standTan = null;
  let standN = null;

  function rebuildTrackGeometry(track, def) {
    builtFor = track;
    trackPath = new Path2D();
    track.points.forEach((p, i) => {
      if (i === 0) trackPath.moveTo(p[0], p[1]);
      else trackPath.lineTo(p[0], p[1]);
    });
    trackPath.closePath();

    kerbPath = { red: new Path2D(), white: new Path2D() };
    raceLinePath = new Path2D();
    const N = track.count;
    // Brake-zone chevrons: red V marks on the road before each sharp
    // corner, so the braking point reads before the kerbs do — corners
    // reward braking early, and the marks show where "early" is.
    brakePath = new Path2D();
    for (let i = 0; i < N; i += 1) {
      if (track.curvature[i] < 0.0022) continue;
      for (const back of [3, 6, 9]) {
        const j = (i - back + N) % N;
        const p = track.points[j];
        const t = track.tangents[j];
        const nx = -t[1];
        const ny = t[0];
        const spread = 26;
        brakePath.moveTo(p[0] - t[0] * 14 + nx * spread, p[1] - t[1] * 14 + ny * spread);
        brakePath.lineTo(p[0] + t[0] * 10, p[1] + t[1] * 10);
        brakePath.lineTo(p[0] - t[0] * 14 - nx * spread, p[1] - t[1] * 14 - ny * spread);
      }
      // One chevron set per corner, not one per sample of it.
      i += 12;
    }
    for (let i = 0; i < N; i += 1) {
      const t = track.tangents[i];
      const nx = -t[1];
      const ny = t[0];
      if (track.curvature[i] >= 0.0011) {
        for (const side of [-1, 1]) {
          const ox = nx * side * (ROAD_HALF + 5);
          const oy = ny * side * (ROAD_HALF + 5);
          const p = track.points[i];
          const q = track.points[(i + 1) % N];
          const path = (Math.floor(i / 7) % 2 === 0) ? kerbPath.red : kerbPath.white;
          path.moveTo(p[0] + ox, p[1] + oy);
          path.lineTo(q[0] + ox, q[1] + oy);
        }
      }
      // Racing line: a dashed thread down the middle of the sharp corners,
      // so the braking zone reads even before the kerbs do.
      if (track.curvature[i] >= 0.0022) {
        const p = track.points[i];
        const q = track.points[(i + 1) % N];
        raceLinePath.moveTo(p[0], p[1]);
        raceLinePath.lineTo(q[0], q[1]);
      }
    }

    // Grandstand position: outside the start straight.
    const startIdx = nearestOn(track, def.startRef[0], def.startRef[1]).index;
    standBase = track.points[startIdx];
    standTan = track.tangents[startIdx];
    standN = [-standTan[1], standTan[0]];
  }

  function drawWorld(state) {
    const player = state.player;
    const track = state.track;
    const def = state.trackDef;
    if (builtFor !== track) rebuildTrackGeometry(track, def);
    const scale = VIEW.width / CAMERA_VIEW_WIDTH;
    const viewW = VIEW.width / scale;
    const viewH = VIEW.height / scale;
    let cx = player.x;
    let cy = player.y;
    cx = Math.max(viewW / 2 - 120, Math.min(WORLD.width - viewW / 2 + 120, cx));
    cy = Math.max(viewH / 2 - 120, Math.min(WORLD.height - viewH / 2 + 120, cy));
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(VIEW.width / scale / 2 - cx, VIEW.height / scale / 2 - cy);

    // Sea around the island, sand rim, grass.
    ctx.fillStyle = def.sea;
    ctx.fillRect(cx - viewW / 2 - 40, cy - viewH / 2 - 40, viewW + 80, viewH + 80);
    ctx.fillStyle = PALETTE.sand;
    ctx.fillRect(-40, -40, WORLD.width + 80, WORLD.height + 80);
    ctx.fillStyle = def.grass;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    // Mown stripes on the infield.
    ctx.fillStyle = PALETTE.grassDark;
    for (let i = 0; i < 8; i += 1) {
      ctx.fillRect(0, 90 + i * 180, WORLD.width, 70);
    }
    // A lake in the infield (Sunset Coast) or a container yard (Harbour).
    if (def.lake) {
      ctx.fillStyle = '#2a7f8f';
      ctx.beginPath();
      ctx.ellipse(def.lake[0], def.lake[1], def.lake[2], def.lake[3], -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.ellipse(def.lake[0] - 40, def.lake[1] - 20, def.lake[2] * 0.6, def.lake[3] * 0.42, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (def.docks) {
      for (const d of def.docks) {
        ctx.fillStyle = d.color;
        ctx.fillRect(d.x, d.y, d.w, d.h);
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        for (let k = 1; k < 5; k += 1) ctx.fillRect(d.x + (d.w / 5) * k - 2, d.y, 4, d.h);
      }
    }
    // Rock slabs on the cliffs (Cliffside Loop).
    if (def.rocks) {
      for (const r of def.rocks) {
        ctx.fillStyle = r.color;
        roundRect(ctx, r.x, r.y, r.w, r.h, 18);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        roundRect(ctx, r.x + 8, r.y + 8, r.w - 16, 14, 7);
        ctx.fill();
      }
    }

    // Corner names painted on the grass.
    ctx.fillStyle = 'rgba(255,246,232,0.5)';
    ctx.textAlign = 'center';
    for (const label of def.labels) {
      ctx.font = `700 ${label.size}px system-ui, sans-serif`;
      ctx.fillText(label.text, label.x, label.y);
    }

    // Trees and tyre stacks.
    for (const t of state.trees) {
      if (t.kind === 'tree') {
        ctx.fillStyle = '#173a24';
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2c6b3f';
        ctx.beginPath();
        ctx.arc(t.x - 3, t.y - 4, t.r * 0.62, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#22242a';
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r * 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e8e4da';
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Grandstands above the start straight, with a crowd.
    for (let g = 0; g < 3; g += 1) {
      const bx = standBase[0] + standN[0] * (150 + g * 0) - standTan[0] * (g - 1) * 150;
      const by = standBase[1] + standN[1] * (150 + g * 0) - standTan[1] * (g - 1) * 150;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.atan2(standTan[1], standTan[0]));
      ctx.fillStyle = '#241a3d';
      roundRect(ctx, -70, -26, 140, 52, 8);
      ctx.fill();
      const crowd = ['#ff5e78', '#ffc93c', '#4fc3f7', '#69f0ae', '#f4f6f8'];
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          ctx.fillStyle = crowd[(r * 9 + c + g) % crowd.length];
          ctx.beginPath();
          ctx.arc(-56 + c * 14, -14 + r * 14, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // The track: kerbs, asphalt, edges, centre dashes.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.kerbRed;
    ctx.lineWidth = 11;
    ctx.stroke(kerbPath.red);
    ctx.strokeStyle = PALETTE.kerbWhite;
    ctx.stroke(kerbPath.white);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = ROAD_HALF * 2;
    ctx.stroke(trackPath);
    ctx.strokeStyle = PALETTE.asphaltLight;
    ctx.lineWidth = ROAD_HALF * 2 - 14;
    ctx.stroke(trackPath);
    // Edge lines: two thin strokes along the road edges (not the centreline).
    for (const side of [-1, 1]) {
      const edge = new Path2D();
      track.points.forEach((p, i) => {
        const t = track.tangents[i];
        const x = p[0] + -t[1] * side * (ROAD_HALF - 4);
        const y = p[1] + t[0] * side * (ROAD_HALF - 4);
        if (i === 0) edge.moveTo(x, y);
        else edge.lineTo(x, y);
      });
      edge.closePath();
      ctx.strokeStyle = PALETTE.edgeLine;
      ctx.lineWidth = 3;
      ctx.stroke(edge);
    }
    // Dashed centre line, thin — the wide yellow band used to drown the road.
    ctx.save();
    ctx.strokeStyle = PALETTE.centreLine;
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.globalAlpha = 0.85;
    ctx.stroke(trackPath);
    ctx.restore();
    // Racing line through the sharp corners: brake early, turn in late.
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 246, 255, 0.65)';
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 18]);
    ctx.stroke(raceLinePath);
    ctx.restore();
    // Brake-zone chevrons before the sharp corners.
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 70, 60, 0.8)';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'miter';
    ctx.stroke(brakePath);
    ctx.restore();

    // Start/finish: a checkered band across the road at sample 0.
    {
      const p = track.points[0];
      const t = track.tangents[0];
      const nx = -t[1];
      const ny = t[0];
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(Math.atan2(t[1], t[0]));
      const cell = 13;
      for (let r = 0; r < 2; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f1e6';
          ctx.fillRect(-cell * 4.5 + c * cell, -ROAD_HALF + 4 + r * cell, cell, cell);
        }
      }
      ctx.restore();
    }

    // Start lights gantry over the line: five red lights, one more each
    // beat of the countdown, all green when the lights go out — a start
    // that feels like a start, even with the sound off.
    {
      const p = track.points[0];
      const t = track.tangents[0];
      const lit = state.phase === 'countdown'
        ? Math.min(5, Math.ceil((COUNTDOWN - state.countdown) / (COUNTDOWN / 5)))
        : (state.phase === 'racing' && state.goFlash > 0 ? 5 : 0);
      const green = state.phase === 'racing' && state.goFlash > 0;
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(Math.atan2(t[1], t[0]));
      ctx.fillStyle = '#1c1426';
      ctx.fillRect(-34, -ROAD_HALF - 10, 20, (ROAD_HALF + 10) * 2);
      for (let i = 0; i < 5; i += 1) {
        const ly = -44 + i * 22;
        ctx.beginPath();
        ctx.arc(-24, ly, 7, 0, Math.PI * 2);
        ctx.fillStyle = i < lit ? (green ? '#39d353' : '#ff2d2d') : '#3a2028';
        ctx.fill();
        if (i < lit) {
          ctx.fillStyle = green ? 'rgba(57, 211, 83, 0.35)' : 'rgba(255, 45, 45, 0.35)';
          ctx.beginPath();
          ctx.arc(-24, ly, 12, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Skid marks.
    for (const s of state.skids) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = s.life * 0.5;
      ctx.fillStyle = '#14161c';
      ctx.fillRect(-16, -9, 32, 4);
      ctx.fillRect(-16, 5, 32, 4);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Particles: nitro flames, off-track dust, and drift smoke — the smoke
    // grows as it fades, so a long slide leaves a visible cloud behind.
    for (const pt of state.particles) {
      if (pt.kind === 'spark') {
        // Wall-scrape sparks: bright, short-lived, straight off the wall.
        ctx.globalAlpha = Math.max(0, pt.life * 3);
        ctx.fillStyle = '#ffd23c';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (pt.kind === 'smoke') {
        const frac = Math.max(0, pt.life / (pt.maxLife || 0.9));
        ctx.globalAlpha = frac * 0.55;
        ctx.fillStyle = '#e8e4da';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, (pt.size || 10) * (1.6 - frac * 0.6), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.globalAlpha = Math.max(0, pt.life * 2.2);
      ctx.fillStyle = pt.kind === 'flame' ? '#ffb13c' : '#cbb98f';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.kind === 'flame' ? 7 : 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Cars, backmarkers first so the player draws on top.
    const order = [...state.cars].sort((a, b) => a.position - b.position);
    for (const car of order) drawCar(car, car === player);
    ctx.restore();
  }

  function drawCar(car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    if (isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.stroke();
      // "YOU" arrow above the car.
      ctx.fillStyle = '#ffc93c';
      ctx.beginPath();
      ctx.moveTo(0, -44);
      ctx.lineTo(-9, -58);
      ctx.lineTo(9, -58);
      ctx.closePath();
      ctx.fill();
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', 0, -62);
    }
    ctx.rotate(car.angle);
    // Headlight beams (sunset race, lights on).
    ctx.fillStyle = 'rgba(255, 240, 180, 0.20)';
    ctx.beginPath();
    ctx.moveTo(20, -8);
    ctx.lineTo(78, -26);
    ctx.lineTo(78, 26);
    ctx.lineTo(20, 8);
    ctx.closePath();
    ctx.fill();
    // Body: each car has its own silhouette (see opponents.js).
    paintCarBody(ctx, car);
    // Brake lights: two red bars at the rear, glowing while braking —
    // the car ahead of you tells you when it is slowing for a corner.
    ctx.fillStyle = car.braking ? '#ff2d2d' : '#7a1f1f';
    ctx.fillRect(-25, -11, 4, 7);
    ctx.fillRect(-25, 4, 4, 7);
    if (car.braking) {
      ctx.fillStyle = 'rgba(255, 45, 45, 0.35)';
      ctx.beginPath();
      ctx.arc(-27, 0, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    // Nitro flame.
    if (car.nitroOn) {
      ctx.fillStyle = '#ff7a1a';
      ctx.beginPath();
      ctx.moveTo(-24, -7);
      ctx.lineTo(-40 - Math.random() * 10, 0);
      ctx.lineTo(-24, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath();
      ctx.moveTo(-24, -4);
      ctx.lineTo(-34, 0);
      ctx.lineTo(-24, 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHud(state, screen, ui) {
    const player = state.player;
    // Top bar.
    ctx.fillStyle = PALETTE.hudBg;
    ctx.fillRect(0, 0, VIEW.width, 66);
    ctx.fillStyle = PALETTE.accent;
    ctx.fillRect(0, 66, VIEW.width, 3);
    ctx.textBaseline = 'alphabetic';

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('LAP', 20, 24);
    ctx.fillText('POS', 130, 24);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 30px system-ui, sans-serif';
    const lapShow = Math.min(player.lap, LAPS);
    ctx.fillStyle = player.lap === LAPS ? PALETTE.gold : PALETTE.text;
    ctx.fillText(`${lapShow}/${LAPS}`, 20, 56);
    ctx.fillStyle = player.position === 1 ? PALETTE.gold : PALETTE.text;
    ctx.fillText(`${player.position}/8`, 130, 56);

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('TIME', 640, 24);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillText(formatTime(state.raceTime * 1000), 640, 54);
    const bestLap = player.lapTimes.length ? Math.min(...player.lapTimes) * 1000 : ui.best;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(`BEST LAP ${formatTime(bestLap)}`, 855, 42);

    // Right cluster: nitro bar left, speed digits right — no overlap.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText('NITRO', 1000, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, 1000, 32, 120, 12, 6);
    ctx.fill();
    ctx.fillStyle = player.nitro > 25 ? '#ff9a3c' : '#ff5e78';
    if (player.nitro > 0.5) {
      roundRect(ctx, 1000, 32, 120 * (player.nitro / 100), 12, 6);
      ctx.fill();
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('SPEED', 1264, 24);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(`${kmh(player.speed)}`, 1232, 56);
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('km/h', 1264, 54);

    // Minimap, bottom right.
    drawMinimap(state);

    // Live standings tower, top right: the whole field with its gap to
    // you, so a screenshot shows the race is close, not a time trial.
    drawStandings(state);

    // Speed lines: white streaks rushing in from the frame edges at speed —
    // speed you can see, even in a still screenshot.
    if (state.phase === 'racing' && player.speed > 480) {
      const f = Math.min(1, (player.speed - 480) / 350);
      ctx.save();
      ctx.globalAlpha = f * 0.4;
      ctx.strokeStyle = '#fff6e8';
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i += 1) {
        const a = (i / 14) * Math.PI * 2 + state.raceTime * 0.7;
        const r0 = 430 + ((i * 53) % 120);
        const r1 = r0 + 60 + f * 90;
        ctx.beginPath();
        ctx.moveTo(640 + Math.cos(a) * r0, 360 + Math.sin(a) * r0 * 0.62);
        ctx.lineTo(640 + Math.cos(a) * r1, 360 + Math.sin(a) * r1 * 0.62);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Controls hint, bottom left.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,246,232,0.75)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('↑ gas   ↓ brake   ← → steer   SPACE nitro   P pause   M mute', 16, VIEW.height - 14);

    // Drift boost: a gold pill, bottom centre, while the slide pays off.
    if (state.phase === 'racing' && (player.driftBoost || state.driftFlash > 0)) {
      ctx.save();
      ctx.globalAlpha = player.driftBoost ? 1 : Math.min(1, state.driftFlash);
      ctx.fillStyle = PALETTE.gold;
      roundRect(ctx, 565, VIEW.height - 44, 150, 30, 15);
      ctx.fill();
      ctx.fillStyle = '#1a1033';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DRIFT BOOST!', 640, VIEW.height - 23);
      ctx.restore();
    }

    // Warnings and flashes.
    if (state.phase === 'racing' && player.wrongWay) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff4757';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.fillText('⚠ WRONG WAY — TURN AROUND', 640, 130);
    }
    if (state.phase === 'racing' && player.offTrack && Math.abs(player.speed) > 60) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffb13c';
      ctx.font = '800 20px system-ui, sans-serif';
      ctx.fillText('OFF TRACK — SLOW!', 640, 108);
    }
    if (state.goFlash > 0 && state.phase === 'racing') {
      ctx.textAlign = 'center';
      ctx.globalAlpha = Math.min(1, state.goFlash);
      ctx.fillStyle = '#69f0ae';
      ctx.font = '800 84px system-ui, sans-serif';
      ctx.fillText('GO!', 640, 330);
      ctx.globalAlpha = 1;
    }
    if (state.phase === 'countdown') {
      const n = Math.ceil(state.countdown);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffc93c';
      ctx.font = '800 110px system-ui, sans-serif';
      ctx.fillText(n > 0 ? String(n) : 'GO!', 640, 350);
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.text;
      ctx.fillText('LIGHTS OUT IN…', 640, 250);
      // Start lights under the number: five dots, one more each beat.
      const lit = Math.min(5, Math.ceil((COUNTDOWN - state.countdown) / (COUNTDOWN / 5)));
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        ctx.arc(640 + (i - 2) * 34, 400, 11, 0, Math.PI * 2);
        ctx.fillStyle = i < lit ? '#ff2d2d' : 'rgba(255,255,255,0.18)';
        ctx.fill();
      }
    }
    if (state.messageTime > 0 && state.phase === 'racing') {
      ctx.textAlign = 'center';
      ctx.globalAlpha = Math.min(1, state.messageTime);
      ctx.fillStyle = PALETTE.gold;
      ctx.font = '800 40px system-ui, sans-serif';
      ctx.fillText(state.message, 640, 200);
      ctx.globalAlpha = 1;
    }
    if (screen === SCREEN_PLAY && state.phase === 'racing' && ui.muted) {
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText('MUTED (M)', 640, VIEW.height - 14);
    }
  }

  /** One car's gap to you, in seconds (negative when it is ahead). */
  function standingsGap(state, car) {
    const player = state.player;
    if (car === player) return '—';
    const dist = player.s - car.s;
    const pace = Math.max(120, Math.abs(player.speed) || 300);
    const gap = dist / pace;
    return gap > 0 ? `+${gap.toFixed(1)}s` : `${gap.toFixed(1)}s`;
  }

  function drawStandings(state) {
    const player = state.player;
    const x0 = VIEW.width - 16 - 176;
    const y0 = 78;
    const rowH = 26;
    const h = 24 + 8 * rowH + 8;
    ctx.fillStyle = 'rgba(16, 10, 38, 0.72)';
    roundRect(ctx, x0, y0, 176, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    roundRect(ctx, x0, y0, 176, h, 10);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText('STANDINGS', x0 + 10, y0 + 17);
    const order = [...state.cars].sort((a, b) => a.position - b.position);
    order.forEach((car, i) => {
      const y = y0 + 24 + i * rowH + 17;
      const isPlayer = car === player;
      ctx.fillStyle = isPlayer ? PALETTE.gold : PALETTE.text;
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText(`${car.position}`, x0 + 10, y);
      ctx.fillStyle = car.color;
      ctx.fillRect(x0 + 30, y - 11, 12, 12);
      ctx.fillStyle = isPlayer ? PALETTE.gold : PALETTE.text;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(car.short, x0 + 48, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(standingsGap(state, car), x0 + 166, y);
      ctx.textAlign = 'left';
    });
  }

  function drawMinimap(state) {
    const w = 216;
    const h = 132;
    const x0 = VIEW.width - w - 16;
    const y0 = VIEW.height - h - 34;
    ctx.fillStyle = 'rgba(16, 10, 38, 0.78)';
    roundRect(ctx, x0, y0, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    roundRect(ctx, x0, y0, w, h, 10);
    ctx.stroke();
    const sx = (w - 24) / WORLD.width;
    const sy = (h - 24) / WORLD.height;
    const s = Math.min(sx, sy);
    const ox = x0 + 12 + ((w - 24) - WORLD.width * s) / 2;
    const oy = y0 + 12 + ((h - 24) - WORLD.height * s) / 2;
    const track = state.track;
    ctx.strokeStyle = '#8b93a3';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.points.forEach((p, i) => {
      const x = ox + p[0] * s;
      const y = oy + p[1] * s;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#f5f1e6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox + track.points[0][0] * s - 4, oy + track.points[0][1] * s);
    ctx.lineTo(ox + track.points[0][0] * s + 4, oy + track.points[0][1] * s);
    ctx.stroke();
    for (const car of state.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car === state.player ? 6 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (car === state.player) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ox + car.x * s, oy + car.y * s, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${state.trackDef.name} — ${track.km.toFixed(1)} KM`, x0 + 10, y0 + 16);
  }

  function drawTitle(state, ui) {
    ctx.fillStyle = 'rgba(12, 6, 30, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Left panel.
    ctx.fillStyle = 'rgba(23, 16, 46, 0.92)';
    roundRect(ctx, 56, 56, 500, 608, 18);
    ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    roundRect(ctx, 56, 56, 500, 608, 18);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText('MAKE.FUN  ·  SUNSET COAST', 90, 108);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 64px system-ui, sans-serif';
    ctx.fillText('SUNSET', 88, 172);
    ctx.fillText('COAST GP', 88, 234);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText('3 laps · 8 cars · one sunset.', 90, 268);
    ctx.fillText('Out-brake them into the hairpin,', 90, 294);
    ctx.fillText('save nitro for the straight.', 90, 320);

    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('TRACK  —  press T or click', 90, 352);
    TITLE_UI.trackBtns.forEach((b) => {
      const def = TRACK_DEFS.find((d) => d.id === b.id);
      const active = ui.track === b.id;
      ctx.fillStyle = active ? PALETTE.gold : 'rgba(255,255,255,0.10)';
      roundRect(ctx, b.x, b.y, b.w, b.h, 10);
      ctx.fill();
      ctx.fillStyle = active ? '#1a1033' : PALETTE.text;
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(def.name, b.x + b.w / 2, b.y + 20);
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillText(def.tagline, b.x + b.w / 2, b.y + 37);
    });
    ctx.textAlign = 'left';

    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('DIFFICULTY  —  press 1 / 2 / 3 or click', 90, 448);
    const diffs = Object.entries(DIFFICULTY);
    TITLE_UI.diffBtns.forEach((b, i) => {
      const key = diffs[i][0];
      const def = diffs[i][1];
      const active = ui.difficulty === key;
      ctx.fillStyle = active ? PALETTE.accent : 'rgba(255,255,255,0.10)';
      roundRect(ctx, b.x, b.y, b.w, b.h, 10);
      ctx.fill();
      ctx.fillStyle = active ? '#1a1033' : PALETTE.text;
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(def.label, b.x + b.w / 2, b.y + 24);
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(key === 'rookie' ? 'chill' : key === 'pro' ? 'fight' : 'limit', b.x + b.w / 2, b.y + 42);
    });
    ctx.textAlign = 'left';

    const b = TITLE_UI.startBtn;
    ctx.fillStyle = PALETTE.gold;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fill();
    ctx.fillStyle = '#1a1033';
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▶  START RACE', b.x + b.w / 2, b.y + 42);
    ctx.textAlign = 'left';

    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('↑ / W gas    ↓ / S brake    ← → / A D steer', 90, 664 - 26);
    ctx.fillText('SPACE nitro    P pause    R restart    M mute    T track', 90, 664 - 6);
    if (ui.best) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.fillText(`BEST RACE  ${formatTime(ui.best)}`, 90, 542);
    } else {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillText('No race yet — set your first time.', 90, 542);
    }
    // Right side: live circuit behind the panel + a caption.
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,246,232,0.85)';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('The grid is waiting. The sun is not.', 1224, 690);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(12, 6, 30, 0.66)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 64px system-ui, sans-serif';
    ctx.fillText('PAUSED', 640, 330);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('P or ENTER to keep racing  ·  R to restart', 640, 380);
  }

  function drawResults(state, ui) {
    const player = state.player;
    ctx.fillStyle = 'rgba(12, 6, 30, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const px = 340;
    const py = 84;
    const pw = 600;
    const ph = 552;
    ctx.fillStyle = 'rgba(23, 16, 46, 0.95)';
    roundRect(ctx, px, py, pw, ph, 18);
    ctx.fill();
    ctx.strokeStyle = player.position === 1 ? PALETTE.gold : PALETTE.accent;
    ctx.lineWidth = 2;
    roundRect(ctx, px, py, pw, ph, 18);
    ctx.stroke();
    ctx.textAlign = 'center';
    // Checkered flag strip.
    for (let c = 0; c < 12; c += 1) {
      ctx.fillStyle = c % 2 === 0 ? '#111' : '#f5f1e6';
      ctx.fillRect(px + 40 + c * 22, py + 26, 22, 22);
      ctx.fillStyle = c % 2 === 0 ? '#f5f1e6' : '#111';
      ctx.fillRect(px + 40 + c * 22, py + 48, 22, 22);
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 54px system-ui, sans-serif';
    const posWord = player.position === 1 ? 'YOU WIN!' : `P${player.position} — FINISH`;
    ctx.fillText(posWord, 640, py + 140);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText(
      player.position === 1 ? `${state.trackDef.name} is yours. The crowd goes home happy.` : 'So close — the hairpin remembers everything.',
      640, py + 172,
    );
    ctx.fillStyle = PALETTE.text;
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText(`TOTAL  ${formatTime(player.finishTime * 1000)}`, 640, py + 222);
    const bestLap = player.lapTimes.length ? Math.min(...player.lapTimes) * 1000 : Infinity;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`BEST LAP  ${formatTime(bestLap)}`, 640, py + 256);
    // Standings: gaps to the winner (see race.js — never DNF, the race
    // ends when YOU finish).
    const order = [...state.cars].sort((a, b) => a.position - b.position);
    const winner = order[0];
    ctx.font = '700 18px system-ui, sans-serif';
    order.forEach((car, i) => {
      const y = py + 300 + i * 30;
      const isPlayer = car === player;
      ctx.fillStyle = isPlayer ? PALETTE.gold : PALETTE.text;
      ctx.textAlign = 'left';
      ctx.fillText(`${car.position}.`, px + 60, y);
      ctx.fillStyle = car.color;
      ctx.fillRect(px + 92, y - 13, 16, 16);
      ctx.fillStyle = isPlayer ? PALETTE.gold : PALETTE.text;
      ctx.fillText(car.name, px + 120, y);
      ctx.textAlign = 'right';
      ctx.fillText(resultGap(state, car, winner), px + pw - 60, y);
      ctx.textAlign = 'center';
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText('ENTER or CLICK — race again', 640, py + ph - 22);
  }

  function draw(state, screen, ui) {
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    // Dusk sky behind everything.
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    sky.addColorStop(0, '#2b1b4d');
    sky.addColorStop(0.55, '#7a2d5e');
    sky.addColorStop(1, '#ff7a3c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawWorld(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(state, screen, ui);
    if (screen === SCREEN_TITLE) drawTitle(state, ui);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawResults(state, ui);
  }

  return { draw };
}
