// Keyboard and pointer input. Held keys give steering and throttle every frame; one-shot
// presses (start, pause, restart, mute) are queued as bit flags and taken once by the loop, so
// a press between two frames is never lost and never counted twice. The pointer drives the
// title screen's buttons and can also steer: hold and drag left or right of the car.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let handbrake = false;
  let actions = 0;
  let pointerX = 0;
  let pointerY = 0;
  let pointerDown = false;
  let pointerClicked = false;

  function press(code, event) {
    if (UP.has(code)) up = true;
    else if (DOWN.has(code)) down = true;
    else if (LEFT.has(code)) left = true;
    else if (RIGHT.has(code)) right = true;
    else if (code === 'Space') handbrake = true;
    else if (CONFIRM.has(code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MUTE.has(code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  }

  window.addEventListener('keydown', (event) => press(event.code, event));
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (event.code === 'Space') handbrake = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    handbrake = false;
    pointerDown = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    pointerDown = true;
    pointerClicked = true;
    pointerX = event.clientX;
    pointerY = event.clientY;
  });
  canvas.addEventListener('pointermove', (event) => {
    pointerX = event.clientX;
    pointerY = event.clientY;
  });
  window.addEventListener('pointerup', () => {
    pointerDown = false;
  });

  return {
    /** { steer (-1..1), throttle (-1..1), handbrake } for this frame. */
    drive() {
      let steer = (right ? 1 : 0) - (left ? 1 : 0);
      if (steer === 0 && pointerDown) {
        // Drag steering: hold the pointer left or right of the car's screen centre.
        const rect = canvas.getBoundingClientRect();
        const centre = rect.left + rect.width / 2;
        if (pointerX < centre - 40) steer = -1;
        else if (pointerX > centre + 40) steer = 1;
      }
      const throttle = (up ? 1 : 0) - (down ? 1 : 0);
      return { steer, throttle, handbrake };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last pointer click, if any, in canvas pixels (or null). */
    takeClick() {
      if (!pointerClicked) return null;
      pointerClicked = false;
      const rect = canvas.getBoundingClientRect();
      return { x: pointerX - rect.left, y: pointerY - rect.top, width: rect.width, height: rect.height };
    },
  };
}
