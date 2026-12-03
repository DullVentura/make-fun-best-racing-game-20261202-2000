// SUNSET COAST GP — every tuning number and colour in one place.
// The world is a fixed 2400x1500 coastal circuit; the renderer follows the
// player car with a fixed zoom, so no rule below depends on the screen size.

export const WORLD = { width: 2400, height: 1500 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Logical canvas size the renderer scales to the window. */
export const VIEW = { width: 1280, height: 720 };

/** How wide the world looks on screen: the camera shows this many world units across. */
export const CAMERA_VIEW_WIDTH = 1560;

/** Laps in a race. */
export const LAPS = 3;

/** Cars on the grid: the player plus 7 rivals. */
export const CAR_COUNT = 8;

/** Half the drivable road width, in world units. */
export const ROAD_HALF = 56;

/** Closed-loop control points of the Sunset Coast circuit (world units). */
export const TRACK_POINTS = [
  [300, 1150], [800, 1260], [1400, 1280], [1900, 1200],
  [2150, 950], [2100, 620], [1850, 420], [1500, 330],
  [1150, 380], [850, 520], [700, 750], [850, 1000],
  [600, 1080], [350, 950],
];

/** Car physics (arcade: forgiving, fast, fun in the first ten seconds). */
export const CAR = {
  length: 44,
  width: 22,
  radius: 20,
  accel: 430,
  brake: 760,
  reverseAccel: 300,
  reverseMax: 170,
  drag: 0.32,
  offTrackDrag: 1.5,
  topSpeed: 640,
  offTrackTopSpeed: 250,
  nitroTopSpeed: 830,
  nitroAccel: 620,
  nitroMax: 100,
  nitroDrain: 34,
  nitroRefill: 7,
  nitroLapBonus: 45,
  steerRate: 2.75,
  grip: 8.5,
};

/** Countdown length before the lights go out. */
export const COUNTDOWN = 3.2;

/** Difficulty: rival pace and racecraft. */
export const DIFFICULTY = {
  rookie: { label: 'ROOKIE', aiPace: 0.9, aiSkill: 0.82, desc: 'Rivals cruise — learn the circuit' },
  pro: { label: 'PRO', aiPace: 1.0, aiSkill: 0.94, desc: 'A real fight for the podium' },
  ace: { label: 'ACE', aiPace: 1.07, aiSkill: 1.0, desc: 'Rivals at the limit — no mistakes' },
};

/** The eight cars: names, colours, numbers. The player is #0 (SUNNY, yellow). */
export const DRIVERS = [
  { name: 'YOU', short: 'YOU', color: '#ffc93c', number: 7 },
  { name: 'MARINA', short: 'MAR', color: '#ff5e78', number: 12 },
  { name: 'KAI', short: 'KAI', color: '#4fc3f7', number: 23 },
  { name: 'LUNA', short: 'LUN', color: '#b388ff', number: 8 },
  { name: 'RIO', short: 'RIO', color: '#69f0ae', number: 44 },
  { name: 'SOL', short: 'SOL', color: '#ff9a3c', number: 31 },
  { name: 'NIX', short: 'NIX', color: '#f4f6f8', number: 5 },
  { name: 'ORLA', short: 'ORL', color: '#ff7043', number: 19 },
];

export const PALETTE = {
  grass: '#274d33',
  grassDark: '#1e3d28',
  sand: '#c9a86a',
  sea: '#1b6f7a',
  asphalt: '#3b4048',
  asphaltLight: '#454b57',
  edgeLine: '#f2ede2',
  centreLine: '#e8c34a',
  kerbRed: '#e5484d',
  kerbWhite: '#f5f1e6',
  hudBg: 'rgba(16, 10, 38, 0.82)',
  hudLine: 'rgba(255, 255, 255, 0.16)',
  text: '#fff6e8',
  muted: '#c9b8d6',
  accent: '#ff9a3c',
  accent2: '#ff5e78',
  gold: '#ffc93c',
  panel: '#17102e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best race time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-coast-gp.best-ms';
