import { SoundEngine } from './audio.js';
import { PendantPhysics } from './physics.js';
import { LightingRenderer } from './renderer.js';
import { AuthController } from './auth.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const bgCanvas = document.getElementById('bg-canvas');
const fgCanvas = document.getElementById('fg-canvas');
const authPortal = document.getElementById('auth-portal');
const wallSwitch = document.getElementById('wall-switch');
const audioToggle = document.getElementById('audio-toggle');

const audio = new SoundEngine();
const physics = new PendantPhysics(window.innerWidth, window.innerHeight);
const renderer = new LightingRenderer(bgCanvas, fgCanvas);

const state = {
  isOn: false,
  heat: 0,
  ambient: 0,
  surgeTimer: 0,
  brownoutTimer: 0,
  focusBoost: 0,
  celebrationBoost: 0,
  inputFocused: false,
  flipProgress: 0,      // 0 = front, 1 = back
  targetFlip: 0,
};

function updateStageClearance() {
  const restBulbBottom = 4 + physics.cordLength + 125 * physics.scale;
  const clearance = Math.round(restBulbBottom + 18);
  document.documentElement.style.setProperty('--stage-top', `${clearance}px`);
}

function setLightState(nextOn, source = 'switch') {
  if (state.isOn === nextOn) return;
  state.isOn = nextOn;

  audio.playSwitchToggle(nextOn);
  document.body.dataset.lit = String(nextOn);
  wallSwitch.setAttribute('aria-pressed', String(nextOn));

  if (nextOn) {
    state.surgeTimer = 0.28;
    authPortal.removeAttribute('inert');
    authPortal.setAttribute('aria-hidden', 'false');
  } else {
    state.surgeTimer = 0;
    state.celebrationBoost = 0;
    if (authPortal.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    authPortal.setAttribute('aria-hidden', 'true');
    authPortal.inert = true;
  }

  if (source === 'wall' || source === 'keyboard' || source === 'extinguish') {
    physics.triggerScriptedPull();
  }
}

function toggleLight(source = 'switch') {
  setLightState(!state.isOn, source);
}

physics.onToggleRequest = (source) => {
  toggleLight(source);
};
physics.onBeadTick = (intensity) => {
  audio.playBeadTick(intensity);
};

new AuthController({
  audio,
  onBrownout: () => {
    if (!state.isOn) return;
    state.brownoutTimer = 0.34;
    audio.playBrownout();
    physics.nudgeBulb((Math.random() - 0.5) * 1.4, 0.7);
  },
  onSuccess: () => {
    state.celebrationBoost = 0.22;
    audio.playSuccessChime();
    physics.nudgeBulb(1.8, 0.4);
  },
  onFocusChange: (focused) => {
    state.inputFocused = focused;
  },
  onExtinguish: () => {
    setLightState(false, 'extinguish');
  },
  onFlip: (side) => {
    state.targetFlip = side === 'back' ? 1 : 0;
    // Gentle air-current sway on the foreground bulb when the 3D circle spins
    physics.nudgeBulb(side === 'back' ? 2.4 : -2.4, -0.3);
  },
});

wallSwitch.addEventListener('click', () => {
  audio.unlock();
  toggleLight('wall');
});

audioToggle.addEventListener('click', () => {
  const nextMuted = !audio.isMuted();
  audio.setMuted(nextMuted);
  audioToggle.setAttribute('aria-pressed', String(nextMuted));
  audioToggle.setAttribute('aria-label', nextMuted ? 'Unmute sound effects' : 'Mute sound effects');
  if (!nextMuted) {
    audio.unlock();
    audio.playUiTick(1.1);
  }
});

// Pointer interaction for foreground bulb, cord, and pull-chain
window.addEventListener('pointerdown', (e) => {
  audio.unlock();

  if (e.target.closest('.hud-plate')) return;
  if (e.target.closest('input, button, a')) return;

  const hit = physics.hitTest(e.clientX, e.clientY);
  if (!hit && e.target.closest('.circle-stage')) return;

  const captured = physics.onPointerDown(e.clientX, e.clientY);
  if (captured) {
    document.body.style.cursor = 'grabbing';
  }
});

window.addEventListener('pointermove', (e) => {
  physics.onPointerMove(e.clientX, e.clientY);
  if (physics.dragMode) {
    document.body.style.cursor = 'grabbing';
  } else if (physics.hoverTarget && !e.target.closest('.hud-plate, input, button')) {
    document.body.style.cursor = 'grab';
  } else {
    document.body.style.cursor = '';
  }
});

window.addEventListener('pointerup', (e) => {
  physics.onPointerUp(e.clientX, e.clientY);
  document.body.style.cursor = physics.hoverTarget ? 'grab' : '';
});

window.addEventListener('pointercancel', (e) => {
  physics.onPointerUp(e.clientX, e.clientY);
  document.body.style.cursor = '';
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && state.isOn) {
    e.preventDefault();
    setLightState(false, 'keyboard');
    return;
  }

  if (e.target.closest('input, textarea, select, button')) return;

  if (e.code === 'Space' || e.key === 'l' || e.key === 'L') {
    e.preventDefault();
    audio.unlock();
    toggleLight('keyboard');
  }
});

let lastViewportWidth = window.innerWidth;

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isMobileKeyboard =
    w === lastViewportWidth &&
    document.activeElement &&
    document.activeElement.tagName === 'INPUT';
  lastViewportWidth = w;

  renderer.resize(w, h);
  if (!isMobileKeyboard) {
    physics.resize(w, h);
    updateStageClearance();
  }
});

updateStageClearance();

let lastTime = performance.now();

function frame(now) {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = clamp(rawDt, 0.001, 0.032);
  const timeSeconds = now / 1000;

  physics.step(dt, timeSeconds);
  renderer.stepMotes(dt, timeSeconds);

  // Track 3D flip progress smoothly for wall shadow perspective narrowing
  state.flipProgress = lerp(state.flipProgress, state.targetFlip, 1 - Math.exp(-7 * dt));

  const targetFocus = state.isOn && state.inputFocused ? 0.08 : 0;
  state.focusBoost = lerp(state.focusBoost, targetFocus, 1 - Math.exp(-8 * dt));
  state.celebrationBoost = Math.max(0, state.celebrationBoost - dt * 0.24);

  let brownoutDip = 0;
  if (state.brownoutTimer > 0) {
    state.brownoutTimer = Math.max(0, state.brownoutTimer - dt);
    const p = 1 - state.brownoutTimer / 0.34;
    const flicker = Math.sin(p * Math.PI * 3.5);
    brownoutDip = Math.max(0, flicker) * 0.44 * (1 - p * 0.5);
  }

  let ignitionFlicker = 1;
  if (state.surgeTimer > 0) {
    state.surgeTimer = Math.max(0, state.surgeTimer - dt);
    const p = 1 - state.surgeTimer / 0.28;
    ignitionFlicker = 0.72 + Math.sin(p * Math.PI * 2.5) * 0.24 + p * 0.28;
  }

  if (state.isOn) {
    const targetHeat = clamp(
      (0.94 + state.focusBoost + state.celebrationBoost - brownoutDip) * ignitionFlicker,
      0.18,
      1.22
    );
    const attack = state.heat < targetHeat ? 13 : 9;
    state.heat = lerp(state.heat, targetHeat, 1 - Math.exp(-attack * dt));

    const targetAmbient = clamp(
      (0.92 + state.focusBoost * 0.65 + state.celebrationBoost * 0.65 - brownoutDip * 0.8) *
        clamp(ignitionFlicker, 0.65, 1.08),
      0.14,
      1.0
    );
    state.ambient = lerp(state.ambient, targetAmbient, 1 - Math.exp(-11 * dt));
  } else {
    state.heat = state.heat * Math.pow(0.03, dt);
    if (state.heat < 0.004) state.heat = 0;

    state.ambient = state.ambient * Math.pow(0.008, dt);
    if (state.ambient < 0.003) state.ambient = 0;
  }

  const filament = physics.getFilamentCenter();
  const rect = authPortal.getBoundingClientRect();
  const rootStyle = document.documentElement.style;

  const localBulbXFront = filament.x - rect.left;
  const localBulbXBack = rect.width - localBulbXFront;
  const localBulbY = filament.y - rect.top;

  rootStyle.setProperty('--light', state.ambient.toFixed(4));
  rootStyle.setProperty('--bulb-x-front', `${localBulbXFront.toFixed(1)}px`);
  rootStyle.setProperty('--bulb-x-back', `${localBulbXBack.toFixed(1)}px`);
  rootStyle.setProperty('--bulb-y', `${localBulbY.toFixed(1)}px`);

  const discFlipCos = Math.abs(Math.cos(state.flipProgress * Math.PI));

  renderer.render(
    physics,
    {
      heat: state.heat,
      ambient: state.ambient,
      isOn: state.isOn,
      discFlipCos,
      discBounds: {
        cx: rect.left + rect.width * 0.5,
        cy: rect.top + rect.height * 0.5,
        radius: rect.width * 0.5,
      },
    },
    timeSeconds
  );

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
