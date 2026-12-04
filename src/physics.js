/**
 * Verlet rope & rigid-pendant physics engine for the hanging Edison bulb,
 * braided textile cord, and interactive beaded brass pull-chain.
 */

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function makeNode(x, y, pinned = false) {
  return { x, y, oldX: x, oldY: y, pinned };
}

export class PendantPhysics {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.cordCount = 8;
    this.chainCount = 12;

    this.cordNodes = [];
    this.bulbNode = makeNode(0, 0);
    this.chainNodes = [];

    this.scale = 1;
    this.cordLength = 82;
    this.bulbOffsetDist = 66;
    this.chainStep = 8.4;
    this.pullThreshold = 29;

    // Interactive state
    this.dragMode = null; // 'bulb' | 'chain' | null
    this.pointer = { x: 0, y: 0, prevX: 0, prevY: 0, down: false, startX: 0, startY: 0 };
    this.latchFired = false;
    this.pullStretch = 0;
    this.lastBeadStep = 0;
    this.hoverTarget = null; // 'bulb' | 'chain' | null

    // Scripted yank animation when user clicks rather than drags
    this.yankTimer = 0;
    this.yankPendingToggle = false;
    this.yankToggled = false;

    this.onToggleRequest = null;
    this.onBeadTick = null;

    this._initGeometry(width, height, true);
  }

  resize(width, height) {
    const prevAnchorX = this.cordNodes[0] ? this.cordNodes[0].x : width * 0.5;
    this._initGeometry(width, height, false);
    const dx = width * 0.5 - prevAnchorX;
    for (const n of this.cordNodes) {
      n.x += dx;
      n.oldX += dx;
    }
    this.bulbNode.x += dx;
    this.bulbNode.oldX += dx;
    for (const n of this.chainNodes) {
      n.x += dx;
      n.oldX += dx;
    }
  }

  _initGeometry(width, height, resetPositions) {
    this.width = width;
    this.height = height;
    this.scale = clamp(Math.min(width / 440, height / 740), 0.68, 1.15);
    this.cordLength = clamp(height * 0.068, 28, 72);
    this.bulbOffsetDist = 66 * this.scale;
    this.chainStep = 8.4 * this.scale;
    this.pullThreshold = 28 * this.scale;

    const anchorX = width * 0.5;
    const anchorY = 4;

    if (resetPositions || this.cordNodes.length === 0) {
      this.cordNodes = [];
      const step = this.cordLength / (this.cordCount - 1);
      for (let i = 0; i < this.cordCount; i++) {
        this.cordNodes.push(makeNode(anchorX, anchorY + i * step, i === 0));
      }
      const socketTop = this.cordNodes[this.cordCount - 1];
      this.bulbNode = makeNode(socketTop.x, socketTop.y + this.bulbOffsetDist);

      const nozzle = this.getNozzlePosition();
      this.chainNodes = [];
      for (let i = 0; i < this.chainCount; i++) {
        this.chainNodes.push(
          makeNode(nozzle.x, nozzle.y + i * this.chainStep, i === 0)
        );
      }
    } else {
      this.cordNodes[0].x = anchorX;
      this.cordNodes[0].y = anchorY;
      this.cordNodes[0].oldX = anchorX;
      this.cordNodes[0].oldY = anchorY;
    }
  }

  getSocketTop() {
    return this.cordNodes[this.cordNodes.length - 1];
  }

  getBulbAngle() {
    const top = this.getSocketTop();
    return Math.atan2(this.bulbNode.x - top.x, this.bulbNode.y - top.y);
  }

  getFilamentCenter() {
    const top = this.getSocketTop();
    const angle = this.getBulbAngle();
    const dist = 74 * this.scale;
    return {
      x: top.x + Math.sin(angle) * dist,
      y: top.y + Math.cos(angle) * dist,
    };
  }

  getNozzlePosition() {
    const top = this.getSocketTop();
    const angle = this.getBulbAngle();
    const localX = 22 * this.scale;
    const localY = 23 * this.scale;
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    return {
      x: top.x + localX * cos - localY * sin,
      y: top.y + localX * sin + localY * cos,
    };
  }

  getAcornPosition() {
    return this.chainNodes[this.chainNodes.length - 1];
  }

  hitTest(x, y) {
    const isNarrow = this.width <= 540;
    const acornRadius = Math.max(28 * this.scale, isNarrow ? 30 : 24);
    const chainRadius = Math.max(19 * this.scale, isNarrow ? 22 : 16);
    const bulbRadius = Math.max(40 * this.scale, isNarrow ? 42 : 34);

    // Check pull-chain beads + generous acorn grip first
    const acorn = this.getAcornPosition();
    if (Math.hypot(x - acorn.x, y - acorn.y) <= acornRadius) {
      return 'chain';
    }
    for (let i = 2; i < this.chainNodes.length; i++) {
      const n = this.chainNodes[i];
      if (Math.hypot(x - n.x, y - n.y) <= chainRadius) {
        return 'chain';
      }
    }

    // Check bulb + socket hit region
    const fil = this.getFilamentCenter();
    if (Math.hypot(x - fil.x, y - fil.y) <= bulbRadius) {
      return 'bulb';
    }
    const top = this.getSocketTop();
    if (Math.hypot(x - top.x, y - (top.y + 20 * this.scale)) <= Math.max(26 * this.scale, 24)) {
      return 'bulb';
    }

    return null;
  }

  triggerScriptedPull() {
    if (this.dragMode === 'chain') return;
    this.yankTimer = 0.26;
    this.yankPendingToggle = true;
    this.yankToggled = false;
  }

  nudgeBulb(vx = 2.6, vy = 0.5) {
    this.bulbNode.oldX -= vx;
    this.bulbNode.oldY -= vy;
  }

  onPointerDown(x, y) {
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.prevX = x;
    this.pointer.prevY = y;
    this.pointer.startX = x;
    this.pointer.startY = y;
    this.pointer.down = true;

    const target = this.hitTest(x, y);
    if (!target) return null;

    this.dragMode = target;
    this.latchFired = false;
    this.pullStretch = 0;
    this.lastBeadStep = 0;
    return target;
  }

  onPointerMove(x, y) {
    this.pointer.prevX = this.pointer.x;
    this.pointer.prevY = this.pointer.y;
    this.pointer.x = x;
    this.pointer.y = y;

    if (!this.dragMode) {
      this.hoverTarget = this.hitTest(x, y);

      // Gentle aerodynamic breeze when moving cursor swiftly near the bulb or chain
      const vx = clamp(x - this.pointer.prevX, -24, 24);
      const vy = clamp(y - this.pointer.prevY, -24, 24);
      const speed = Math.hypot(vx, vy);
      if (speed > 1.5) {
        const fil = this.getFilamentCenter();
        const dBulb = Math.hypot(x - fil.x, y - fil.y);
        if (dBulb < 105 * this.scale) {
          const factor = (1 - dBulb / (105 * this.scale)) * 0.055;
          this.bulbNode.oldX -= vx * factor;
          this.bulbNode.oldY -= vy * factor * 0.3;
        }
        const acorn = this.getAcornPosition();
        const dChain = Math.hypot(x - acorn.x, y - acorn.y);
        if (dChain < 75 * this.scale) {
          const factor = (1 - dChain / (75 * this.scale)) * 0.14;
          acorn.oldX -= vx * factor;
        }
      }
    }
  }

  onPointerUp(x, y) {
    if (!this.pointer.down) return;
    this.pointer.down = false;

    const moved = Math.hypot(x - this.pointer.startX, y - this.pointer.startY);
    const mode = this.dragMode;
    this.dragMode = null;

    if (mode === 'chain') {
      if (!this.latchFired && moved < 11) {
        this.triggerScriptedPull();
      }
      // Subtle upward snap recoil on chain release
      const acorn = this.getAcornPosition();
      acorn.oldY += 2.2;
    } else if (mode === 'bulb') {
      if (moved < 10) {
        this.nudgeBulb((Math.random() - 0.5) * 3.5, 1.4);
        if (this.onToggleRequest) this.onToggleRequest('bulb-click');
      }
    }

    this.pullStretch = 0;
    this.latchFired = false;
  }

  step(dtSeconds, timeSeconds) {
    const dt = clamp(dtSeconds, 0.001, 0.028);
    const dtRatio = dt / (1 / 60);
    const gravity = 0.48 * dtRatio * dtRatio;
    const damping = Math.pow(0.986, dtRatio);

    // Subtle organic studio draft
    const ambientWind =
      Math.sin(timeSeconds * 0.85) * 0.008 +
      Math.sin(timeSeconds * 2.1 + 1.3) * 0.004;

    // 1. Integrate cord nodes
    for (let i = 1; i < this.cordNodes.length; i++) {
      const n = this.cordNodes[i];
      const vx = (n.x - n.oldX) * damping;
      const vy = (n.y - n.oldY) * damping;
      n.oldX = n.x;
      n.oldY = n.y;
      n.x += vx + ambientWind * 0.4;
      n.y += vy + gravity;
    }

    // 2. Integrate heavy bulb center-of-mass node
    {
      const b = this.bulbNode;
      const bulbDamp = Math.pow(0.991, dtRatio);
      const vx = (b.x - b.oldX) * bulbDamp;
      const vy = (b.y - b.oldY) * bulbDamp;
      b.oldX = b.x;
      b.oldY = b.y;
      b.x += vx + ambientWind * 0.85;
      b.y += vy + gravity * 1.15;

      // Mild restoring torque so bulb aligns toward downward plumb when undisturbed
      const top = this.getSocketTop();
      b.x += (top.x - b.x) * 0.012 * dtRatio;
    }

    // Apply direct bulb dragging if active
    if (this.dragMode === 'bulb') {
      const anchor = this.cordNodes[0];
      const maxReach = this.cordLength + this.bulbOffsetDist + 16;
      let tx = this.pointer.x;
      let ty = Math.max(anchor.y + 42, this.pointer.y);
      const dx = tx - anchor.x;
      const dy = ty - anchor.y;
      const dist = Math.hypot(dx, dy);
      if (dist > maxReach) {
        tx = anchor.x + (dx / dist) * maxReach;
        ty = anchor.y + (dy / dist) * maxReach;
      }
      this.bulbNode.x += (tx - this.bulbNode.x) * 0.48;
      this.bulbNode.y += (ty - this.bulbNode.y) * 0.48;
      this.bulbNode.oldX = this.bulbNode.x - (this.bulbNode.x - this.bulbNode.oldX) * 0.45;
      this.bulbNode.oldY = this.bulbNode.y - (this.bulbNode.y - this.bulbNode.oldY) * 0.45;
    }

    // 3. Solve cord + rigid bulb constraints
    const cordStep = this.cordLength / (this.cordCount - 1);
    const iterations = 12;
    for (let iter = 0; iter < iterations; iter++) {
      this.cordNodes[0].x = this.width * 0.5;
      this.cordNodes[0].y = 4;

      for (let i = 0; i < this.cordNodes.length - 1; i++) {
        const a = this.cordNodes[i];
        const b = this.cordNodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const diff = (d - cordStep) / d;
        if (a.pinned) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          a.x += dx * diff * 0.5;
          a.y += dy * diff * 0.5;
          b.x -= dx * diff * 0.5;
          b.y -= dy * diff * 0.5;
        }
      }

      // Connect socketTop -> bulbNode (heavy mass ratio)
      const top = this.getSocketTop();
      const dxB = this.bulbNode.x - top.x;
      const dyB = this.bulbNode.y - top.y;
      const dB = Math.hypot(dxB, dyB) || 0.0001;
      const diffB = (dB - this.bulbOffsetDist) / dB;
      top.x += dxB * diffB * 0.25;
      top.y += dyB * diffB * 0.25;
      this.bulbNode.x -= dxB * diffB * 0.75;
      this.bulbNode.y -= dyB * diffB * 0.75;
    }

    // 4. Integrate pull-chain beads
    const nozzle = this.getNozzlePosition();
    this.chainNodes[0].x = nozzle.x;
    this.chainNodes[0].y = nozzle.y;
    this.chainNodes[0].oldX = nozzle.x;
    this.chainNodes[0].oldY = nozzle.y;

    for (let i = 1; i < this.chainNodes.length; i++) {
      const n = this.chainNodes[i];
      const chainDamp = Math.pow(0.972, dtRatio);
      const vx = (n.x - n.oldX) * chainDamp;
      const vy = (n.y - n.oldY) * chainDamp;
      n.oldX = n.x;
      n.oldY = n.y;
      n.x += vx + ambientWind * 0.55;
      n.y += vy + gravity * 0.92;
    }

    // Scripted yank animation (click-to-pull)
    const acorn = this.getAcornPosition();
    const restLength = this.chainStep * (this.chainCount - 1);
    let activeStep = this.chainStep;

    if (this.yankTimer > 0) {
      this.yankTimer = Math.max(0, this.yankTimer - dt);
      const progress = 1 - this.yankTimer / 0.26;
      const pullPulse = Math.sin(progress * Math.PI);
      const extraY = pullPulse * (this.pullThreshold + 6 * this.scale);
      acorn.y = nozzle.y + restLength + extraY;
      acorn.x += (nozzle.x - acorn.x) * 0.22;
      activeStep = (restLength + extraY) / (this.chainCount - 1);
      this.pullStretch = extraY;

      if (this.yankPendingToggle && !this.yankToggled && progress >= 0.45) {
        this.yankToggled = true;
        this.yankPendingToggle = false;
        this.bulbNode.oldY -= 1.8; // tiny socket recoil
        if (this.onToggleRequest) this.onToggleRequest('pull-click');
      }
    } else if (this.dragMode === 'chain') {
      const maxStretch = this.pullThreshold + 24 * this.scale;
      const rawDy = Math.max(0, this.pointer.y - nozzle.y);
      const totalDist = Math.hypot(this.pointer.x - nozzle.x, rawDy);
      const clampedDist = clamp(totalDist, restLength * 0.55, restLength + maxStretch);
      const stretch = Math.max(0, clampedDist - restLength);
      this.pullStretch = stretch;

      // Spring-resisted target position
      const dirX = (this.pointer.x - nozzle.x) / (totalDist || 1);
      const dirY = rawDy / (totalDist || 1);
      const targetX = nozzle.x + dirX * clampedDist * 0.65;
      const targetY = nozzle.y + Math.max(restLength * 0.5, dirY * clampedDist);

      acorn.x += (targetX - acorn.x) * 0.58;
      acorn.y += (targetY - acorn.y) * 0.58;
      activeStep = Math.max(this.chainStep, clampedDist / (this.chainCount - 1));

      // Subtle downward tug transferred to the socket!
      const top = this.getSocketTop();
      top.y += stretch * 0.025;
      this.bulbNode.y += stretch * 0.022;

      // Bead notch ticks as you pull
      const beadStep = Math.floor(stretch / (7.5 * this.scale));
      if (beadStep !== this.lastBeadStep && stretch > 3) {
        this.lastBeadStep = beadStep;
        if (this.onBeadTick) this.onBeadTick(clamp(stretch / this.pullThreshold, 0.2, 1));
      }

      // Snap latch when dragged past threshold
      if (!this.latchFired && stretch >= this.pullThreshold) {
        this.latchFired = true;
        this.bulbNode.oldY -= 2.4;
        if (this.onToggleRequest) this.onToggleRequest('pull-drag');
      }
    } else {
      this.pullStretch *= 0.8;
    }

    // 5. Solve pull-chain constraints
    for (let iter = 0; iter < 10; iter++) {
      this.chainNodes[0].x = nozzle.x;
      this.chainNodes[0].y = nozzle.y;

      for (let i = 0; i < this.chainNodes.length - 1; i++) {
        const a = this.chainNodes[i];
        const b = this.chainNodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const diff = (d - activeStep) / d;
        if (a.pinned) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else if (i === this.chainNodes.length - 2 && this.dragMode === 'chain') {
          a.x += dx * diff * 0.72;
          a.y += dy * diff * 0.72;
          b.x -= dx * diff * 0.28;
          b.y -= dy * diff * 0.28;
        } else {
          a.x += dx * diff * 0.5;
          a.y += dy * diff * 0.5;
          b.x -= dx * diff * 0.5;
          b.y -= dy * diff * 0.5;
        }
      }
    }
  }
}
