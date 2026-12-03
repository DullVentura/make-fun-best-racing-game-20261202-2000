// SUNSET COAST GP — the race itself: lap counting, live positions and the
// results table. One file owns "who is where and who won", so the world
// step just asks it after every move.
import { CAR, LAPS } from './config.js';

export const EVENT_GO = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_FINAL_LAP = 8;

/** Sort the field by progress; finished cars keep their finish order. */
export function updatePositions(state) {
  const order = [...state.cars].sort((a, b) => {
    const pa = (a.finished ? 1e9 - a.finishTime : 0) + a.s;
    const pb = (b.finished ? 1e9 - b.finishTime : 0) + b.s;
    return pb - pa;
  });
  order.forEach((car, i) => { car.position = i + 1; });
  state.positions = order.map((c) => c.index);
}

/**
 * A car crossed the start/finish line into a new lap. Returns the event
 * bitmask for the lap (and, for the player, the finish / final-lap flags).
 */
export function lapCompleted(state, car) {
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

/** Format a time in seconds as m:ss.cc (shared with the HUD). */
export function formatRaceTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.--';
  const ms = Math.max(0, seconds * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const c = Math.floor((ms % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

/**
 * The results-table gap for one car: the winner's time, or +seconds behind.
 * A rival still racing shows an estimated gap from the distance left —
 * never DNF (the race ends when YOU finish).
 */
export function resultGap(state, car, winner) {
  if (car === winner) {
    return car.finished ? formatRaceTime(car.finishTime) : formatRaceTime(state.raceTime);
  }
  if (car.finished && winner.finished) {
    return `+${(car.finishTime - winner.finishTime).toFixed(1)}s`;
  }
  const dist = Math.max(0, winner.s - car.s);
  const pace = Math.max(120, car.speed || 300);
  return `+${(dist / pace).toFixed(1)}s`;
}
