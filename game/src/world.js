// The game's rules and state, with no drawing and no browser in it: four cars on the Dustline
// Circuit, arcade physics with drift and off-track slowdown, boost pads, checkpoints that make
// a lap count, three laps, positions and lap times. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react without the world knowing about screens
// or sound. Nothing here allocates after createWorld returns.
import { BOOST, CHECKPOINTS, COUNTDOWN, LAPS, OFFTRACK, PLAYER, PLAYER_DEF, RIVAL_DEFS, RUNOFF, STEP } from './config.js';
import { TRACK, buildDecor, indexDelta, lookahead, nearest } from './track.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_BOOST = 4;
export const EVENT_BUMP = 8;
export const EVENT_CHECKPOINT = 16;

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

const SAMPLE_STEP = TRACK.length / TRACK.count;
const CAR_RADIUS = 21;
const WRONG_WAY_SECONDS = 0.8;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function makeCar(def, index) {
  const spot = TRACK.gridSpot(index);
  return {
    name: def.name,
    color: def.color,
    isPlayer: index === 0,
    topSpeed: def.topSpeed ?? PLAYER.topSpeed,
    accel: def.accel ?? PLAYER.accel,
    offset: def.offset ?? 0,
    x: spot.x,
    y: spot.y,
    angle: spot.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    sample: nearest(spot.x, spot.y, 0).index,
    lap: 1,
    nextCheckpoint: 1,
    travel: 0,
    lapStartTravel: 0,
    lapTimes: [],
    bestLap: 0,
    lapStartMs: 0,
    finished: false,
    finishMs: 0,
    boost: 0,
    boostCooldown: 0,
    offTrack: false,
    drifting: false,
    wrongWay: false,
    wrongWayTime: 0,
    steer: 0,
    throttle: 0,
  };
}

export function createWorld(random) {
  const decor = buildDecor(random);
  const cars = [makeCar(PLAYER_DEF, 0)];
  for (let i = 0; i < RIVAL_DEFS.length; i += 1) cars.push(makeCar(RIVAL_DEFS[i], i + 1));
  const particles = [];
  const state = {
    cars,
    decor,
    particles,
    phase: PHASE_COUNTDOWN,
    countdown: COUNTDOWN * 3,
    countdownStep: 3,
    raceMs: 0,
    message: '',
    messageMs: 0,
    demo: false,
    /** The player is driven by the autopilot (screenshot scenes), laps and finish still count. */
    autopilot: false,
  };

  function reset() {
    for (let i = 0; i < cars.length; i += 1) cars[i] = makeCar(i === 0 ? PLAYER_DEF : RIVAL_DEFS[i - 1], i);
    particles.length = 0;
    state.phase = PHASE_COUNTDOWN;
    state.countdown = COUNTDOWN * 3;
    state.countdownStep = 3;
    state.raceMs = 0;
    state.message = '';
    state.messageMs = 0;
    state.demo = false;
    state.autopilot = false;
  }

  function spawnDust(car, count, color) {
    for (let i = 0; i < count; i += 1) {
      if (particles.length > 240) return;
      particles.push({
        x: car.x - Math.cos(car.angle) * 18 + (random() - 0.5) * 16,
        y: car.y - Math.sin(car.angle) * 18 + (random() - 0.5) * 16,
        vx: -car.vx * 0.12 + (random() - 0.5) * 40,
        vy: -car.vy * 0.12 + (random() - 0.5) * 40,
        life: 0.5 + random() * 0.5,
        maxLife: 1,
        size: 5 + random() * 9,
        color,
      });
    }
  }

  function spawnBoostFlame(car) {
    if (particles.length > 240) return;
    particles.push({
      x: car.x - Math.cos(car.angle) * 22,
      y: car.y - Math.sin(car.angle) * 22,
      vx: -Math.cos(car.angle) * 160 + (random() - 0.5) * 30,
      vy: -Math.sin(car.angle) * 160 + (random() - 0.5) * 30,
      life: 0.28,
      maxLife: 0.28,
      size: 6 + random() * 6,
      color: '#27e0ff',
    });
  }

  /** Where a car stands in the race: finished cars by their time, the rest by progress. */
  function positions() {
    const order = [...cars].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return a.finishMs - b.finishMs;
      const pa = (a.lap - 1) * TRACK.length + (a.travel - a.lapStartTravel);
      const pb = (b.lap - 1) * TRACK.length + (b.travel - b.lapStartTravel);
      return pb - pa;
    });
    return order;
  }

  function playerPosition() {
    return positions().indexOf(cars[0]) + 1;
  }

  /** The autopilot: steer at a point up the road, lift off for tight bends, brake for a hairpin. */
  function autopilot(car, playerProgress) {
    const target = lookahead(car.sample, car.speed);
    const want = Math.atan2(target.y - car.y, target.x - car.x);
    const diff = angleDiff(car.angle, want);
    let steer = clamp(diff * 2.4, -1, 1);
    let throttle = 1;
    const far = TRACK.samples[(car.sample + 90) % TRACK.count];
    const bend = Math.abs(angleDiff(TRACK.samples[car.sample].angle, far.angle));
    if (bend > 0.55) throttle = 0.55;
    if (Math.abs(diff) > 0.9) throttle = -0.4;
    // Rubber band: a rival left behind finds a little more pace, one far ahead eases off.
    if (!car.isPlayer && playerProgress !== null) {
      const myProgress = (car.lap - 1) * TRACK.length + (car.travel - car.lapStartTravel);
      if (myProgress < playerProgress - 320) throttle = Math.min(1.15, throttle + 0.15);
      else if (myProgress > playerProgress + 420) throttle = Math.min(throttle, 0.85);
    }
    return { steer, throttle, handbrake: false };
  }

  function driveCar(car, input, dt) {
    // Where the car is now, for off-track and the wall; the distance it travels is counted
    // after it moves, from the sample it left to the sample it reaches.
    const near = nearest(car.x, car.y, car.sample);
    const startSample = near.index;
    car.sample = startSample;
    car.offTrack = near.dist > TRACK.halfWidth;

    let top = car.topSpeed;
    let accel = car.accel;
    let grip = PLAYER.grip;
    if (car.offTrack) {
      top = OFFTRACK.topSpeed;
      accel = OFFTRACK.accel;
      grip = OFFTRACK.grip;
    }
    if (car.boost > 0) {
      top += BOOST.extraSpeed;
      accel += BOOST.extraAccel;
      car.boost -= dt;
      spawnBoostFlame(car);
    }
    if (car.boostCooldown > 0) car.boostCooldown -= dt;

    const forward = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
    const speedFactor = clamp(Math.abs(forward) / 240, 0, 1);
    car.angle += input.steer * PLAYER.steerRate * speedFactor * (forward < 0 ? -1 : 1) * dt;

    let along = forward;
    if (input.throttle > 0) along += accel * input.throttle * dt;
    else if (input.throttle < 0) along += (forward > 20 ? -PLAYER.brake : -accel * 0.6) * dt;
    else along -= Math.sign(along) * Math.min(Math.abs(along), 160 * dt);
    if (input.handbrake) {
      along -= Math.sign(along) * Math.min(Math.abs(along), PLAYER.handbrakeDecel * dt);
      grip = PLAYER.handbrakeGrip;
    }
    along = clamp(along, -PLAYER.reverseTop, top);

    // Split the velocity into along the nose and sideways; grip eats the sideways part, which
    // is what makes the tail step out when the handbrake is down.
    const nx = Math.cos(car.angle);
    const ny = Math.sin(car.angle);
    let latX = car.vx - forward * nx;
    let latY = car.vy - forward * ny;
    const keep = Math.exp(-grip * dt);
    latX *= keep;
    latY *= keep;
    car.drifting = Math.hypot(latX, latY) > 90 && Math.abs(forward) > 200;
    car.vx = along * nx + latX;
    car.vy = along * ny + latY;
    car.speed = Math.hypot(car.vx, car.vy);
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // The wall: the car may run onto the runoff, then it is pushed back and scrubbed of speed.
    const after = nearest(car.x, car.y, startSample);
    car.sample = after.index;
    car.travel += indexDelta(startSample, after.index) * SAMPLE_STEP;
    if (after.dist > TRACK.halfWidth + RUNOFF) {
      const s = TRACK.samples[after.index];
      const dx = car.x - s.x;
      const dy = car.y - s.y;
      const len = Math.hypot(dx, dy) || 1;
      const limit = TRACK.halfWidth + RUNOFF;
      car.x = s.x + (dx / len) * limit;
      car.y = s.y + (dy / len) * limit;
      const outward = (car.vx * dx + car.vy * dy) / len;
      if (outward > 0) {
        car.vx -= (dx / len) * outward * 1.4;
        car.vy -= (dy / len) * outward * 1.4;
      }
      car.vx *= 0.62;
      car.vy *= 0.62;
      if (Math.abs(outward) > 160) return EVENT_BUMP;
    }
    if (car.offTrack && car.speed > 120 && random() < 0.35) spawnDust(car, 1, '#c9a06b');
    else if (car.drifting && random() < 0.5) spawnDust(car, 1, '#d8d2c4');
    return 0;
  }

  function collideCars() {
    let bumped = 0;
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = CAR_RADIUS * 2;
        if (d === 0 || d >= min) continue;
        const push = (min - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rel < 0) {
          a.vx += ux * rel * 0.4;
          a.vy += uy * rel * 0.4;
          b.vx -= ux * rel * 0.4;
          b.vy -= uy * rel * 0.4;
          if (rel < -120) bumped = EVENT_BUMP;
        }
      }
    }
    return bumped;
  }

  /**
   * One fixed step. `input` is the player's { steer, throttle, handbrake } (ignored while the
   * lights are red or in demo). Returns event flags.
   */
  function step(dt, input) {
    let events = 0;
    if (state.demo && state.phase === PHASE_COUNTDOWN) state.phase = PHASE_RACE;
    if (state.messageMs > 0) {
      state.messageMs -= dt;
      if (state.messageMs <= 0) state.message = '';
    }
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown -= dt;
      const stepNow = Math.ceil(state.countdown / COUNTDOWN);
      if (stepNow !== state.countdownStep && stepNow >= 0) {
        state.countdownStep = stepNow;
        events |= EVENT_CHECKPOINT;
      }
      if (state.countdown <= 0) {
        state.phase = PHASE_RACE;
        state.message = 'GO!';
        state.messageMs = 1;
        events |= EVENT_CHECKPOINT;
      }
      // The grid holds still under the lights; the demo cars idle too.
      return events;
    }
    if (state.phase === PHASE_FINISHED) return events;

    state.raceMs += dt * 1000;
    const player = cars[0];
    const playerProgress = state.demo
      ? null
      : (player.lap - 1) * TRACK.length + (player.travel - player.lapStartTravel);

    for (const car of cars) {
      if (car.finished) continue;
      const drive = car.isPlayer
        ? (state.demo || state.autopilot ? autopilot(car, null) : input)
        : autopilot(car, playerProgress);
      car.steer = drive.steer;
      car.throttle = drive.throttle;
      const prevSample = car.sample;
      const prevTravel = car.travel;
      events |= driveCar(car, drive, dt);

      // Boost pads: on the asphalt, inside the pad's stretch, once per pass.
      if (!car.offTrack && car.boostCooldown <= 0) {
        for (const pad of TRACK.boosts) {
          const along = TRACK.samples[car.sample].dist;
          let d = Math.abs(along - pad.along);
          if (d > TRACK.length / 2) d = TRACK.length - d;
          if (d < 34 && car.boost <= 0) {
            car.boost = BOOST.seconds;
            car.boostCooldown = 3;
            if (car.isPlayer) events |= EVENT_BOOST;
            break;
          }
        }
      }

      // Checkpoints, in order; the start line (checkpoint 0) only counts after the last one,
      // so a lap is banked at the line, not by cutting back across it.
      const cpIndex = TRACK.checkpoints[car.nextCheckpoint];
      const wasAhead = indexDelta(prevSample, cpIndex) > 0;
      const nowPast = indexDelta(car.sample, cpIndex) <= 0;
      if (wasAhead && nowPast) {
        if (car.nextCheckpoint === 0) {
          // A lap is banked only once the car has run the whole circuit, not by cutting back
          // across the line: it must have travelled most of a lap since the last one.
          const lapTravel = car.travel - car.lapStartTravel;
          if (lapTravel > TRACK.length * 0.85) {
            const lapMs = state.demo ? 0 : state.raceMs - car.lapStartMs;
            car.lapStartMs = state.raceMs;
            if (!state.demo) {
              car.lapTimes.push(lapMs);
              if (car.bestLap === 0 || lapMs < car.bestLap) car.bestLap = lapMs;
            }
            car.lap += 1;
            car.lapStartTravel = car.travel;
            if (state.demo) {
              // The title screen's backdrop race never ends: the lap just rolls over.
              car.lap = 1;
              car.lapStartTravel = car.travel;
            } else if (car.lap > LAPS) {
              car.finished = true;
              car.finishMs = state.raceMs;
              if (car.isPlayer) {
                state.phase = PHASE_FINISHED;
                events |= EVENT_FINISH;
              }
            } else {
              if (car.isPlayer) events |= EVENT_LAP;
              if (car.isPlayer) {
                state.message = car.lap === LAPS ? 'FINAL LAP' : `LAP ${car.lap}`;
                state.messageMs = 1.6;
              }
            }
          }
          car.nextCheckpoint = 1;
        } else {
          car.nextCheckpoint += 1;
          if (car.nextCheckpoint >= CHECKPOINTS) car.nextCheckpoint = 0;
          else if (car.isPlayer && !state.demo) events |= EVENT_CHECKPOINT;
        }
      }

      // Wrong way: travelling backwards along the circuit while moving.
      if (car.travel < prevTravel - 0.01 && car.speed > 100) {
        car.wrongWayTime += dt;
        if (car.wrongWayTime > WRONG_WAY_SECONDS) car.wrongWay = true;
      } else if (car.travel > prevTravel + 0.01) {
        car.wrongWayTime = 0;
        car.wrongWay = false;
      }
    }
    events |= collideCars();
    return events;
  }

  reset();
  return { state, reset, step, positions, playerPosition };
}
