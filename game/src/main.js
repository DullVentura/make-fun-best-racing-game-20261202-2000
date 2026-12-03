// SUNSET COAST GP — boot and the one loop: input is read every frame, the
// world advances in fixed 1/60 s steps, and the renderer paints what is
// there. Screens: title (with a live demo race behind it), play (countdown
// included), paused, results.
//
// ?seed=N fixes the race. ?shot=start|race|battle|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { TRACK_DEFS } from './tracks.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FINISH, EVENT_GO, EVENT_LAP } from './world.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import {
  createRenderer, kmh, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, TITLE_UI,
} from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const trackParam = params.get('track');
const initialTrack = TRACK_DEFS.some((d) => d.id === trackParam) ? trackParam : 'sunset';

window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason)));

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), initialTrack);
const renderer = createRenderer(canvas);
const audio = createAudio();

window.__game = {
  screen: '', phase: '', speedKmh: 0, lap: 1, pos: 8,
  raceTime: 0, finished: false, nitro: 100, offTrack: false,
  wrongWay: false, difficulty: 'pro', seed, track: initialTrack,
};

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch { /* storage can be off: the best then lasts this visit only */ }
}

function syncDebug(screen) {
  const p = world.state.player;
  Object.assign(window.__game, {
    screen,
    phase: world.state.phase,
    speedKmh: kmh(p.speed),
    lap: p.lap,
    pos: p.position,
    raceTime: +world.state.raceTime.toFixed(2),
    finished: world.state.phase === 'finished',
    nitro: Math.round(p.nitro),
    offTrack: p.offTrack,
    wrongWay: p.wrongWay,
    difficulty: world.state.difficulty,
    track: world.state.trackId,
  });
}

function runShot(name) {
  const scene = stageShot(name, world);
  window.__shotDebug = scene.debug;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, { best: scene.best, difficulty: 'pro', muted: false, track: world.state.trackId });
    syncDebug(scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let difficulty = 'pro';
  let trackId = initialTrack;
  let accumulator = 0;
  let last = performance.now();
  let lastCount = -1;
  let muted = false;

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset(difficulty, trackId);
    accumulator = 0;
    lastCount = -1;
    screen = SCREEN_PLAY;
    announce('Sunset Coast GP. Three laps, eight cars. Lights out soon.');
  }

  function toTitle() {
    world.reset(difficulty, trackId);
    screen = SCREEN_TITLE;
    announce('Sunset Coast GP. Press Enter or click Start Race.');
  }

  function endRace() {
    screen = SCREEN_OVER;
    audio.engineOff();
    audio.finish();
    const totalMs = Math.round(world.state.player.finishTime * 1000);
    if (world.state.player.position === 1 && (!best || totalMs < best)) {
      best = totalMs;
      saveBest(best);
    }
    announce(`Finished P${world.state.player.position}. Total ${totalMs} milliseconds.`);
  }

  function inRect(click, r) {
    return click && click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h;
  }

  function handleActions() {
    const actions = input.takeActions();
    const diff = input.takeDifficulty();
    if (diff) {
      difficulty = diff;
      if (screen === SCREEN_TITLE) world.reset(difficulty, trackId);
    }
    if (input.takeTrackCycle()) {
      const i = TRACK_DEFS.findIndex((d) => d.id === trackId);
      trackId = TRACK_DEFS[(i + 1) % TRACK_DEFS.length].id;
      if (screen === SCREEN_TITLE) world.reset(difficulty, trackId);
    }
    if (actions & ACTION_MUTE) {
      muted = !muted;
      audio.setMuted(muted);
    }
    const click = input.takeClick();
    if (screen === SCREEN_TITLE) {
      for (let i = 0; i < TITLE_UI.trackBtns.length; i += 1) {
        if (inRect(click, TITLE_UI.trackBtns[i])) {
          trackId = TITLE_UI.trackBtns[i].id;
          world.reset(difficulty, trackId);
          return;
        }
      }
      for (let i = 0; i < TITLE_UI.diffBtns.length; i += 1) {
        if (inRect(click, TITLE_UI.diffBtns[i])) {
          difficulty = ['rookie', 'pro', 'ace'][i];
          world.reset(difficulty, trackId);
          return;
        }
      }
      if (actions & ACTION_CONFIRM) startRace();
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        audio.engineOff();
        announce('Paused.');
      } else if (actions & ACTION_RESTART) {
        startRace();
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & ACTION_PAUSE || actions & ACTION_CONFIRM) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      } else if (actions & ACTION_RESTART) {
        startRace();
      }
    } else if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM || actions & ACTION_RESTART) startRace();
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // Attract mode: the whole grid races behind the title panel.
      world.step(STEP, world.aiInput(world.state.player, STEP));
      if (world.state.phase === 'finished') world.reset(difficulty);
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    // ?auto=1 drives the player with the rival AI (self-test hook only).
    const playerInput = params.get('auto') === '1'
      ? (() => {
        const inp = world.aiInput(world.state.player, STEP);
        inp.nitro = world.state.player.nitro > 25 && world.state.player.speed > 300;
        return inp;
      })()
      : {
        steer: input.steer(),
        throttle: input.throttle() ? 1 : 0,
        brake: input.brake() ? 1 : 0,
        nitro: input.nitro(),
      };
    const events = world.step(STEP, playerInput);
    // Countdown beeps: 3-2-1, then a high GO beep.
    if (world.state.phase === 'countdown') {
      const n = Math.ceil(world.state.countdown);
      if (n !== lastCount && n > 0) {
        lastCount = n;
        audio.count(false);
      }
    }
    if (events & EVENT_GO) audio.count(true);
    if (events & EVENT_LAP) audio.lap();
    if (events & EVENT_FINISH) endRace();
    const p = world.state.player;
    audio.engine(Math.min(1, Math.abs(p.speed) / 830), world.state.phase === 'racing');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, { best, difficulty, muted, track: trackId });
    syncDebug(screen);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.engineOff();
      announce('Paused.');
    }
  });

  announce('Sunset Coast GP. Press Enter or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
