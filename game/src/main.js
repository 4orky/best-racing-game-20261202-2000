// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and race over. On the title screen the world
// runs a demo race behind the panel.
//
// ?seed=N fixes the track dressing and the race. ?shot=title|cover|race|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, PLAYER, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BOOST, EVENT_BUMP, EVENT_CHECKPOINT, EVENT_FINISH, EVENT_LAP, PHASE_FINISHED } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
const IDLE = { steer: 0, throttle: 0, handbrake: false };

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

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
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, 0, scene.order, scene.position);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCountdownStep = 3;
  let order = world.positions();

  // The title screen's backdrop: a demo race that never ends.
  world.state.demo = true;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset();
    order = world.positions();
    accumulator = 0;
    lastCountdownStep = 3;
    screen = SCREEN_PLAY;
    announce('Racing. Three laps. Lights out in three seconds.');
  }

  function endRace() {
    screen = SCREEN_OVER;
    order = world.positions();
    const player = world.state.cars[0];
    const total = player.finishMs;
    if (total > 0 && (best === 0 || total < best)) {
      best = total;
      saveBest(best);
    }
    audio.fanfare();
    const pos = order.indexOf(player) + 1;
    announce(`Finished ${pos === 1 ? 'first' : `in position ${pos}`}. Best lap ${player.bestLap} milliseconds.`);
  }

  function clickInside(button, point) {
    return point !== null && point.x >= button.x && point.x <= button.x + button.w && point.y >= button.y && point.y <= button.y + button.h;
  }

  function handleClick() {
    const point = input.takeClick();
    if (point === null) return;
    const logical = renderer.toLogical(point.x + canvas.getBoundingClientRect().left, point.y + canvas.getBoundingClientRect().top);
    // takeClick already returns client-relative pixels; toLogical expects client pixels.
    const buttons = renderer.buttons;
    if (screen === SCREEN_TITLE && buttons.start && clickInside(buttons.start, logical)) startRace();
    else if (screen === SCREEN_PAUSED && buttons.resume && clickInside(buttons.resume, logical)) screen = SCREEN_PLAY;
    else if (screen === SCREEN_OVER && buttons.restart && clickInside(buttons.restart, logical)) startRace();
    else if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      // Anywhere else on those panels also starts: the whole panel is the button.
      if (screen === SCREEN_TITLE) startRace();
      else startRace();
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startRace();
    else if (actions & ACTION_RESTART && (screen === SCREEN_PAUSED || screen === SCREEN_OVER)) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function react(events) {
    if (events & EVENT_LAP) audio.chime();
    if (events & EVENT_BOOST) audio.boost();
    if (events & EVENT_BUMP) audio.bump();
    if (events & EVENT_FINISH) endRace();
    if (events & EVENT_CHECKPOINT) {
      // During the countdown the checkpoint flag is the lights changing.
      if (world.state.phase === 'countdown') audio.beep(false);
    }
    if (world.state.countdownStep !== lastCountdownStep) {
      lastCountdownStep = world.state.countdownStep;
      if (lastCountdownStep === 0) audio.beep(true);
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, IDLE);
      return;
    }
    const events = world.step(STEP, input.drive());
    order = world.positions();
    react(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleClick();
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
        if (world.state.phase === PHASE_FINISHED && screen === SCREEN_PLAY) break;
      }
    } else {
      accumulator = 0;
    }
    const player = world.state.cars[0];
    audio.update(player.speed, PLAYER.topSpeed, screen === SCREEN_PLAY && world.state.phase !== 'countdown', player.drifting, player.offTrack);
    renderer.draw(world.state, screen, best, order, world.playerPosition());
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Dustline Dash. Press Enter or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
