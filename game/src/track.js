// The Dustline Circuit: a closed loop of asphalt through the desert, built once from control
// points and sampled into a dense racing line. Everything about position on track — how far
// along a lap a car is, how far it has strayed, which checkpoint is next — reads off the samples.
// Pure maths, no drawing and no browser in it.
import { CHECKPOINTS, FIELD, TRACK_HALF, TRACK_SAMPLES } from './config.js';

/** The circuit's shape, clockwise from the main straight: a long bottom straight, a fast right
 * hander, a climbing S through the top, and a tight hairpin back down the left side. */
const CONTROL = [
  [300, 598], [700, 620], [1010, 598], [1130, 518], [1152, 380], [1082, 252],
  [952, 172], [762, 150], [602, 192], [472, 122], [302, 132], [172, 222],
  [132, 380], [172, 518],
];

/** Boost pads sit on the two straights, as fractions of one lap. */
const BOOST_FRACTIONS = [0.08, 0.58];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const points = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    const segs = Math.max(4, Math.round(TRACK_SAMPLES / n));
    for (let s = 0; s < segs; s += 1) points.push(catmullRom(p0, p1, p2, p3, s / segs));
  }
  // Cumulative length along the loop, and the heading at each sample.
  const cum = [0];
  for (let i = 1; i <= points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i % points.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[points.length];
  const samples = points.map((p, i) => {
    const next = points[(i + 1) % points.length];
    return { x: p[0], y: p[1], angle: Math.atan2(next[1] - p[1], next[0] - p[0]), dist: cum[i] };
  });
  return { samples, length };
}

const { samples, length } = buildSamples();
const COUNT = samples.length;

/** The start/finish line: the sample nearest the main straight's midpoint, where the grid is. */
const START_INDEX = (() => {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < COUNT; i += 1) {
    const d = (samples[i].x - 560) * (samples[i].x - 560) + (samples[i].y - 608) * (samples[i].y - 608);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
})();

/** Distance from (x, y) to the centreline, searching near `hint` first. */
export function nearest(x, y, hint = 0) {
  let best = hint % COUNT;
  let bestD = Infinity;
  // The racing line moves slowly, so a window around the last answer is enough; fall back to a
  // full scan when the car has been thrown far from where it was.
  const windows = [[hint - 48, hint + 48], [0, COUNT]];
  for (const [from, to] of windows) {
    for (let i = from; i <= to; i += 1) {
      const s = samples[((i % COUNT) + COUNT) % COUNT];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) {
        bestD = d;
        best = ((i % COUNT) + COUNT) % COUNT;
      }
    }
    if (bestD < TRACK_HALF * TRACK_HALF * 4) break;
  }
  const s = samples[best];
  const dx = x - s.x;
  const dy = y - s.y;
  // Signed sideways offset: positive to the left of the direction of travel.
  const side = -Math.sin(s.angle) * dx + Math.cos(s.angle) * dy;
  return { index: best, dist: Math.sqrt(bestD), side, along: s.dist };
}

/** Signed progress, in pixels, between two sample indices on the loop. */
export function indexDelta(from, to) {
  let d = to - from;
  if (d > COUNT / 2) d -= COUNT;
  else if (d < -COUNT / 2) d += COUNT;
  return d;
}

/** The sample a car should aim for when it is at `index` and moving at `speed`. */
export function lookahead(index, speed) {
  const ahead = Math.round(10 + speed * 0.045);
  return samples[(index + ahead) % COUNT];
}

export const TRACK = {
  samples,
  length,
  count: COUNT,
  halfWidth: TRACK_HALF,
  /** The start/finish line's sample index. */
  startIndex: START_INDEX,
  /** Checkpoints: sample indices in lap order, the first being the start line. */
  checkpoints: Array.from({ length: CHECKPOINTS }, (_, i) => (START_INDEX + Math.floor((i * COUNT) / CHECKPOINTS)) % COUNT),
  /** Boost pads: { index, along } pairs on the straights, measured from the start line. */
  boosts: BOOST_FRACTIONS.map((f) => {
    const index = (START_INDEX + Math.floor(f * COUNT)) % COUNT;
    return { index, along: samples[index].dist };
  }),
  /** The start line's pose, and where each car lines up behind it. */
  start: { x: samples[START_INDEX].x, y: samples[START_INDEX].y, angle: samples[START_INDEX].angle },
  gridSpot(carIndex) {
    const s = samples[START_INDEX];
    const row = Math.floor(carIndex / 2);
    const col = carIndex % 2;
    const back = 34 + row * 62;
    const side = col === 0 ? -26 : 26;
    const tx = Math.cos(s.angle);
    const ty = Math.sin(s.angle);
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    return {
      x: s.x - tx * back + nx * side,
      y: s.y - ty * back + ny * side,
      angle: s.angle,
    };
  },
};

/** Trackside dressing, seeded so every visit looks the same: cacti, rocks and tyre stacks kept
 * well clear of the asphalt, plus a grandstand on the main straight. */
export function buildDecor(random) {
  const cacti = [];
  const rocks = [];
  const tyres = [];
  const dunes = [];
  let guard = 0;
  while ((cacti.length < 26 || rocks.length < 30) && guard < 900) {
    guard += 1;
    const x = 24 + random() * (FIELD.width - 48);
    const y = 24 + random() * (FIELD.height - 48);
    const near = nearest(x, y, 0);
    if (near.dist < TRACK_HALF + 42) continue;
    const size = 7 + random() * 13;
    if (cacti.length < 26 && random() < 0.5) cacti.push({ x, y, size });
    else if (rocks.length < 30) rocks.push({ x, y, size });
  }
  for (let i = 0; i < 10; i += 1) {
    const a = random() * Math.PI * 2;
    const r = 130 + random() * 60;
    const x = 640 + Math.cos(a) * r * 1.5;
    const y = 360 + Math.sin(a) * r;
    if (x < 40 || x > FIELD.width - 40 || y < 40 || y > FIELD.height - 40) continue;
    if (nearest(x, y, 0).dist < TRACK_HALF + 46) continue;
    tyres.push({ x, y });
  }
  for (let i = 0; i < 7; i += 1) {
    dunes.push({ x: 60 + random() * (FIELD.width - 120), y: 60 + random() * (FIELD.height - 120), rx: 90 + random() * 130, ry: 26 + random() * 30 });
  }
  return { cacti, rocks, tyres, dunes, grandstand: { x: 480, y: 648, w: 240, h: 34 } };
}
