// The screenshot scenes behind ?shot=title|cover|race|finish. Each one plays the real rules
// forward from a fresh world for a fixed stretch, steered by the same autopilot that drives the
// rivals, so the frame is what a real race looks like and the same seed always gives the same
// frame. The cover stops on lap 2 on the main straight, beside the finish line; the finish
// scene runs the race out to the results table.
import { STEP } from './config.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const TITLE_SECONDS = 24;
const RACE_SECONDS = 14;
const FINISH_LIMIT_SECONDS = 180;
const IDLE = { steer: 0, throttle: 0, handbrake: false };

function runFor(world, seconds) {
  const steps = Math.round(seconds / STEP);
  let events = 0;
  for (let i = 0; i < steps; i += 1) events |= world.step(STEP, IDLE);
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it, the finishing order
 * (for the results table) and the player's position.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name !== 'cover' && name !== 'race' && name !== 'finish') {
    // Title: the backdrop race, cars already spread around the circuit.
    state.demo = true;
    runFor(world, TITLE_SECONDS);
    return { screen: SCREEN_TITLE, order: world.positions(), position: world.playerPosition() };
  }
  state.autopilot = true;
  if (name === 'finish') {
    for (let i = 0; i < FINISH_LIMIT_SECONDS / STEP; i += 1) {
      if (world.step(STEP, IDLE) & EVENT_FINISH) break;
    }
    return { screen: SCREEN_OVER, order: world.positions(), position: world.playerPosition() };
  }
  // Race scenes: run until the player is on the lap the scene wants, on the stretch it wants.
  const limit = name === 'cover' ? 75 : RACE_SECONDS;
  for (let i = 0; i < limit / STEP; i += 1) {
    world.step(STEP, IDLE);
    const player = state.cars[0];
    // Cover: lap 2, just past the line on the main straight, so the frame shows the track,
    // the finish line, the car and the HUD at once.
    if (name === 'cover' && player.lap >= 2 && player.sample < 60) break;
  }
  return { screen: SCREEN_PLAY, order: world.positions(), position: world.playerPosition() };
}
