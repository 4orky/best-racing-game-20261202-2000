// Drawing only: the world's state and the current screen in, pixels out. A follow camera keeps
// the player's car centred with a look ahead, the HUD and panels draw in screen space, and a
// minimap shows the whole circuit. Flat shapes and canvas text; no images, no network.
import { FIELD, FONT, KMH, LAPS, PALETTE } from './config.js';
import { TRACK } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CAR = { length: 44, width: 24 };

function roundRect(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

/** "1:23.456" from milliseconds; "--:--.---" when there is no time yet. */
export function formatMs(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function shade(hex, amount) {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (n >> 16) + amount));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (n & 0xff) + amount));
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, dpr: 1, cw: 0, ch: 0 };
  let buttons = {};

  // The circuit's bounds, for the minimap.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of TRACK.samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    view.dpr = ratio;
    view.cw = window.innerWidth;
    view.ch = window.innerHeight;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(view.cw / FIELD.width, view.ch / FIELD.height);
    view.x = (view.cw - FIELD.width * view.scale) / 2;
    view.y = (view.ch - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align = 'left', baseline = 'alphabetic') {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function textPlain(value, x, y, size, color, align = 'left', baseline = 'alphabetic') {
    if (!fonts.has(-size)) fonts.set(-size, `${size}px ${FONT}`);
    context.font = fonts.get(-size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function panel(x, y, w, h, title, lines, prompt, promptColor) {
    context.fillStyle = PALETTE.panel;
    context.globalAlpha = 0.94;
    roundRect(context, x, y, w, h, 14);
    context.fill();
    context.globalAlpha = 1;
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(context, x, y, w, h, 14);
    context.stroke();
    text(title, FIELD.width / 2, y + 62, 44, PALETTE.text, 'center');
    lines.forEach((line, i) => {
      textPlain(line, FIELD.width / 2, y + 118 + i * 30, 19, PALETTE.muted, 'center');
    });
    if (prompt) text(prompt, FIELD.width / 2, y + h - 30, 21, promptColor ?? PALETTE.gold, 'center');
  }

  function drawDecor(decor, cam) {
    const { x0, y0, x1, y1 } = cam;
    context.fillStyle = PALETTE.sand;
    context.fillRect(x0 - 80, y0 - 80, x1 - x0 + 160, y1 - y0 + 160);
    for (const dune of decor.dunes) {
      if (dune.x < x0 - 160 || dune.x > x1 + 160 || dune.y < y0 - 80 || dune.y > y1 + 80) continue;
      context.fillStyle = PALETTE.dune;
      context.globalAlpha = 0.5;
      context.beginPath();
      context.ellipse(dune.x, dune.y, dune.rx, dune.ry, 0, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    const g = decor.grandstand;
    context.fillStyle = PALETTE.grandstand;
    context.fillRect(g.x, g.y, g.w, g.h);
    context.fillStyle = '#a8875e';
    for (let i = 0; i < 8; i += 1) context.fillRect(g.x + 8 + i * 29, g.y + 5, 18, g.h - 10);
    context.fillStyle = PALETTE.text;
    context.fillRect(g.x, g.y - 6, g.w, 6);
    for (const rock of decor.rocks) {
      if (rock.x < x0 - 30 || rock.x > x1 + 30 || rock.y < y0 - 30 || rock.y > y1 + 30) continue;
      context.fillStyle = PALETTE.rock;
      context.beginPath();
      context.ellipse(rock.x, rock.y, rock.size, rock.size * 0.7, rock.size, 0, Math.PI * 2);
      context.fill();
    }
    for (const cactus of decor.cacti) {
      if (cactus.x < x0 - 30 || cactus.x > x1 + 30 || cactus.y < y0 - 30 || cactus.y > y1 + 30) continue;
      context.fillStyle = PALETTE.cactus;
      roundRect(context, cactus.x - cactus.size * 0.22, cactus.y - cactus.size, cactus.size * 0.44, cactus.size * 2, 4);
      context.fill();
      roundRect(context, cactus.x - cactus.size * 0.8, cactus.y - cactus.size * 0.45, cactus.size * 0.4, cactus.size * 0.22, 3);
      context.fill();
      roundRect(context, cactus.x + cactus.size * 0.4, cactus.y - cactus.size * 0.7, cactus.size * 0.4, cactus.size * 0.22, 3);
      context.fill();
    }
    for (const tyre of decor.tyres) {
      if (tyre.x < x0 - 30 || tyre.x > x1 + 30 || tyre.y < y0 - 30 || tyre.y > y1 + 30) continue;
      context.fillStyle = PALETTE.tyre;
      for (const [ox, oy] of [[-12, -8], [12, -8], [0, 10]]) {
        context.beginPath();
        context.arc(tyre.x + ox, tyre.y + oy, 9, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#3a3d44';
        context.beginPath();
        context.arc(tyre.x + ox, tyre.y + oy, 4, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = PALETTE.tyre;
      }
    }
  }

  function tracePath(points) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i].x, points[i].y);
    context.closePath();
  }

  function drawTrack() {
    const samples = TRACK.samples;
    // Light border, then asphalt, then the dashed centre line.
    tracePath(samples);
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = TRACK.halfWidth * 2 + 8;
    context.lineJoin = 'round';
    context.stroke();
    tracePath(samples);
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK.halfWidth * 2;
    context.stroke();
    tracePath(samples);
    context.strokeStyle = PALETTE.centreLine;
    context.lineWidth = 3;
    context.setLineDash([20, 26]);
    context.globalAlpha = 0.75;
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
    // Red and white curbs along both edges, one segment per stretch of samples.
    for (const side of [-1, 1]) {
      for (let i = 0; i < TRACK.count; i += 14) {
        const a = samples[i];
        const b = samples[(i + 14) % TRACK.count];
        const nx = -Math.sin(a.angle) * side;
        const ny = Math.cos(a.angle) * side;
        const nx2 = -Math.sin(b.angle) * side;
        const ny2 = Math.cos(b.angle) * side;
        context.strokeStyle = (i / 14) % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
        context.lineWidth = 7;
        context.beginPath();
        context.moveTo(a.x + nx * (TRACK.halfWidth + 1), a.y + ny * (TRACK.halfWidth + 1));
        context.lineTo(b.x + nx2 * (TRACK.halfWidth + 1), b.y + ny2 * (TRACK.halfWidth + 1));
        context.stroke();
      }
    }
    // Boost pads: glowing chevrons on the straights.
    for (const pad of TRACK.boosts) {
      const s = samples[pad.index];
      context.save();
      context.translate(s.x, s.y);
      context.rotate(s.angle);
      context.fillStyle = PALETTE.boost;
      context.globalAlpha = 0.28;
      context.fillRect(-34, -TRACK.halfWidth + 6, 68, (TRACK.halfWidth - 6) * 2);
      context.globalAlpha = 1;
      context.fillStyle = PALETTE.boost;
      for (let k = -1; k <= 1; k += 1) {
        context.beginPath();
        context.moveTo(k * 22 - 8, -26);
        context.lineTo(k * 22 + 8, 0);
        context.lineTo(k * 22 - 8, 26);
        context.lineTo(k * 22 - 16, 0);
        context.closePath();
        context.fill();
      }
      context.restore();
    }
    // The start/finish line: a checkered band across the asphalt.
    const s0 = samples[TRACK.startIndex];
    context.save();
    context.translate(s0.x, s0.y);
    context.rotate(s0.angle);
    const cols = 8;
    const rows = 2;
    const cw = (TRACK.halfWidth * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        context.fillStyle = (r + c) % 2 === 0 ? '#111111' : PALETTE.startLine;
        context.fillRect(-14 + r * 14, -TRACK.halfWidth + c * cw, 14, cw);
      }
    }
    context.restore();
  }

  function drawParticles(particles) {
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      context.globalAlpha = a * 0.7;
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawCar(car) {
    context.save();
    context.translate(car.x, car.y);
    // Soft shadow, offset down and right.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(3, 5, CAR.length / 2 + 2, CAR.width / 2 + 2, car.angle, 0, Math.PI * 2);
    context.fill();
    context.rotate(car.angle);
    const blink = car.isPlayer && car.boost > 0;
    if (blink) {
      context.fillStyle = PALETTE.boost;
      context.beginPath();
      context.moveTo(-CAR.length / 2 - 14, -7);
      context.lineTo(-CAR.length / 2 - 2, 0);
      context.lineTo(-CAR.length / 2 - 14, 7);
      context.closePath();
      context.fill();
    }
    // Wheels.
    context.fillStyle = '#141519';
    for (const [wx, wy] of [[-14, -13], [14, -13], [-14, 13], [14, 13]]) {
      roundRect(context, wx - 7, wy - 4, 14, 8, 2);
      context.fill();
    }
    // Body.
    context.fillStyle = car.color;
    roundRect(context, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    context.fill();
    context.strokeStyle = shade(car.color, -70);
    context.lineWidth = 2;
    roundRect(context, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    context.stroke();
    // Nose and tail wing.
    context.fillStyle = shade(car.color, 26);
    context.beginPath();
    context.moveTo(CAR.length / 2 - 6, -CAR.width / 2 + 3);
    context.lineTo(CAR.length / 2 + 2, 0);
    context.lineTo(CAR.length / 2 - 6, CAR.width / 2 - 3);
    context.closePath();
    context.fill();
    context.fillStyle = '#1b1d22';
    context.fillRect(-CAR.length / 2 - 3, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Cockpit and racing stripe.
    context.fillStyle = '#20242c';
    roundRect(context, -4, -8, 12, 16, 5);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.85)';
    context.fillRect(-CAR.length / 2 + 4, -2, CAR.length - 12, 4);
    // Headlights.
    context.fillStyle = '#fff6c9';
    context.beginPath();
    context.arc(CAR.length / 2 - 1, -7, 2.5, 0, Math.PI * 2);
    context.arc(CAR.length / 2 - 1, 7, 2.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
    // The player's marker, so the eye finds its car at once.
    if (car.isPlayer) {
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(car.x, car.y - 34);
      context.lineTo(car.x - 8, car.y - 46);
      context.lineTo(car.x + 8, car.y - 46);
      context.closePath();
      context.fill();
    }
  }

  function drawHud(state, screen, position) {
    const player = state.cars[0];
    const lap = Math.min(player.lap, LAPS);
    // Top bar: lap, race time, position.
    context.fillStyle = 'rgba(20,16,12,0.82)';
    roundRect(context, 16, 14, 240, 54, 10);
    context.fill();
    textPlain('LAP', 34, 34, 15, PALETTE.muted);
    text(`${lap}/${LAPS}`, 34, 60, 26, PALETTE.text);
    textPlain('BEST', 150, 34, 15, PALETTE.muted);
    text(formatMs(player.bestLap), 150, 60, 22, PALETTE.gold);
    context.fillStyle = 'rgba(20,16,12,0.82)';
    roundRect(context, FIELD.width / 2 - 110, 14, 220, 54, 10);
    context.fill();
    textPlain('TIME', FIELD.width / 2, 34, 15, PALETTE.muted, 'center');
    text(formatMs(state.raceMs), FIELD.width / 2, 60, 26, PALETTE.text, 'center');
    context.fillStyle = 'rgba(20,16,12,0.82)';
    roundRect(context, FIELD.width - 256, 14, 240, 54, 10);
    context.fill();
    textPlain('POSITION', FIELD.width - 238, 34, 15, PALETTE.muted);
    text(`${position}/4`, FIELD.width - 238, 60, 26, position === 1 ? PALETTE.gold : PALETTE.text);
    // Speed, bottom left, with a boost bar when the pad is live.
    const kmh = Math.round(Math.abs(player.speed) * KMH);
    const speedText = String(kmh);
    context.fillStyle = 'rgba(20,16,12,0.82)';
    roundRect(context, 16, FIELD.height - 84, 46 + speedText.length * 38 + 84, 68, 10);
    context.fill();
    text(speedText, 30, FIELD.height - 30, 64, PALETTE.text);
    textPlain('km/h', 30 + speedText.length * 38 + 12, FIELD.height - 30, 20, PALETTE.muted);
    if (player.boost > 0) {
      context.fillStyle = PALETTE.boost;
      const w = 180 * (player.boost / 0.9);
      roundRect(context, 30, FIELD.height - 102, w, 10, 5);
      context.fill();
      text('BOOST', 30, FIELD.height - 110, 18, PALETTE.boost);
    }
    if (player.offTrack && screen === SCREEN_PLAY) {
      text('OFF TRACK', FIELD.width / 2, 108, 22, PALETTE.danger, 'center');
    }
    if (player.wrongWay && screen === SCREEN_PLAY) {
      text('⚠ WRONG WAY', FIELD.width / 2, 140, 26, PALETTE.danger, 'center');
    }
    drawMinimap(state, position);
  }

  function drawMinimap(state, position) {
    const mw = 216;
    const mh = 122;
    const mx = FIELD.width - mw - 16;
    const my = FIELD.height - mh - 16;
    context.fillStyle = 'rgba(20,16,12,0.82)';
    roundRect(context, mx, my, mw, mh, 10);
    context.fill();
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const scale = Math.min((mw - 24) / spanX, (mh - 24) / spanY);
    const ox = mx + (mw - spanX * scale) / 2;
    const oy = my + (mh - spanY * scale) / 2;
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = 5;
    context.beginPath();
    TRACK.samples.forEach((s, i) => {
      const x = ox + (s.x - minX) * scale;
      const y = oy + (s.y - minY) * scale;
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
    context.stroke();
    const s0 = TRACK.samples[TRACK.startIndex];
    context.fillStyle = PALETTE.gold;
    context.fillRect(ox + (s0.x - minX) * scale - 2, oy + (s0.y - minY) * scale - 2, 4, 4);
    for (const car of state.cars) {
      const x = ox + (car.x - minX) * scale;
      const y = oy + (car.y - minY) * scale;
      context.fillStyle = car.color;
      context.beginPath();
      context.arc(x, y, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
      context.fill();
      if (car.isPlayer) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, 7, 0, Math.PI * 2);
        context.stroke();
      }
    }
    void position;
  }

  function drawWorld(state, screen) {
    // Follow camera: the player centred, looking a little way up the road.
    const player = state.cars[0];
    const zoom = Math.min(FIELD.width / 1080, FIELD.height / 640);
    const look = 90;
    const camX = player.x + Math.cos(player.angle) * look;
    const camY = player.y + Math.sin(player.angle) * look;
    const scale = view.scale * zoom;
    const tx = (view.cw / 2 - camX * scale) * view.dpr;
    const ty = (view.ch / 2 - camY * scale) * view.dpr;
    context.setTransform(scale * view.dpr, 0, 0, scale * view.dpr, tx, ty);
    const x0 = camX - view.cw / 2 / scale;
    const y0 = camY - view.ch / 2 / scale;
    const x1 = camX + view.cw / 2 / scale;
    const y1 = camY + view.ch / 2 / scale;
    drawDecor(state.decor, { x0, y0, x1, y1 });
    drawTrack();
    drawParticles(state.particles);
    for (const car of state.cars) {
      if (!car.isPlayer) drawCar(car);
    }
    drawCar(player);
    // Back to screen space for the HUD and panels.
    context.setTransform(view.scale * view.dpr, 0, 0, view.scale * view.dpr, view.x * view.dpr, view.y * view.dpr);
  }

  function drawTitle(state, bestMs) {
    buttons = {};
    const lines = [
      'Three laps around the Dustline Circuit.',
      'Beat VEX, JUNO and ORIN to the line.',
      '↑ / W accelerate · ↓ / S brake and reverse',
      '← → steer · Space handbrake to drift',
      'Drag left or right of your car to steer.',
      'Cyan chevrons are boost pads. Sand slows you down.',
      'Pass every checkpoint or the lap will not count.',
    ];
    const panelH = 118 + lines.length * 30 + 40 + 84;
    const y = (FIELD.height - panelH) / 2;
    panel(320, y, 640, panelH, 'DUSTLINE DASH', lines, '', PALETTE.gold);
    textPlain('Best race', FIELD.width / 2, y + 118 + lines.length * 30 + 6, 18, PALETTE.muted, 'center');
    text(formatMs(bestMs), FIELD.width / 2, y + 118 + lines.length * 30 + 32, 24, PALETTE.gold, 'center');
    const bw = 260;
    const bh = 52;
    const bx = FIELD.width / 2 - bw / 2;
    const by = y + panelH - 76;
    context.fillStyle = PALETTE.gold;
    roundRect(context, bx, by, bw, bh, 12);
    context.fill();
    text('START RACE', FIELD.width / 2, by + 35, 24, '#241a08', 'center');
    buttons.start = { x: bx, y: by, w: bw, h: bh };
    textPlain('Enter or click to start · P pause · M mute', FIELD.width / 2, y + panelH + 34, 17, PALETTE.text, 'center');
  }

  function drawPaused() {
    buttons = {};
    panel(340, 230, 600, 220, 'PAUSED', ['The dust will wait for you.'], 'P or click to resume · R to restart');
    buttons.resume = { x: 340, y: 230, w: 600, h: 220 };
  }

  function drawOver(state, order, bestMs) {
    buttons = {};
    const player = state.cars[0];
    const pos = order.indexOf(player) + 1;
    const title = pos === 1 ? 'YOU WIN THE DUSTLINE!' : `FINISHED P${pos}`;
    const lines = order.map((car, i) => {
      const time = car.finished ? formatMs(car.finishMs) : `LAP ${Math.min(car.lap, LAPS)}`;
      const best = car.bestLap ? ` · best ${formatMs(car.bestLap)}` : '';
      return `${i + 1}. ${car.name} — ${time}${best}`;
    });
    lines.push('');
    lines.push(`Your best lap ${formatMs(player.bestLap)} · all-time best ${formatMs(bestMs)}`);
    const panelH = 118 + lines.length * 30 + 84;
    const y = (FIELD.height - panelH) / 2;
    panel(300, y, 680, panelH, title, lines, 'R or click to race again');
    buttons.restart = { x: 300, y, w: 680, h: panelH };
  }

  function drawCountdown(state) {
    const n = state.countdownStep;
    if (n >= 1 && n <= 3) {
      text(String(n), FIELD.width / 2, FIELD.height / 2 - 40, 110, n === 1 ? PALETTE.danger : PALETTE.gold, 'center', 'middle');
      textPlain('GET READY', FIELD.width / 2, FIELD.height / 2 + 60, 24, PALETTE.text, 'center');
    }
    for (let i = 0; i < 3; i += 1) {
      context.fillStyle = i < 3 - n ? PALETTE.danger : '#4a4238';
      context.beginPath();
      context.arc(FIELD.width / 2 - 44 + i * 44, 96, 13, 0, Math.PI * 2);
      context.fill();
    }
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, bestMs, order, position) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawWorld(state, screen);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, bestMs);
      return;
    }
    drawHud(state, screen, position);
    if (state.phase === 'countdown' && screen === SCREEN_PLAY) drawCountdown(state);
    if (state.message && screen === SCREEN_PLAY) {
      text(state.message, FIELD.width / 2, FIELD.height / 2 - 120, 54, PALETTE.gold, 'center', 'middle');
    }
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawOver(state, order, bestMs);
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** The buttons the last frame painted, in 1280x720 logical coordinates. */
    get buttons() {
      return buttons;
    },
    /** A click in client pixels, converted to the same logical coordinates. */
    toLogical(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left - view.x) / view.scale,
        y: (clientY - rect.top - view.y) / view.scale,
      };
    },
  };
}
