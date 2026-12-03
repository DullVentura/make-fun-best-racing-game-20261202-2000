// Keyboard and pointer input. Held keys give steering/throttle; one-shot
// presses (start, pause, mute, restart, difficulty) are queued as bit flags
// and taken once by the loop, so a press between frames is never lost.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const NITRO = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const RESTART = new Set(['KeyR']);
const DIFF = { Digit1: 'rookie', Digit2: 'pro', Digit3: 'ace' };
const TRACK_CYCLE = new Set(['KeyT']);

export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let nitro = false;
  let actions = 0;
  let difficulty = null;
  let trackCycle = false;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (NITRO.has(event.code)) nitro = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (TRACK_CYCLE.has(event.code)) {
      if (!event.repeat) trackCycle = true;
    } else if (DIFF[event.code]) {
      difficulty = DIFF[event.code];
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (NITRO.has(event.code)) nitro = false;
  });
  window.addEventListener('blur', () => {
    left = right = up = down = nitro = false;
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    click = {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
    actions |= ACTION_CONFIRM;
  });

  return {
    steer() {
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    throttle() {
      return up;
    },
    brake() {
      return down;
    },
    nitro() {
      return nitro;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeDifficulty() {
      const d = difficulty;
      difficulty = null;
      return d;
    },
    takeTrackCycle() {
      const t = trackCycle;
      trackCycle = false;
      return t;
    },
    takeClick() {
      const c = click;
      click = null;
      return c;
    },
  };
}
