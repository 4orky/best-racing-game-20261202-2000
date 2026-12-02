// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race, and cars on the grid (the player plus three rivals). */
export const LAPS = 3;
export const RIVALS = 3;

/** Checkpoints around one lap, in order; a lap only counts after all of them. */
export const CHECKPOINTS = 8;

/** The racing line is sampled this finely; physics reads the nearest sample. */
export const TRACK_SAMPLES = 720;

/** Half the drivable width of the asphalt, in pixels. */
export const TRACK_HALF = 54;

/** How far past the asphalt a car may run before the wall pushes it back. */
export const RUNOFF = 26;

export const PLAYER = {
  /** Top speed on asphalt, px/s. */
  topSpeed: 545,
  accel: 470,
  brake: 780,
  reverseTop: 170,
  /** Steering rate at full lock, rad/s, before the speed factor. */
  steerRate: 2.9,
  /** Grip: how fast the velocity direction catches the nose (per second). */
  grip: 7.5,
  /** Handbrake: hard slowdown plus a looser tail. */
  handbrakeGrip: 2.6,
  handbrakeDecel: 620,
};

export const RIVAL_DEFS = [
  { name: 'VEX', color: '#2ec4b6', topSpeed: 468, accel: 395, offset: -20 },
  { name: 'JUNO', color: '#9b5de5', topSpeed: 492, accel: 410, offset: 18 },
  { name: 'ORIN', color: '#70d6ff', topSpeed: 445, accel: 380, offset: 0 },
];

export const PLAYER_DEF = { name: 'YOU', color: '#ff7a1a' };

/** A boost pad's extra top speed and how long the surge lasts. */
export const BOOST = { extraSpeed: 250, extraAccel: 320, seconds: 0.9 };

/** Off the asphalt the car is slow and dusty. */
export const OFFTRACK = { topSpeed: 235, accel: 190, grip: 4.5 };

/** Seconds of the 3-2-1 countdown before the lights go green. */
export const COUNTDOWN = 0.75;

/** px/s shown as km/h: display speed is speed * this. */
export const KMH = 0.45;

export const PALETTE = {
  backdrop: '#14100c',
  sand: '#c9a06b',
  sandDark: '#b98f5c',
  sandLight: '#d8b47e',
  dune: '#a87f4e',
  asphalt: '#3b3f47',
  asphaltEdge: '#e8e4d8',
  curbRed: '#d23c2e',
  curbWhite: '#f2efe4',
  centreLine: '#e8c33c',
  startLine: '#f5f2e8',
  boost: '#27e0ff',
  boostDark: '#0d7d99',
  panel: '#1d1712',
  panelEdge: '#5a4630',
  text: '#f5efe2',
  muted: '#b9a98c',
  gold: '#f2c94c',
  danger: '#ff5a4e',
  grass: '#7a9a4e',
  rock: '#8d8578',
  cactus: '#4e7d3a',
  tyre: '#22242a',
  grandstand: '#8a6f4d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best race time is kept between visits (this browser only). */
export const BEST_KEY = 'dustline-dash.best-ms';
