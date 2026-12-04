/**
 * High-DPI Canvas lighting and foreground Edison hardware renderer.
 * Layering:
 *   - Background Canvas (z=1): dark studio void, radially masked plaster wall,
 *     socket upward shadow occlusion, wall illumination pool behind the 3D disc,
 *     and dynamic elliptical wall shadow cast by the 3D circular portal.
 *   - Foreground Canvas (z=30): ceiling canopy, braided cord, knurled brass socket,
 *     beaded pull-chain with phosphor acorn, luminous front-lit ST64 Edison bulb,
 *     forward volumetric spotlight cone, lens flare bloom, and floating golden motes.
 */

function drawRoundRect(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function filamentColor(heat) {
  const h = clamp(heat, 0, 1.25);
  if (h <= 0.01) {
    return { r: 44, g: 38, b: 35 };
  }
  let r, g, b;
  if (h < 0.32) {
    const t = h / 0.32;
    r = lerp(65, 255, t);
    g = lerp(30, 88, t);
    b = lerp(24, 18, t);
  } else if (h < 0.72) {
    const t = (h - 0.32) / 0.4;
    r = 255;
    g = lerp(88, 198, t);
    b = lerp(18, 92, t);
  } else {
    const t = clamp((h - 0.72) / 0.42, 0, 1);
    r = 255;
    g = lerp(198, 248, t);
    b = lerp(92, 218, t);
  }
  return {
    r: Math.round(r),
    g: Math.round(g),
    b: Math.round(b),
  };
}

export class LightingRenderer {
  constructor(bgCanvas, fgCanvas) {
    this.bgCanvas = bgCanvas;
    this.fgCanvas = fgCanvas;
    this.bgCtx = bgCanvas.getContext('2d');
    this.fgCtx = fgCanvas.getContext('2d');

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.motes = [];
    this.stars = [];
    this.wallPatternCanvas = this._createStudioTexture();
    this._initMotes();
    this._initStars();
    this.resize(this.width, this.height);
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    for (const canvas of [this.bgCanvas, this.fgCanvas]) {
      canvas.width = Math.round(width * this.dpr);
      canvas.height = Math.round(height * this.dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }

    if (this.motes.length === 0) {
      this._initMotes();
    }
  }

  _createStudioTexture() {
    const tile = document.createElement('canvas');
    tile.width = 240;
    tile.height = 240;
    const ctx = tile.getContext('2d');

    // Deep midnight slate-indigo base
    ctx.fillStyle = '#070e20';
    ctx.fillRect(0, 0, 240, 240);

    const img = ctx.getImageData(0, 0, 240, 240);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 14;
      d[i] = clamp(8 + n * 0.65, 2, 22);
      d[i + 1] = clamp(15 + n * 0.85, 4, 34);
      d[i + 2] = clamp(34 + n * 1.1, 12, 62);
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    ctx.strokeStyle = 'rgba(148, 190, 255, 0.036)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let p = 0; p < 240; p += 60) {
      ctx.moveTo(p + 0.5, 0);
      ctx.lineTo(p + 0.5, 240);
      ctx.moveTo(0, p + 0.5);
      ctx.lineTo(240, p + 0.5);
    }
    ctx.stroke();

    return tile;
  }

  _initStars() {
    this.stars = [];
    for (let i = 0; i < 84; i++) {
      this.stars.push({
        nx: Math.random(),
        ny: Math.random(),
        r: 0.55 + Math.random() * 1.15,
        phase: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random() * 1.5,
        hue: Math.random() > 0.25 ? '200, 222, 255' : '255, 228, 184',
      });
    }
  }

  _initMotes() {
    this.motes = [];
    for (let i = 0; i < 64; i++) {
      this.motes.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 0.75 + Math.random() * 1.9,
        vx: (Math.random() - 0.5) * 9,
        vy: -4 - Math.random() * 10,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.4,
      });
    }
  }

  stepMotes(dt, timeSeconds) {
    for (const m of this.motes) {
      m.x += (m.vx + Math.sin(timeSeconds * m.speed + m.phase) * 7) * dt;
      m.y += m.vy * dt;

      if (m.y < -16) {
        m.y = this.height + 12;
        m.x = Math.random() * this.width;
      }
      if (m.x < -16) m.x = this.width + 14;
      if (m.x > this.width + 16) m.x = -14;
    }
  }

  render(physics, lightState, timeSeconds) {
    const {
      heat,
      ambient,
      isOn,
      discBounds,
      discFlipCos,
    } = lightState;

    const filament = physics.getFilamentCenter();
    const bulbAngle = physics.getBulbAngle();

    this._renderBackground(filament, bulbAngle, heat, ambient, discBounds, discFlipCos, timeSeconds);
    this._renderForeground(physics, filament, bulbAngle, heat, ambient, isOn, timeSeconds);
  }

  _renderBackground(filament, bulbAngle, heat, ambient, discBounds, discFlipCos, timeSeconds) {
    const ctx = this.bgCtx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Deep nocturnal Midnight gradient void
    const midnightBase = ctx.createRadialGradient(
      w * 0.5,
      h * 0.38,
      20,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.85
    );
    midnightBase.addColorStop(0, lerpColor('#040917', '#0c1a3c', ambient * 0.85));
    midnightBase.addColorStop(0.55, lerpColor('#030612', '#07112a', ambient * 0.85));
    midnightBase.addColorStop(1, '#020309');
    ctx.fillStyle = midnightBase;
    ctx.fillRect(0, 0, w, h);

    // Subtle midnight starlight shimmer in the deep sky periphery
    for (const star of this.stars) {
      const sx = star.nx * w;
      const sy = star.ny * h;
      const dist = Math.hypot(sx - filament.x, sy - filament.y);
      const glareSuppress = ambient > 0.05 ? clamp(dist / (Math.min(w, h) * 0.6), 0.15, 1) : 0.72;
      const twinkle = 0.45 + 0.55 * Math.sin(timeSeconds * star.speed + star.phase);
      const alpha = (0.09 + ambient * 0.24) * twinkle * glareSuppress;
      if (alpha <= 0.015) continue;
      ctx.fillStyle = `rgba(${star.hue}, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (ambient > 0.004) {
      // 2. Subtle midnight-indigo drafting wall texture behind the 3D disc
      ctx.save();
      const pattern = ctx.createPattern(this.wallPatternCanvas, 'repeat');
      ctx.globalAlpha = clamp(ambient * 0.84, 0, 0.84);
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, w, h);
      }

      // Midnight radial falloff keeping corners deep cobalt-navy
      ctx.globalAlpha = 1;
      const wallCenterY = discBounds ? discBounds.cy : filament.y + 220;
      const wallCenterX = lerp(filament.x, discBounds ? discBounds.cx : filament.x, 0.45);
      const revealRadius = Math.max(w, h) * (0.32 + ambient * 0.55);

      const shroud = ctx.createRadialGradient(
        wallCenterX,
        wallCenterY,
        30,
        wallCenterX,
        wallCenterY + 30,
        revealRadius
      );
      shroud.addColorStop(0, 'rgba(6, 12, 28, 0.05)');
      shroud.addColorStop(0.42, 'rgba(5, 10, 25, 0.36)');
      shroud.addColorStop(0.8, 'rgba(3, 6, 17, 0.84)');
      shroud.addColorStop(1, 'rgba(2, 4, 11, 0.97)');
      ctx.fillStyle = shroud;
      ctx.fillRect(0, 0, w, h);

      // Luminous Midnight-Indigo atmospheric bloom + Warm Tungsten wall wash
      ctx.globalCompositeOperation = 'lighter';
      const indigoAura = ctx.createRadialGradient(
        w * 0.5,
        h * 0.52,
        40,
        w * 0.5,
        h * 0.52,
        Math.max(w, h) * 0.72
      );
      indigoAura.addColorStop(0, `rgba(42, 82, 168, ${0.18 * ambient})`);
      indigoAura.addColorStop(0.5, `rgba(22, 48, 115, ${0.11 * ambient})`);
      indigoAura.addColorStop(1, 'rgba(4, 8, 24, 0)');
      ctx.fillStyle = indigoAura;
      ctx.fillRect(0, 0, w, h);

      const wallWash = ctx.createRadialGradient(
        wallCenterX,
        wallCenterY,
        24,
        wallCenterX,
        wallCenterY,
        Math.max(w, h) * 0.54
      );
      const col = filamentColor(heat);
      wallWash.addColorStop(0, `rgba(42, 164, 180, ${0.2 * ambient})`);
      wallWash.addColorStop(0.32, `rgba(${col.r}, ${Math.round(col.g * 0.86)}, ${Math.round(col.b * 0.62)}, ${0.12 * ambient})`);
      wallWash.addColorStop(0.65, `rgba(26, 98, 128, ${0.07 * ambient})`);
      wallWash.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = wallWash;
      ctx.fillRect(0, 0, w, h);

      // Subtle floor horizon reflection beneath the spotlight
      const floorX = clamp(filament.x + Math.sin(bulbAngle * 0.9) * h * 0.38, w * 0.15, w * 0.85);
      const floorGrad = ctx.createRadialGradient(
        floorX,
        h * 0.98,
        10,
        floorX,
        h * 0.98,
        Math.min(w * 0.5, 440)
      );
      floorGrad.addColorStop(0, `rgba(255, 186, 94, ${0.095 * ambient})`);
      floorGrad.addColorStop(0.5, `rgba(74, 116, 206, ${0.045 * ambient})`);
      floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, h * 0.65, w, h * 0.35);
      ctx.restore();

      // 3. Upward socket shadow occlusion in Midnight navy-black
      const ceilingShade = ctx.createLinearGradient(0, 0, 0, filament.y + 24);
      ceilingShade.addColorStop(0, 'rgba(2, 4, 12, 0.92)');
      ceilingShade.addColorStop(0.65, 'rgba(4, 7, 20, 0.54)');
      ceilingShade.addColorStop(1, 'rgba(4, 7, 20, 0)');
      ctx.fillStyle = ceilingShade;
      ctx.fillRect(0, 0, w, filament.y + 24);

      // 4. Directional wall shadow cast behind the 3D circular portal
      if (discBounds && discBounds.radius > 0) {
        const dx = discBounds.cx - filament.x;
        const dy = discBounds.cy - filament.y;
        const shadowX = discBounds.cx + clamp(dx * 0.24, -68, 68);
        const shadowY = discBounds.cy + clamp(dy * 0.14, 18, 54);
        const rx = discBounds.radius * Math.max(0.16, discFlipCos) * 1.08;
        const ry = discBounds.radius * 1.06;

        ctx.save();
        ctx.translate(shadowX, shadowY);
        ctx.scale(rx, ry);
        const discShadow = ctx.createRadialGradient(0, 0, 0.48, 0, 0, 1.15);
        discShadow.addColorStop(0, `rgba(1, 3, 10, ${0.88 * ambient})`);
        discShadow.addColorStop(0.7, `rgba(2, 5, 14, ${0.48 * ambient})`);
        discShadow.addColorStop(1, 'rgba(2, 5, 14, 0)');
        ctx.fillStyle = discShadow;
        ctx.beginPath();
        ctx.arc(0, 0, 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Midnight outer vignette
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.46,
      Math.min(w, h) * 0.26,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.88
    );
    vig.addColorStop(0, 'rgba(2, 4, 12, 0)');
    vig.addColorStop(1, `rgba(1, 2, 8, ${lerp(0.86, 0.55, ambient)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  _renderForeground(physics, filament, bulbAngle, heat, ambient, isOn, timeSeconds) {
    const ctx = this.fgCtx;
    const w = this.width;
    const h = this.height;
    const s = physics.scale;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 1. Subtle nocturnal rim cue around unlit bulb in total darkness
    if (ambient < 0.25) {
      const darkRim = ctx.createRadialGradient(
        filament.x,
        filament.y,
        6,
        filament.x,
        filament.y,
        150 * s
      );
      const fade = 1 - ambient * 4;
      darkRim.addColorStop(0, `rgba(128, 148, 182, ${0.065 * fade})`);
      darkRim.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = darkRim;
      ctx.beginPath();
      ctx.arc(filament.x, filament.y, 150 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. FOREGROUND Volumetric Spotlight Veil projecting downward in front of the 3D circle
    if (ambient > 0.01) {
      this._renderForegroundVolumetricRays(ctx, filament, bulbAngle, ambient, h, w);
    }

    // 3. Illuminated golden dust motes drifting in the foreground air
    if (ambient > 0.03) {
      this._renderMotes(ctx, filament, bulbAngle, ambient, timeSeconds);
    }

    // 4. Ceiling canopy & braided textile cord
    this._renderCanopy(ctx, w * 0.5, s, ambient);
    this._renderBraidedCord(ctx, physics.cordNodes, s, ambient);

    // 5. Beaded brass pull-chain + luminous phosphor acorn
    this._renderPullChain(ctx, physics, s, ambient, isOn, timeSeconds);

    // 6. Front-lit Brass Socket & ST64 Edison Glass Bulb
    const top = physics.getSocketTop();
    ctx.save();
    ctx.translate(top.x, top.y);
    ctx.rotate(-bulbAngle);

    this._renderBrassSocket(ctx, s, heat, ambient, physics.hoverTarget === 'bulb');
    this._renderEdisonBulb(ctx, s, heat, physics.hoverTarget === 'bulb', timeSeconds);

    ctx.restore();

    // 7. Foreground filament bloom + subtle horizontal lens flare
    if (heat > 0.02) {
      this._renderForegroundBloom(ctx, filament, s, heat);
    }

    ctx.restore();
  }

  _renderForegroundVolumetricRays(ctx, filament, bulbAngle, ambient, h, w) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const beamLength = Math.max(h * 0.92, 680);
    const beamSpread = Math.min(w * 0.64, 510) * (0.72 + ambient * 0.3);

    ctx.translate(filament.x, filament.y);
    ctx.rotate(-bulbAngle * 0.92);

    // Soft forward atmospheric cone veil sweeping over the top & face of the 3D circle
    const coneGrad = ctx.createLinearGradient(0, -4, 0, beamLength);
    coneGrad.addColorStop(0, `rgba(255, 206, 122, ${0.18 * ambient})`);
    coneGrad.addColorStop(0.22, `rgba(255, 166, 68, ${0.095 * ambient})`);
    coneGrad.addColorStop(0.58, `rgba(232, 132, 44, ${0.038 * ambient})`);
    coneGrad.addColorStop(1, 'rgba(180, 80, 20, 0)');

    ctx.beginPath();
    ctx.moveTo(-24, -4);
    ctx.lineTo(24, -4);
    ctx.lineTo(beamSpread, beamLength);
    ctx.lineTo(-beamSpread, beamLength);
    ctx.closePath();
    ctx.fillStyle = coneGrad;
    ctx.fill();

    // Narrow core god-ray shaft
    const innerSpread = beamSpread * 0.42;
    const innerGrad = ctx.createLinearGradient(0, 0, 0, beamLength * 0.72);
    innerGrad.addColorStop(0, `rgba(255, 240, 198, ${0.15 * ambient})`);
    innerGrad.addColorStop(0.32, `rgba(255, 192, 92, ${0.06 * ambient})`);
    innerGrad.addColorStop(1, 'rgba(255, 150, 50, 0)');

    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(12, 0);
    ctx.lineTo(innerSpread, beamLength * 0.72);
    ctx.lineTo(-innerSpread, beamLength * 0.72);
    ctx.closePath();
    ctx.fillStyle = innerGrad;
    ctx.fill();

    ctx.restore();
  }

  _renderMotes(ctx, filament, bulbAngle, ambient, timeSeconds) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cos = Math.cos(bulbAngle);
    const sin = Math.sin(bulbAngle);

    for (const m of this.motes) {
      const dx = m.x - filament.x;
      const dy = m.y - filament.y;
      if (dy < -40) continue;

      const localX = dx * cos - dy * sin;
      const localY = dx * sin + dy * cos;
      const coneHalfWidth = 58 + Math.max(0, localY) * 0.66;
      const radialFactor = 1 - Math.abs(localX) / coneHalfWidth;
      if (radialFactor <= 0) continue;

      const distFactor = clamp(1 - Math.hypot(dx, dy) / (this.height * 0.92), 0.08, 1);
      const twinkle = 0.55 + 0.45 * Math.sin(timeSeconds * m.speed * 2.2 + m.phase);
      const alpha = clamp(radialFactor * distFactor * twinkle * ambient * 0.68, 0, 0.76);
      if (alpha <= 0.01) continue;

      ctx.fillStyle = `rgba(255, 226, 158, ${alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderCanopy(ctx, cx, s, ambient) {
    ctx.save();
    const w = 52 * s;
    const h = 11 * s;
    const grad = ctx.createLinearGradient(cx - w * 0.5, 0, cx + w * 0.5, 0);
    grad.addColorStop(0, '#141009');
    grad.addColorStop(0.28, lerpColor('#382b16', '#725627', ambient * 0.8));
    grad.addColorStop(0.5, lerpColor('#4d3b1e', '#b08942', ambient * 0.8));
    grad.addColorStop(0.8, lerpColor('#291f10', '#543f1c', ambient * 0.8));
    grad.addColorStop(1, '#100c07');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.5, 0);
    ctx.lineTo(cx + w * 0.5, 0);
    ctx.quadraticCurveTo(cx + w * 0.36, h, cx + 8 * s, h);
    ctx.lineTo(cx - 8 * s, h);
    ctx.quadraticCurveTo(cx - w * 0.36, h, cx - w * 0.5, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = lerpColor('#352815', '#967232', ambient * 0.8);
    ctx.fillRect(cx - 6 * s, h - 1, 12 * s, 5 * s);
    ctx.restore();
  }

  _renderBraidedCord(ctx, nodes, s, ambient) {
    if (nodes.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawPolyline = () => {
      ctx.beginPath();
      ctx.moveTo(nodes[0].x, nodes[0].y);
      for (let i = 1; i < nodes.length - 1; i++) {
        const xc = (nodes[i].x + nodes[i + 1].x) * 0.5;
        const yc = (nodes[i].y + nodes[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(nodes[i].x, nodes[i].y, xc, yc);
      }
      const last = nodes[nodes.length - 1];
      ctx.lineTo(last.x, last.y);
    };

    ctx.strokeStyle = '#14110f';
    ctx.lineWidth = 5.4 * s;
    drawPolyline();
    ctx.stroke();

    const top = nodes[0];
    const bot = nodes[nodes.length - 1];
    const cordGrad = ctx.createLinearGradient(top.x, top.y, bot.x, bot.y);
    cordGrad.addColorStop(0, lerpColor('#24201c', '#3b3127', ambient));
    cordGrad.addColorStop(0.65, lerpColor('#28231e', '#5a4632', ambient));
    cordGrad.addColorStop(1, lerpColor('#2d2721', '#a07442', ambient));

    ctx.strokeStyle = cordGrad;
    ctx.lineWidth = 3.3 * s;
    drawPolyline();
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 210, 145, ${0.06 + ambient * 0.16})`;
    ctx.lineWidth = 1.2 * s;
    ctx.setLineDash([2.2 * s, 3.2 * s]);
    drawPolyline();
    ctx.stroke();

    ctx.restore();
  }

  _renderPullChain(ctx, physics, s, ambient, isOn, timeSeconds) {
    const nodes = physics.chainNodes;
    if (nodes.length < 2) return;
    const isHover = physics.hoverTarget === 'chain' || physics.dragMode === 'chain';

    ctx.save();

    ctx.strokeStyle = lerpColor('#4c3d26', '#9e7e46', ambient * 0.9);
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (let i = 1; i < nodes.length; i++) {
      ctx.lineTo(nodes[i].x, nodes[i].y);
    }
    ctx.stroke();

    for (let i = 1; i < nodes.length - 1; i++) {
      const n = nodes[i];
      const r = 2.45 * s;
      const beadGrad = ctx.createRadialGradient(
        n.x - r * 0.35,
        n.y - r * 0.35,
        0.2,
        n.x,
        n.y,
        r
      );
      beadGrad.addColorStop(0, lerpColor('#8a7248', '#ffe4a8', Math.max(ambient, isHover ? 0.55 : 0.15)));
      beadGrad.addColorStop(0.55, lerpColor('#524022', '#b38942', ambient));
      beadGrad.addColorStop(1, '#1a1309');

      ctx.fillStyle = beadGrad;
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const prev = nodes[nodes.length - 2];
    const tip = nodes[nodes.length - 1];
    const chainAngle = Math.atan2(tip.x - prev.x, tip.y - prev.y);

    ctx.save();
    ctx.translate(tip.x, tip.y);
    ctx.rotate(-chainAngle);

    ctx.fillStyle = lerpColor('#634e2a', '#d7b068', ambient);
    ctx.beginPath();
    ctx.arc(0, -6.5 * s, 2.3 * s, 0, Math.PI * 2);
    ctx.fill();

    const acornGrad = ctx.createLinearGradient(-6 * s, 0, 6 * s, 0);
    acornGrad.addColorStop(0, '#241a0d');
    acornGrad.addColorStop(0.32, lerpColor('#7b6136', '#f2cf84', Math.max(ambient, isHover ? 0.45 : 0)));
    acornGrad.addColorStop(0.68, lerpColor('#513e1f', '#b4873e', ambient));
    acornGrad.addColorStop(1, '#171007');

    ctx.fillStyle = acornGrad;
    ctx.beginPath();
    ctx.moveTo(-4.6 * s, -4.5 * s);
    ctx.lineTo(4.6 * s, -4.5 * s);
    ctx.quadraticCurveTo(6.2 * s, 2.5 * s, 3.2 * s, 8.2 * s);
    ctx.quadraticCurveTo(0, 11.4 * s, 0, 11.4 * s);
    ctx.quadraticCurveTo(0, 11.4 * s, -3.2 * s, 8.2 * s);
    ctx.quadraticCurveTo(-6.2 * s, 2.5 * s, -4.6 * s, -4.5 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = lerpColor('#3f3018', '#987132', ambient);
    ctx.fillRect(-5.1 * s, -5.2 * s, 10.2 * s, 3.2 * s);

    const pulse = 0.65 + 0.35 * Math.sin(timeSeconds * 2.5);
    const dotAlpha = isOn ? 0.38 : 0.74 * pulse + (isHover ? 0.26 : 0);

    if (!isOn || isHover) {
      const halo = ctx.createRadialGradient(0, 11.2 * s, 0.5, 0, 11.2 * s, 16 * s);
      halo.addColorStop(0, `rgba(255, 200, 104, ${0.5 * pulse})`);
      halo.addColorStop(0.5, `rgba(240, 165, 65, ${0.14 * pulse})`);
      halo.addColorStop(1, 'rgba(240, 165, 65, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 11.2 * s, 16 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = `rgba(255, 224, 150, ${clamp(dotAlpha, 0, 1)})`;
    ctx.beginPath();
    ctx.arc(0, 11.2 * s, 2.1 * s, 0, Math.PI * 2);
    ctx.fill();

    if (isHover) {
      ctx.strokeStyle = `rgba(255, 214, 138, ${0.42 + 0.18 * pulse})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 3 * s, 13.5 * s, 0, Math.PI * 2);
      ctx.stroke();

      if (physics.dragMode !== 'chain') {
        const dropY = 19 * s + Math.sin(timeSeconds * 4.5) * 2 * s;
        ctx.strokeStyle = `rgba(255, 224, 155, ${0.55 + 0.2 * pulse})`;
        ctx.lineWidth = 1.4 * s;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-4 * s, dropY);
        ctx.lineTo(0, dropY + 4 * s);
        ctx.lineTo(4 * s, dropY);
        ctx.stroke();
      }
    }

    ctx.restore();
    ctx.restore();
  }

  _renderBrassSocket(ctx, s, heat, ambient, isHover) {
    const lit = clamp(Math.max(ambient * 0.85, heat * 0.95), 0, 1);

    const makeBrassGrad = (halfW) => {
      const g = ctx.createLinearGradient(-halfW, 0, halfW, 0);
      g.addColorStop(0, '#181209');
      g.addColorStop(0.24, lerpColor('#4d3b1e', '#c69a4a', lit));
      g.addColorStop(0.46, lerpColor('#70562c', '#ffe6a6', lit));
      g.addColorStop(0.76, lerpColor('#3c2d15', '#8f6a2b', lit));
      g.addColorStop(1, '#120d06');
      return g;
    };

    ctx.fillStyle = makeBrassGrad(6.8 * s);
    ctx.beginPath();
    drawRoundRect(ctx, -6.8 * s, -2 * s, 13.6 * s, 10 * s, 2.2 * s);
    ctx.fill();

    ctx.fillStyle = makeBrassGrad(16.5 * s);
    ctx.beginPath();
    ctx.moveTo(-8 * s, 7 * s);
    ctx.lineTo(8 * s, 7 * s);
    ctx.quadraticCurveTo(16.5 * s, 9 * s, 16.5 * s, 15 * s);
    ctx.lineTo(-16.5 * s, 15 * s);
    ctx.quadraticCurveTo(-16.5 * s, 9 * s, -8 * s, 7 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = makeBrassGrad(16.8 * s);
    ctx.fillRect(-16.8 * s, 14.5 * s, 33.6 * s, 17 * s);

    ctx.strokeStyle = `rgba(18, 12, 5, ${0.42 - lit * 0.12})`;
    ctx.lineWidth = 1.1 * s;
    for (let x = -14 * s; x <= 14 * s; x += 2.8 * s) {
      ctx.beginPath();
      ctx.moveTo(x, 15.5 * s);
      ctx.lineTo(x, 22.5 * s);
      ctx.stroke();
    }

    ctx.fillStyle = lerpColor('#22190c', '#6c4f20', lit);
    ctx.fillRect(-17.6 * s, 22.8 * s, 35.2 * s, 2.2 * s);
    ctx.fillStyle = makeBrassGrad(18 * s);
    ctx.beginPath();
    drawRoundRect(ctx, -17.8 * s, 30.5 * s, 35.6 * s, 7 * s, 2.2 * s);
    ctx.fill();

    // Side brass pull-chain bell nozzle
    ctx.fillStyle = makeBrassGrad(23.5 * s);
    ctx.beginPath();
    ctx.moveTo(16.5 * s, 20 * s);
    ctx.lineTo(23.2 * s, 21.5 * s);
    ctx.lineTo(24.2 * s, 25.5 * s);
    ctx.lineTo(16.5 * s, 26 * s);
    ctx.closePath();
    ctx.fill();

    // Warm upward tungsten bounce lighting the underside of the brass collar
    if (heat > 0.04) {
      const bounceGrad = ctx.createLinearGradient(0, 38 * s, 0, 22 * s);
      bounceGrad.addColorStop(0, `rgba(255, 216, 134, ${clamp(heat * 0.72, 0, 0.75)})`);
      bounceGrad.addColorStop(1, 'rgba(255, 180, 80, 0)');
      ctx.fillStyle = bounceGrad;
      ctx.fillRect(-17 * s, 24 * s, 34 * s, 14 * s);
    }

    if (isHover) {
      ctx.strokeStyle = 'rgba(255, 212, 132, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-18.5 * s, 7 * s, 37 * s, 31 * s);
    }
  }

  _traceBulbEnvelope(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(-14.2 * s, 37.5 * s);
    ctx.bezierCurveTo(-15.5 * s, 50 * s, -30.5 * s, 60 * s, -30.5 * s, 82 * s);
    ctx.bezierCurveTo(-30.5 * s, 105 * s, -15 * s, 119 * s, -2.5 * s, 120.5 * s);
    ctx.quadraticCurveTo(0, 125.5 * s, 2.5 * s, 120.5 * s);
    ctx.bezierCurveTo(15 * s, 119 * s, 30.5 * s, 105 * s, 30.5 * s, 82 * s);
    ctx.bezierCurveTo(30.5 * s, 60 * s, 15.5 * s, 50 * s, 14.2 * s, 37.5 * s);
    ctx.closePath();
  }

  _renderEdisonBulb(ctx, s, heat, isHover, timeSeconds) {
    const col = filamentColor(heat);

    // 1. Rich foreground translucent glass volume (self-luminous when ON, tinted glass when OFF)
    this._traceBulbEnvelope(ctx, s);
    if (heat > 0.02) {
      const innerGrad = ctx.createRadialGradient(0, 76 * s, 2 * s, 0, 80 * s, 38 * s);
      innerGrad.addColorStop(0, `rgba(255, 250, 224, ${clamp(heat * 0.72, 0, 0.78)})`);
      innerGrad.addColorStop(0.36, `rgba(${col.r}, ${col.g}, ${col.b}, ${clamp(heat * 0.56, 0, 0.62)})`);
      innerGrad.addColorStop(0.75, `rgba(255, 162, 54, ${clamp(heat * 0.28, 0, 0.34)})`);
      innerGrad.addColorStop(1, `rgba(255, 200, 110, ${clamp(heat * 0.14, 0, 0.18)})`);
      ctx.fillStyle = innerGrad;
    } else {
      const darkGlass = ctx.createRadialGradient(-8 * s, 68 * s, 4 * s, 0, 78 * s, 34 * s);
      darkGlass.addColorStop(0, 'rgba(130, 152, 185, 0.09)');
      darkGlass.addColorStop(0.7, 'rgba(38, 44, 58, 0.12)');
      darkGlass.addColorStop(1, 'rgba(14, 16, 22, 0.22)');
      ctx.fillStyle = darkGlass;
    }
    ctx.fill();

    // 2. Internal glass arbor & support wires
    ctx.save();
    ctx.strokeStyle = heat > 0.08
      ? `rgba(255, 232, 188, ${0.28 + heat * 0.35})`
      : 'rgba(135, 152, 178, 0.26)';
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(0, 38 * s);
    ctx.lineTo(0, 68 * s);
    ctx.stroke();

    ctx.fillStyle = heat > 0.08
      ? `rgba(255, 215, 155, ${0.3 + heat * 0.35})`
      : 'rgba(115, 130, 152, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 68 * s, 3.8 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = heat > 0.08
      ? `rgba(255, 220, 166, ${0.36 + heat * 0.38})`
      : 'rgba(110, 120, 136, 0.36)';
    ctx.lineWidth = 0.85 * s;
    const anchorsTop = [
      [-12 * s, 57 * s],
      [-6 * s, 55 * s],
      [6 * s, 55 * s],
      [12 * s, 57 * s],
    ];
    const anchorsBot = [
      [-14.5 * s, 91 * s],
      [-5 * s, 94 * s],
      [5 * s, 94 * s],
      [14.5 * s, 91 * s],
    ];
    ctx.beginPath();
    for (const [ax, ay] of anchorsTop) {
      ctx.moveTo(0, 50 * s);
      ctx.lineTo(ax, ay);
    }
    for (const [bx, by] of anchorsBot) {
      ctx.moveTo(0, 72 * s);
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
    ctx.restore();

    // 3. Squirrel-cage Tungsten Filament
    const traceFilament = () => {
      ctx.beginPath();
      ctx.moveTo(-4 * s, 68 * s);
      ctx.lineTo(-14.5 * s, 91 * s);
      ctx.lineTo(-12 * s, 57 * s);
      ctx.lineTo(-5 * s, 94 * s);
      ctx.lineTo(-6 * s, 55 * s);
      ctx.lineTo(0, 95 * s);
      ctx.lineTo(6 * s, 55 * s);
      ctx.lineTo(5 * s, 94 * s);
      ctx.lineTo(12 * s, 57 * s);
      ctx.lineTo(14.5 * s, 91 * s);
      ctx.lineTo(4 * s, 68 * s);
    };

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (heat > 0.015) {
      const shimmer = 1 + Math.sin(timeSeconds * 34) * 0.02;
      ctx.globalCompositeOperation = 'lighter';

      ctx.strokeStyle = `rgba(${col.r}, ${Math.round(col.g * 0.72)}, ${Math.round(col.b * 0.35)}, ${clamp(heat * 0.48, 0, 0.56)})`;
      ctx.lineWidth = (8.5 + heat * 4.5) * s * shimmer;
      traceFilament();
      ctx.stroke();

      ctx.strokeStyle = `rgba(${col.r}, ${col.g}, ${col.b}, ${clamp(heat * 0.9, 0, 0.98)})`;
      ctx.lineWidth = 3.4 * s;
      traceFilament();
      ctx.stroke();

      const coreMix = clamp((heat - 0.32) / 0.68, 0, 1);
      ctx.strokeStyle = `rgb(255, ${Math.round(lerp(col.g, 253, coreMix))}, ${Math.round(lerp(col.b, 240, coreMix))})`;
      ctx.lineWidth = 1.6 * s;
      traceFilament();
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#3e3836';
      ctx.lineWidth = 1.25 * s;
      traceFilament();
      ctx.stroke();
    }
    ctx.restore();

    // 4. Glass Envelope Rim, Caustic Bottom Bounce & Specular Highlights
    ctx.save();
    this._traceBulbEnvelope(ctx, s);
    ctx.strokeStyle = heat > 0.08
      ? `rgba(255, 232, 182, ${0.42 + heat * 0.42})`
      : isHover
        ? 'rgba(220, 200, 165, 0.36)'
        : 'rgba(155, 178, 212, 0.24)';
    ctx.lineWidth = 1.45 * s;
    ctx.stroke();

    // Curved glass reflection streak on left belly
    ctx.strokeStyle = heat > 0.08
      ? `rgba(255, 248, 228, ${0.38 + heat * 0.3})`
      : 'rgba(190, 212, 244, 0.22)';
    ctx.lineWidth = 2.5 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-13.5 * s, 54 * s);
    ctx.bezierCurveTo(-24 * s, 66 * s, -25.5 * s, 84 * s, -17.5 * s, 101 * s);
    ctx.stroke();

    // Secondary glint on right shoulder
    ctx.strokeStyle = heat > 0.08
      ? `rgba(255, 232, 180, ${0.24 + heat * 0.2})`
      : 'rgba(175, 198, 232, 0.14)';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(18 * s, 62 * s);
    ctx.quadraticCurveTo(24.5 * s, 74 * s, 22 * s, 88 * s);
    ctx.stroke();

    // Warm caustic arc on the bottom glass dome when glowing
    if (heat > 0.08) {
      ctx.strokeStyle = `rgba(255, 234, 186, ${clamp(heat * 0.42, 0, 0.45)})`;
      ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.moveTo(-14 * s, 111 * s);
      ctx.quadraticCurveTo(0, 120 * s, 14 * s, 111 * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderForegroundBloom(ctx, filament, s, heat) {
    const col = filamentColor(heat);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Forward radial filament bloom
    const radius = (118 + heat * 105) * s;
    const bloom = ctx.createRadialGradient(
      filament.x,
      filament.y,
      2,
      filament.x,
      filament.y,
      radius
    );
    bloom.addColorStop(0, `rgba(255, 248, 224, ${clamp(heat * 0.46, 0, 0.52)})`);
    bloom.addColorStop(0.2, `rgba(${col.r}, ${col.g}, ${col.b}, ${clamp(heat * 0.34, 0, 0.4)})`);
    bloom.addColorStop(0.54, `rgba(255, 152, 48, ${clamp(heat * 0.12, 0, 0.15)})`);
    bloom.addColorStop(1, 'rgba(255, 120, 20, 0)');

    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(filament.x, filament.y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Delicate horizontal tungsten lens flare in foreground
    const flareHalfW = 78 * s * clamp(heat, 0.3, 1.1);
    const flareGrad = ctx.createLinearGradient(
      filament.x - flareHalfW,
      filament.y,
      filament.x + flareHalfW,
      filament.y
    );
    flareGrad.addColorStop(0, 'rgba(255, 200, 110, 0)');
    flareGrad.addColorStop(0.38, `rgba(255, 224, 155, ${0.08 * heat})`);
    flareGrad.addColorStop(0.5, `rgba(255, 248, 226, ${0.22 * heat})`);
    flareGrad.addColorStop(0.62, `rgba(255, 224, 155, ${0.08 * heat})`);
    flareGrad.addColorStop(1, 'rgba(255, 200, 110, 0)');

    ctx.fillStyle = flareGrad;
    ctx.beginPath();
    ctx.ellipse(filament.x, filament.y, flareHalfW, 2.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

function lerpColor(hexA, hexB, t) {
  const f = clamp(t, 0, 1);
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * f);
  const g = Math.round(ag + (bg - ag) * f);
  const bl = Math.round(ab + (bb - ab) * f);
  return `rgb(${r}, ${g}, ${bl})`;
}
