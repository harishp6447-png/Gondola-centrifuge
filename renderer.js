/* High-DPI Canvas 2D Renderer for SHEAVE — Alpine Aerial Tramway & Ore Complex */
(function () {
  const WORLD_RADIUS = 380;
  const SHEAVE_DIST = 42;
  const SHEAVE_RADIUS = 13;

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function drawGear(ctx, x, y, outerR, teeth, toothDepth, angle, fill, rimColor, spokeCount = 5) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    const step = (Math.PI * 2) / teeth;
    for (let i = 0; i < teeth; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 0.22;
      const a2 = a0 + step * 0.52;
      const a3 = a0 + step * 0.74;
      const rIn = outerR - toothDepth;
      if (i === 0) ctx.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      else ctx.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
      ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
      ctx.lineTo(Math.cos(a3) * rIn, Math.sin(a3) * rIn);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner recessed ring
    const hubCut = Math.max(6, outerR - toothDepth - 5);
    ctx.beginPath();
    ctx.arc(0, 0, hubCut, 0, Math.PI * 2);
    ctx.fillStyle = '#1f2831';
    ctx.fill();
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Spokes
    ctx.strokeStyle = fill;
    ctx.lineWidth = Math.max(3, outerR * 0.14);
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * hubCut, Math.sin(a) * hubCut);
      ctx.stroke();
    }

    // Center axle bolt
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, outerR * 0.18), 0, Math.PI * 2);
    ctx.fillStyle = '#d4a23c';
    ctx.fill();
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  class GameRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.scale = 1;
      this.centerX = 0;
      this.centerY = 0;

      this.deckCache = null;
      this.deckCacheKey = '';
      this.backdropCache = null;
      this.backdropCacheKey = '';

      // Pre-seeded drifting clouds
      this.clouds = [
        { x: 0.12, y: 0.14, s: 1.05, spd: 0.008 },
        { x: 0.42, y: 0.09, s: 0.85, spd: 0.006 },
        { x: 0.74, y: 0.17, s: 1.25, spd: 0.0095 },
        { x: 0.91, y: 0.11, s: 0.78, spd: 0.0055 },
        { x: 0.28, y: 0.25, s: 0.92, spd: 0.007 }
      ];

      // Pre-seeded gliding alpine birds
      this.birds = [];
      for (let i = 0; i < 6; i++) {
        this.birds.push({
          x: (i * 0.19) % 1,
          y: 0.11 + (i % 3) * 0.075,
          spd: 0.018 + (i % 4) * 0.006,
          flapSpd: 3.4 + (i % 3) * 0.9,
          phase: i * 1.3,
          size: 0.75 + (i % 3) * 0.25
        });
      }

      // Pre-seeded lightweight falling snowflakes
      this.snowflakes = [];
      for (let i = 0; i < 62; i++) {
        this.snowflakes.push({
          x: Math.random(),
          y: Math.random(),
          r: 1.1 + Math.random() * 2.2,
          vy: 0.022 + Math.random() * 0.036,
          vx: 0.008 + Math.random() * 0.014,
          sway: Math.random() * Math.PI * 2,
          a: 0.35 + Math.random() * 0.5
        });
      }

      // Pre-seeded steam puffs for ore processing stacks
      this.steamSeed = [0, 0.22, 0.44, 0.66, 0.88];
    }

    resize(hudTop = 66, hudBottom = 78) {
      const rect = this.canvas.getBoundingClientRect();
      this.width = Math.max(320, rect.width || window.innerWidth);
      this.height = Math.max(320, rect.height || window.innerHeight);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);

      const isCompact = this.width < 760;
      const topPad = isCompact ? 114 : hudTop;
      const botPad = isCompact ? 76 : hudBottom;
      const availW = this.width - 28;
      const availH = this.height - topPad - botPad;
      const minDim = Math.max(200, Math.min(availW, availH));
      this.scale = minDim / ((WORLD_RADIUS + 26) * 2);
      this.centerX = this.width * 0.5;
      this.centerY = topPad + availH * 0.5;
    }

    screenToWorld(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - this.centerX) / this.scale,
        y: (sy - this.centerY) / this.scale
      };
    }

    ensureBackdropCache(level) {
      const env = (level && level.environment) || {
        id: 'meadow',
        skyStops: ['#3e6f9f', '#6ea1cb', '#b7d4e8', '#e6eef2', '#cad6dc'],
        sun: { x: 0.16, y: 0.16, r: 0.042, core: '#fff9e6', glow: 'rgba(255, 244, 206, 0.52)', rays: true },
        farRange: { rockLight: '#86a4bf', rockDark: '#6988a5', snowLight: '#f4f8fc', snowShadow: '#b8cee2', mistAlpha: 0.44 },
        midRange: { rockLight: '#5d7488', rockDark: '#3d5163', snowLight: '#eef4f9', snowShadow: '#9cb6cc', mistAlpha: 0.34 },
        mistColor: '228, 238, 246',
        slopes: { leftTop: '#3f5f4e', leftBot: '#273c32', leftCap: '#eaf2f8', rightTop: '#385648', rightBot: '#22352c', rightCap: '#dce8f2' },
        pines: ['#264642', '#1f3b38']
      };
      const w = Math.round(this.width);
      const h = Math.round(this.height);
      const key = `${w}x${h}-${env.id}`;
      if (this.backdropCache && this.backdropCacheKey === key) return;

      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const c = off.getContext('2d');

      // 1) Environment-specific high-altitude sky gradient
      const sky = c.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, env.skyStops[0]);
      sky.addColorStop(0.28, env.skyStops[1]);
      sky.addColorStop(0.56, env.skyStops[2]);
      sky.addColorStop(0.78, env.skyStops[3]);
      sky.addColorStop(1, env.skyStops[4]);
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);

      // Subtle starfield for Glacier Twilight
      if (env.sun && env.sun.isMoon) {
        c.fillStyle = 'rgba(220, 246, 255, 0.72)';
        for (let i = 0; i < 42; i++) {
          const sx = ((i * 7919) % 997) / 997 * w;
          const sy = ((i * 3571) % 503) / 503 * h * 0.44;
          const sr = (i % 3 === 0) ? 1.5 : 0.9;
          c.globalAlpha = 0.25 + ((i * 13) % 10) * 0.06;
          c.beginPath();
          c.arc(sx, sy, sr, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
      }

      // Celestial body (sun / overcast sun / moon / volcanic sunset orb)
      const sunX = w * env.sun.x;
      const sunY = h * env.sun.y;
      const sunGlow = c.createRadialGradient(sunX, sunY, 10, sunX, sunY, Math.max(w, h) * 0.36);
      sunGlow.addColorStop(0, env.sun.core);
      sunGlow.addColorStop(0.16, env.sun.glow);
      sunGlow.addColorStop(0.5, 'rgba(255, 238, 198, 0.08)');
      sunGlow.addColorStop(1, 'rgba(255, 238, 198, 0)');
      c.fillStyle = sunGlow;
      c.fillRect(0, 0, w, h);

      c.beginPath();
      c.arc(sunX, sunY, Math.max(18, Math.min(w, h) * env.sun.r), 0, Math.PI * 2);
      c.fillStyle = env.sun.core;
      c.fill();

      // Subtle diagonal sunlit haze rays
      if (env.sun.rays) {
        c.save();
        c.globalCompositeOperation = 'screen';
        for (let i = 0; i < 4; i++) {
          const rg = c.createLinearGradient(sunX, sunY, sunX + w * 0.55, sunY + h * 0.65);
          rg.addColorStop(0, env.id === 'foundry' ? 'rgba(255, 138, 72, 0.14)' : 'rgba(255, 248, 224, 0.09)');
          rg.addColorStop(1, 'rgba(255, 248, 224, 0)');
          c.fillStyle = rg;
          c.beginPath();
          c.moveTo(sunX - 18, sunY);
          c.lineTo(sunX + 26 + i * 24, sunY);
          c.lineTo(w * (0.28 + i * 0.2), h);
          c.lineTo(w * (0.14 + i * 0.18), h);
          c.closePath();
          c.fill();
        }
        c.restore();
      }

      // Helper for faceted snowy alpine peaks (sunlit left face, blue-shadow right face)
      const drawMountainRange = (peaks, baseY, rockLight, rockDark, snowLight, snowShadow, mistAlpha) => {
        // Base silhouette fill
        c.beginPath();
        c.moveTo(0, h);
        peaks.forEach((p, idx) => {
          const px = p.x * w;
          const py = p.y * h;
          if (idx === 0) c.lineTo(0, py + h * 0.05);
          c.lineTo(px, py);
        });
        c.lineTo(w, peaks[peaks.length - 1].y * h + h * 0.06);
        c.lineTo(w, h);
        c.closePath();
        c.fillStyle = rockDark;
        c.fill();

        // Faceted ridges & sunlit snow caps per peak
        for (let i = 1; i < peaks.length - 1; i++) {
          const p = peaks[i];
          if (!p.isPeak) continue;
          const px = p.x * w;
          const py = p.y * h;
          const lx = peaks[i - 1].x * w;
          const ly = peaks[i - 1].y * h;
          const rx = peaks[i + 1].x * w;
          const ry = peaks[i + 1].y * h;
          const ridgeX = px + (rx - lx) * 0.03;

          // Left sunlit slope
          c.beginPath();
          c.moveTo(px, py);
          c.lineTo(lx, ly);
          c.lineTo(ridgeX, baseY * h);
          c.closePath();
          c.fillStyle = rockLight;
          c.fill();

          // Left sunlit snow cap
          const sFrac = p.snow || 0.52;
          c.beginPath();
          c.moveTo(px, py);
          c.lineTo(lerp(px, lx, sFrac), lerp(py, ly, sFrac));
          c.lineTo(lerp(px, lx, sFrac * 0.58), lerp(py, ly, sFrac * 0.78));
          c.lineTo(lerp(px, ridgeX, sFrac * 0.68), lerp(py, baseY * h, sFrac * 0.45));
          c.lineTo(ridgeX, lerp(py, baseY * h, sFrac * 0.28));
          c.closePath();
          c.fillStyle = snowLight;
          c.fill();

          // Right shaded snow face
          c.beginPath();
          c.moveTo(px, py);
          c.lineTo(ridgeX, lerp(py, baseY * h, sFrac * 0.28));
          c.lineTo(lerp(px, rx, sFrac * 0.52), lerp(py, ry, sFrac * 0.68));
          c.lineTo(lerp(px, rx, sFrac * 0.85), lerp(py, ry, sFrac * 0.88));
          c.closePath();
          c.fillStyle = snowShadow;
          c.fill();
        }

        // Valley mist band hugging base of range
        if (mistAlpha > 0) {
          const mist = c.createLinearGradient(0, baseY * h - h * 0.16, 0, h);
          mist.addColorStop(0, `rgba(${env.mistColor}, 0)`);
          mist.addColorStop(0.55, `rgba(${env.mistColor}, ${mistAlpha})`);
          mist.addColorStop(1, `rgba(${env.mistColor}, ${mistAlpha * 0.65})`);
          c.fillStyle = mist;
          c.fillRect(0, baseY * h - h * 0.16, w, h);
        }
      };

      // Distinct mountain peak profiles per environment
      const peakOffset = env.id === 'gale' ? -0.04 : env.id === 'glacier' ? 0.03 : env.id === 'storm' ? -0.02 : env.id === 'foundry' ? 0.05 : 0;
      const farYShift = (y) => clamp(y + peakOffset, 0.14, 0.72);

      // 2) Far distant peaks
      drawMountainRange(
        [
          { x: -0.02, y: 0.56 },
          { x: 0.08, y: farYShift(0.31), isPeak: true, snow: 0.68 },
          { x: 0.18, y: 0.47 },
          { x: 0.29, y: farYShift(0.25), isPeak: true, snow: 0.72 },
          { x: 0.40, y: 0.44 },
          { x: 0.51, y: farYShift(0.22), isPeak: true, snow: 0.74 },
          { x: 0.63, y: 0.43 },
          { x: 0.74, y: farYShift(0.26), isPeak: true, snow: 0.68 },
          { x: 0.85, y: 0.45 },
          { x: 0.94, y: farYShift(0.29), isPeak: true, snow: 0.66 },
          { x: 1.03, y: 0.54 }
        ],
        0.74,
        env.farRange.rockLight,
        env.farRange.rockDark,
        env.farRange.snowLight,
        env.farRange.snowShadow,
        env.farRange.mistAlpha
      );

      // 3) Mid dramatic craggy mountains
      drawMountainRange(
        [
          { x: -0.03, y: 0.66 },
          { x: 0.06, y: 0.42, isPeak: true, snow: 0.58 },
          { x: 0.15, y: 0.58 },
          { x: 0.24, y: 0.38, isPeak: true, snow: 0.6 },
          { x: 0.36, y: 0.62 },
          { x: 0.48, y: 0.46, isPeak: true, snow: 0.52 },
          { x: 0.60, y: 0.61 },
          { x: 0.71, y: 0.37, isPeak: true, snow: 0.62 },
          { x: 0.81, y: 0.55 },
          { x: 0.91, y: 0.35, isPeak: true, snow: 0.64 },
          { x: 1.03, y: 0.60 }
        ],
        0.86,
        env.midRange.rockLight,
        env.midRange.rockDark,
        env.midRange.snowLight,
        env.midRange.snowShadow,
        env.midRange.mistAlpha
      );

      // 4) Foreground snowy flanking valley terraces
      const drawSlope = (pts, fillTop, fillBot, snowCap) => {
        c.beginPath();
        c.moveTo(pts[0][0] * w, h);
        pts.forEach(([px, py]) => c.lineTo(px * w, py * h));
        c.lineTo(pts[pts.length - 1][0] * w, h);
        c.closePath();
        const sg = c.createLinearGradient(0, h * 0.58, 0, h);
        sg.addColorStop(0, fillTop);
        sg.addColorStop(1, fillBot);
        c.fillStyle = sg;
        c.fill();

        // Crisp sunlit snow drift ridge along top edge
        c.beginPath();
        pts.forEach(([px, py], i) => {
          if (i === 0) c.moveTo(px * w, py * h);
          else c.lineTo(px * w, py * h);
        });
        c.strokeStyle = snowCap;
        c.lineWidth = Math.max(8, h * 0.018);
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.stroke();
      };

      drawSlope(
        [[-0.02, 0.70], [0.12, 0.66], [0.24, 0.76], [0.36, 0.84], [0.46, 0.95]],
        env.slopes.leftTop,
        env.slopes.leftBot,
        env.slopes.leftCap
      );
      drawSlope(
        [[0.54, 0.95], [0.66, 0.82], [0.78, 0.73], [0.90, 0.64], [1.02, 0.68]],
        env.slopes.rightTop,
        env.slopes.rightBot,
        env.slopes.rightCap
      );

      // 5) Distant alpine snow-dusted pine trees lining both ridges
      const drawPine = (px, py, size, shade) => {
        c.save();
        c.translate(px, py);
        // Trunk
        c.fillStyle = '#3b2e26';
        c.fillRect(-size * 0.08, -size * 0.2, size * 0.16, size * 0.28);
        // Three pine tiers
        for (let t = 0; t < 3; t++) {
          const tw = size * (0.58 - t * 0.14);
          const th = size * (0.48 - t * 0.05);
          const ty = -size * (0.14 + t * 0.27);
          c.beginPath();
          c.moveTo(0, ty - th);
          c.lineTo(-tw, ty);
          c.lineTo(tw, ty);
          c.closePath();
          c.fillStyle = shade;
          c.fill();
          // Snow cap on sunlit top-left boughs
          c.beginPath();
          c.moveTo(0, ty - th);
          c.lineTo(-tw * 0.72, ty - th * 0.22);
          c.lineTo(tw * 0.26, ty - th * 0.34);
          c.closePath();
          c.fillStyle = 'rgba(236, 245, 252, 0.88)';
          c.fill();
        }
        c.restore();
      };

      const pineSpots = [
        [0.03, 0.71, 30], [0.07, 0.69, 36], [0.11, 0.68, 28], [0.16, 0.72, 34],
        [0.21, 0.76, 26], [0.25, 0.79, 24], [0.05, 0.79, 38], [0.13, 0.81, 32],
        [0.74, 0.76, 28], [0.79, 0.73, 35], [0.84, 0.69, 30], [0.89, 0.66, 38],
        [0.94, 0.68, 32], [0.97, 0.71, 29], [0.82, 0.79, 36], [0.92, 0.78, 34]
      ];
      const pScale = clamp(Math.min(w, h) / 760, 0.62, 1.25);
      pineSpots.forEach(([fx, fy, sz], idx) => {
        drawPine(fx * w, fy * h, sz * pScale, idx % 2 === 0 ? env.pines[0] : env.pines[1]);
      });

      // Lower valley haze
      const botHaze = c.createLinearGradient(0, h * 0.82, 0, h);
      botHaze.addColorStop(0, `rgba(${env.mistColor}, 0)`);
      botHaze.addColorStop(1, `rgba(${env.mistColor}, 0.36)`);
      c.fillStyle = botHaze;
      c.fillRect(0, h * 0.82, w, h * 0.18);

      this.backdropCache = off;
      this.backdropCacheKey = key;
    }

    ensureDeckCache(level) {
      const key = `${level.id}_${level.theme.deckA}_${level.theme.deckB}`;
      if (this.deckCache && this.deckCacheKey === key) return;

      const size = 900;
      const half = size / 2;
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const c = off.getContext('2d');

      c.save();
      c.translate(half, half);

      // Elevated turntable drop shadow onto snowy mountain terrace
      c.beginPath();
      c.arc(12, 18, WORLD_RADIUS + 26, 0, Math.PI * 2);
      c.fillStyle = 'rgba(18, 28, 38, 0.42)';
      c.fill();

      // Structural outer steel rim flange
      c.beginPath();
      c.arc(0, 0, WORLD_RADIUS + 22, 0, Math.PI * 2);
      c.fillStyle = '#26303a';
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = '#141a20';
      c.stroke();

      // Painted hazard stripe segments around rim
      c.save();
      c.beginPath();
      c.arc(0, 0, WORLD_RADIUS + 14, 0, Math.PI * 2);
      c.arc(0, 0, WORLD_RADIUS + 3, 0, Math.PI * 2, true);
      c.clip();
      const stripes = 60;
      for (let i = 0; i < stripes; i++) {
        const a0 = (i / stripes) * Math.PI * 2;
        const a1 = ((i + 0.5) / stripes) * Math.PI * 2;
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, WORLD_RADIUS + 24, a0, a1);
        c.closePath();
        c.fillStyle = '#e6aa28';
        c.fill();
      }
      c.restore();

      // Sunlit poured concrete deck surface (high-contrast neutral surface for gameplay!)
      const padGrad = c.createRadialGradient(-90, -110, 30, 0, 0, WORLD_RADIUS + 6);
      padGrad.addColorStop(0, level.theme.deckA);
      padGrad.addColorStop(0.76, level.theme.deckB);
      padGrad.addColorStop(1, '#a9a69d');
      c.beginPath();
      c.arc(0, 0, WORLD_RADIUS, 0, Math.PI * 2);
      c.fillStyle = padGrad;
      c.fill();

      c.save();
      c.beginPath();
      c.arc(0, 0, WORLD_RADIUS, 0, Math.PI * 2);
      c.clip();

      // Concrete aggregate texture
      let seed = level.id * 9713 + 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 2200; i++) {
        const px = (rand() * 2 - 1) * WORLD_RADIUS;
        const py = (rand() * 2 - 1) * WORLD_RADIUS;
        const s = 1 + rand() * 2.0;
        c.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(30,38,46,0.08)';
        c.fillRect(px, py, s, s);
      }

      // Faint snow frosting near outer edge
      const frostGrad = c.createRadialGradient(0, 0, WORLD_RADIUS - 42, 0, 0, WORLD_RADIUS + 2);
      frostGrad.addColorStop(0, 'rgba(240, 248, 255, 0)');
      frostGrad.addColorStop(1, 'rgba(235, 245, 255, 0.24)');
      c.beginPath();
      c.arc(0, 0, WORLD_RADIUS, 0, Math.PI * 2);
      c.fillStyle = frostGrad;
      c.fill();

      // Radial expansion joints
      c.strokeStyle = 'rgba(36, 44, 52, 0.16)';
      c.lineWidth = 1.5;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        c.beginPath();
        c.moveTo(Math.cos(a) * 58, Math.sin(a) * 58);
        c.lineTo(Math.cos(a) * WORLD_RADIUS, Math.sin(a) * WORLD_RADIUS);
        c.stroke();
      }

      // Painted engineering calibration rings
      const ringRadii = [100, 150, 200, 250, 300, 345];
      ringRadii.forEach((rr, idx) => {
        c.beginPath();
        c.arc(0, 0, rr, 0, Math.PI * 2);
        c.strokeStyle = idx % 2 === 0 ? 'rgba(29, 35, 41, 0.22)' : level.theme.ringTint;
        c.lineWidth = idx === 5 ? 2.2 : 1.25;
        if (idx % 2 === 1) c.setLineDash([7, 7]);
        else c.setLineDash([]);
        c.stroke();
      });
      c.setLineDash([]);

      // Compass ticks
      for (let deg = 0; deg < 360; deg += 5) {
        const a = (deg * Math.PI) / 180;
        const inner = deg % 30 === 0 ? WORLD_RADIUS - 18 : deg % 15 === 0 ? WORLD_RADIUS - 12 : WORLD_RADIUS - 7;
        c.beginPath();
        c.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        c.lineTo(Math.cos(a) * (WORLD_RADIUS - 2), Math.sin(a) * (WORLD_RADIUS - 2));
        c.strokeStyle = deg % 30 === 0 ? 'rgba(29, 35, 41, 0.5)' : 'rgba(29, 35, 41, 0.22)';
        c.lineWidth = deg % 30 === 0 ? 2 : 1;
        c.stroke();
      }

      // Meter labels
      c.font = '700 11px "JetBrains Mono", monospace';
      c.fillStyle = 'rgba(29, 35, 41, 0.42)';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      [100, 200, 300].forEach((rr) => {
        c.fillText(`${(rr / 11).toFixed(0)}m`, 20, rr);
      });

      // Stenciled sector code
      c.font = '800 32px "Barlow Condensed", sans-serif';
      c.fillStyle = 'rgba(29, 35, 41, 0.11)';
      c.fillText(`BAY 0${level.id}`, 0, -242);
      c.font = '700 11px "JetBrains Mono", monospace';
      c.fillText(level.name.toUpperCase(), 0, -218);

      // Inner rim AO shadow
      const rimGrad = c.createRadialGradient(0, 0, WORLD_RADIUS - 24, 0, 0, WORLD_RADIUS + 4);
      rimGrad.addColorStop(0, 'rgba(0,0,0,0)');
      rimGrad.addColorStop(1, 'rgba(20, 28, 36, 0.22)');
      c.beginPath();
      c.arc(0, 0, WORLD_RADIUS, 0, Math.PI * 2);
      c.fillStyle = rimGrad;
      c.fill();
      c.restore();

      // Bolted perimeter anchor plates
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const bx = Math.cos(a) * (WORLD_RADIUS + 11);
        const by = Math.sin(a) * (WORLD_RADIUS + 11);
        c.beginPath();
        c.arc(bx, by, 4, 0, Math.PI * 2);
        c.fillStyle = '#536270';
        c.fill();
        c.strokeStyle = '#181e24';
        c.lineWidth = 1.2;
        c.stroke();
      }

      // Clinging snow drifts along top/outer rim ledges
      const snowArcs = [
        [-2.45, -1.95, 5.5],
        [-1.78, -1.22, 6.8],
        [-0.95, -0.58, 5.0],
        [-2.85, -2.62, 4.2]
      ];
      snowArcs.forEach(([a0, a1, lw]) => {
        c.beginPath();
        c.arc(0, 0, WORLD_RADIUS + 18, a0, a1);
        c.strokeStyle = '#f2f7fc';
        c.lineWidth = lw;
        c.lineCap = 'round';
        c.stroke();
      });

      // Central octagonal concrete anchor plinth
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const px = Math.cos(a) * 60;
        const py = Math.sin(a) * 60;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.fillStyle = '#8b8e8a';
      c.fill();
      c.lineWidth = 2.5;
      c.strokeStyle = '#2d343d';
      c.stroke();

      c.restore();
      this.deckCache = off;
      this.deckCacheKey = key;
    }

    render(state) {
      const { ctx, width, height } = this;
      const level = state.level;
      const t = state.time;

      this.ensureBackdropCache(level);
      this.ensureDeckCache(level);

      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 1) Cached environment-specific mountain panorama
      ctx.drawImage(this.backdropCache, 0, 0);

      // 1b) Aurora ribbons for Glacier Twilight Basin
      if (level.environment && level.environment.weather === 'aurora') {
        this.drawAurora(ctx, t);
      }

      // 2) Drifting clouds tailored to the environment
      this.drawClouds(ctx, t, level);

      // 2b) Gliding alpine birds across the mountain sky
      this.drawBirds(ctx, t, level);

      // 3) Animated Aerial Tramway Lines, Steel Towers & Gliding Cable Cars (across full screen!)
      this.drawAerialTramway(ctx, t);

      // Apply world transform + micro screen shake
      const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 14 : 0;
      const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 14 : 0;

      ctx.save();
      ctx.translate(this.centerX + shakeX, this.centerY + shakeY);
      ctx.scale(this.scale, this.scale);

      // 4) Cliffside Ore Processing Stations, Rotating Machinery & Moving Conveyor Belts
      this.drawOreStationsAndConveyors(ctx, state, t);

      // 4b) Secondary Synchronized Centrifuge (RIG B) & Crossover Conveyors (Level 3)
      if (state.dualActive) {
        this.drawSecondaryCentrifuge(ctx, state, t);
      }

      // 5) Outer Collector Rings, Pinion Drive Motors & Peripheral Ring Gear
      this.drawPeripheralRingGear(ctx, state);

      // 6) Cached elevated concrete & steel turntable deck
      ctx.drawImage(this.deckCache, -450, -450);

      // 6b) Animated Outer Collector Ring Trough (rotating paddles, ore pellets, discharge nozzles)
      this.drawOuterCollectorRing(ctx, state, t);

      // 6c) Central Plinth Planetary Gear Train & Recessed Density Drum Windows
      this.drawCentralDriveMachinery(ctx, state, t);

      // 7) Ghost orbital guide ring showing player's current cable radius
      if (state.showGuides !== false) {
        this.drawCurrentRadiusGuide(ctx, state);
      }

      // 8) Objectives
      this.drawObjectives(ctx, state);

      // 9) Hazards
      this.drawSteamVents(ctx, state);
      this.drawArcHazards(ctx, state);
      this.drawCounterBooms(ctx, state);
      this.drawPylons(ctx, state);

      if (state.windActive > 0.02) {
        this.drawWindStreaks(ctx, state);
      }

      // 10) Slipstream trail + Rotor/Sheave/Cable + Gondola
      this.drawTrail(ctx, state);
      this.drawRotorAndCable(ctx, state);
      if (!state.snapped) {
        this.drawGondola(ctx, state);
      }

      // 11) Particles, callouts & diegetic meter
      this.drawParticles(ctx, state);
      this.drawCallouts(ctx, state);
      this.drawDiegeticMeter(ctx, state);

      ctx.restore();

      // 12) Environment-specific weather & lighting atmosphere across viewport
      this.drawAtmosphere(ctx, t, level);

      ctx.restore();
    }

    drawAurora(ctx, t) {
      const { width, height } = this;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let b = 0; b < 3; b++) {
        ctx.beginPath();
        const baseY = height * (0.14 + b * 0.065);
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= width; x += 28) {
          const wave = Math.sin(x * 0.0045 + t * (0.45 + b * 0.12) + b * 1.8) * 26;
          ctx.lineTo(x, baseY + wave);
        }
        ctx.lineTo(width, baseY + 95);
        ctx.lineTo(0, baseY + 95);
        ctx.closePath();
        const ag = ctx.createLinearGradient(0, baseY - 24, 0, baseY + 95);
        ag.addColorStop(0, 'rgba(64, 240, 200, 0)');
        ag.addColorStop(0.35, b === 1 ? 'rgba(92, 188, 255, 0.16)' : 'rgba(64, 240, 192, 0.18)');
        ag.addColorStop(1, 'rgba(64, 240, 200, 0)');
        ctx.fillStyle = ag;
        ctx.fill();
      }
      ctx.restore();
    }

    drawClouds(ctx, t, level) {
      const { width, height } = this;
      const env = (level && level.environment) || {};
      const speedMult = env.cloudSpeed || 1;
      const fill = env.cloudFill || 'rgba(255, 255, 255, 0.68)';
      const shade = env.cloudShade || 'rgba(182, 206, 228, 0.34)';
      ctx.save();
      this.clouds.forEach((cl) => {
        const cx = ((cl.x + t * cl.spd * speedMult) % 1.24 - 0.12) * width;
        const cy = cl.y * height;
        const s = cl.s * clamp(width / 1200, 0.58, 1.25);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(s, s);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(-44, 8, 22, 0, Math.PI * 2);
        ctx.arc(-16, -6, 30, 0, Math.PI * 2);
        ctx.arc(20, -2, 26, 0, Math.PI * 2);
        ctx.arc(48, 10, 19, 0, Math.PI * 2);
        ctx.fill();

        // Soft shaded underside
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.ellipse(2, 16, 62, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      ctx.restore();
    }

    drawBirds(ctx, t, level) {
      const { width, height } = this;
      const weather = (level && level.environment && level.environment.weather) || 'clear';
      // Fewer/darker silhouettes in harsh weather
      const count = weather === 'rainstorm' ? 3 : this.birds.length;
      const birdColor = weather === 'aurora' ? 'rgba(205, 240, 248, 0.75)' : weather === 'foundry' ? 'rgba(42, 18, 16, 0.78)' : 'rgba(28, 38, 48, 0.72)';

      ctx.save();
      ctx.strokeStyle = birdColor;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      for (let i = 0; i < count; i++) {
        const b = this.birds[i];
        const bx = ((b.x + t * b.spd) % 1.16 - 0.08) * width;
        const by = (b.y + Math.sin(t * 0.65 + b.phase) * 0.018) * height;
        const wing = Math.sin(t * b.flapSpd + b.phase) * 5.5 * b.size;
        const span = 10 * b.size;

        ctx.beginPath();
        ctx.moveTo(bx - span, by - wing);
        ctx.quadraticCurveTo(bx - span * 0.45, by - wing * 0.8 - 2.5, bx, by);
        ctx.quadraticCurveTo(bx + span * 0.45, by - wing * 0.8 - 2.5, bx + span, by - wing);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawAerialTramway(ctx, t) {
      const { width, height } = this;

      const drawTower = (tx, ty, th, scale) => {
        ctx.save();
        ctx.translate(tx, ty);
        ctx.scale(scale, scale);

        const baseW = 24;
        const topW = 9;
        // Steel lattice legs
        ctx.strokeStyle = '#25313d';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-baseW, th);
        ctx.lineTo(-topW, 0);
        ctx.moveTo(baseW, th);
        ctx.lineTo(topW, 0);
        ctx.stroke();

        // Cross bracing X-trusses
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#334252';
        for (let r = 0; r < 5; r++) {
          const y0 = (r / 5) * th;
          const y1 = ((r + 1) / 5) * th;
          const w0 = lerp(topW, baseW, r / 5);
          const w1 = lerp(topW, baseW, (r + 1) / 5);
          ctx.beginPath();
          ctx.moveTo(-w0, y0);
          ctx.lineTo(w1, y1);
          ctx.moveTo(w0, y0);
          ctx.lineTo(-w1, y1);
          ctx.moveTo(-w1, y1);
          ctx.lineTo(w1, y1);
          ctx.stroke();
        }

        // Cross-arm sheave beam
        ctx.fillStyle = '#2b3642';
        ctx.fillRect(-30, -5, 60, 8);
        ctx.strokeStyle = '#141a20';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-30, -5, 60, 8);

        // Twin grooved brass sheaves spinning on tower arms
        [-26, 26].forEach((sx, idx) => {
          ctx.save();
          ctx.translate(sx, -1);
          ctx.rotate(t * (idx === 0 ? 1.8 : -1.8));
          ctx.beginPath();
          ctx.arc(0, 0, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#d4a23c';
          ctx.fill();
          ctx.strokeStyle = '#1a1f24';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-5, 0);
          ctx.lineTo(5, 0);
          ctx.strokeStyle = '#5c410d';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        });

        // Aviation blinking red beacon on tower peak
        const blink = Math.sin(t * 4 + tx * 0.02) > 0.2;
        ctx.beginPath();
        ctx.arc(0, -10, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = blink ? '#ff4633' : '#73211a';
        ctx.fill();

        ctx.restore();
      };

      const drawCableCar = (x, y, slopeAngle, color, swayPhase, carScale) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(carScale, carScale);

        // Bogie roller carriage hugging cable
        ctx.save();
        ctx.rotate(slopeAngle);
        ctx.fillStyle = '#26313c';
        ctx.fillRect(-11, -5, 22, 6);
        [-7, 7].forEach((wx) => {
          ctx.beginPath();
          ctx.arc(wx, -3, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = '#d4a23c';
          ctx.fill();
        });
        ctx.restore();

        // Gently swaying pendulum hanger + vintage cabin
        const sway = Math.sin(t * 1.9 + swayPhase) * 0.055;
        ctx.rotate(sway);

        // Hanger arm
        ctx.strokeStyle = '#232c36';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 17);
        ctx.stroke();

        // Cabin body
        ctx.fillStyle = color;
        ctx.strokeStyle = '#181e24';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-17, 16, 34, 21, 5);
        ctx.fill();
        ctx.stroke();

        // Snowy roof cap
        ctx.fillStyle = '#f2f7fc';
        ctx.fillRect(-15, 16, 30, 3.5);

        // Warm lit cabin windows
        ctx.fillStyle = '#ffe59c';
        for (let i = -1; i <= 1; i++) {
          ctx.fillRect(i * 10 - 3.6, 22, 7.2, 8);
          ctx.strokeStyle = '#1f2831';
          ctx.lineWidth = 1;
          ctx.strokeRect(i * 10 - 3.6, 22, 7.2, 8);
        }

        // Lower steel bumper trim
        ctx.fillStyle = '#2b343e';
        ctx.fillRect(-16, 33, 32, 3);
        ctx.restore();
      };

      const renderSpan = (x0, y0, x1, y1, sag, carColorA, carColorB, speed, carScale) => {
        const pt = (u) => ({
          x: lerp(x0, x1, u),
          y: lerp(y0, y1, u) + 4 * sag * u * (1 - u)
        });
        const slope = (u) => {
          const pA = pt(clamp(u - 0.01, 0, 1));
          const pB = pt(clamp(u + 0.01, 0, 1));
          return Math.atan2(pB.y - pA.y, pB.x - pA.x);
        };

        // Upper return cable + lower haul cable
        [-2.5, 2.5].forEach((offset, idx) => {
          ctx.beginPath();
          for (let i = 0; i <= 28; i++) {
            const p = pt(i / 28);
            if (i === 0) ctx.moveTo(p.x, p.y + offset);
            else ctx.lineTo(p.x, p.y + offset);
          }
          ctx.strokeStyle = idx === 0 ? 'rgba(30, 42, 54, 0.72)' : 'rgba(55, 70, 86, 0.5)';
          ctx.lineWidth = idx === 0 ? 2 : 1.3;
          ctx.stroke();
        });

        // Two cars traveling in opposite directions along this span
        const u1 = (t * speed + 0.14) % 1;
        const u2 = 1 - ((t * speed + 0.58) % 1);
        const c1 = pt(u1);
        const c2 = pt(u2);
        drawCableCar(c1.x, c1.y + 2, slope(u1), carColorA, 0.0, carScale);
        drawCableCar(c2.x, c2.y - 2, slope(u2), carColorB, 2.2, carScale);
      };

      const twScale = clamp(Math.min(width, height) / 860, 0.55, 1.05);

      // Far upper ridge tramway span (sweeping dramatically across the upper mountains!)
      const pL = { x: width * 0.05, y: height * 0.36 };
      const pM = { x: width * 0.52, y: height * 0.27 };
      const pR = { x: width * 0.95, y: height * 0.33 };

      drawTower(pL.x, pL.y, height * 0.36, twScale * 0.82);
      drawTower(pM.x, pM.y, height * 0.28, twScale * 0.7);
      drawTower(pR.x, pR.y, height * 0.34, twScale * 0.82);

      renderSpan(pL.x, pL.y, pM.x, pM.y, height * 0.055, '#d93829', '#e8a829', 0.048, twScale * 0.78);
      renderSpan(pM.x, pM.y, pR.x, pR.y, height * 0.055, '#2b8a78', '#f4581e', 0.042, twScale * 0.78);

      // Mid-ground cliffside heavy ore tramway sweeping across left & right valleys
      const oL0 = { x: -width * 0.02, y: height * 0.60 };
      const oL1 = { x: width * 0.22, y: height * 0.54 };
      drawTower(oL1.x, oL1.y, height * 0.26, twScale * 0.95);
      renderSpan(oL0.x, oL0.y, oL1.x, oL1.y, height * 0.028, '#e35622', '#d4a23c', 0.068, twScale * 0.9);

      const oR0 = { x: width * 0.78, y: height * 0.52 };
      const oR1 = { x: width * 1.02, y: height * 0.58 };
      drawTower(oR0.x, oR0.y, height * 0.26, twScale * 0.95);
      renderSpan(oR0.x, oR0.y, oR1.x, oR1.y, height * 0.028, '#c93a2b', '#41768c', 0.064, twScale * 0.9);
    }

    drawOreStationsAndConveyors(ctx, state, t) {
      // Helper: articulated industrial conveyor belt with smooth directional cleats, bumper gates & collision status
      const drawConveyor = (name, x1, y1, x2, y2) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const dirSign = state.beltDirs?.[name] ?? 1;
        const offset = state.beltOffsets?.[name] ?? (((t * 68 * dirSign) % 18 + 18) % 18);
        const rollerAng = state.beltRollerAngles?.[name] ?? (t * 3.8 * dirSign);
        const isHovered = state.hoverBelt === name;
        const isBlocked = !!state.beltBlocked?.[name];
        const isAdjacent = name === 'upperIn' || name === 'upperOut';
        const warnActive = isAdjacent && (state.beltWarnTimer || 0) > 0;
        const warnFlash = warnActive && Math.sin(t * 18) > 0;
        const revArmed = isAdjacent && !!state.beltRevArmed;

        // Support steel A-frames reaching down into the mountain ledge
        [0.24, 0.55, 0.82].forEach((u) => {
          const sx = lerp(x1, x2, u);
          const sy = lerp(y1, y2, u);
          ctx.strokeStyle = '#25313c';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(sx, sy + 8);
          ctx.lineTo(sx - 12, sy + 64);
          ctx.moveTo(sx, sy + 8);
          ctx.lineTo(sx + 12, sy + 64);
          ctx.moveTo(sx - 7, sy + 36);
          ctx.lineTo(sx + 7, sy + 36);
          ctx.stroke();
        });

        ctx.save();
        ctx.translate(x1, y1);
        ctx.rotate(ang);

        // Side steel truss shadow
        ctx.fillStyle = 'rgba(14, 22, 30, 0.3)';
        ctx.fillRect(0, -10 + 7, len, 22);

        // Steel frame rails (highlight on auto-reverse warning / hover / reverse / jam)
        ctx.fillStyle = warnFlash ? '#69401f' : '#36434f';
        ctx.strokeStyle = warnActive
          ? (warnFlash ? '#ffe066' : '#ff642e')
          : isBlocked ? '#ff5a4a'
          : isHovered ? '#f2c45a'
          : dirSign < 0 ? '#e68a3d'
          : '#182028';
        ctx.lineWidth = warnActive || isHovered || isBlocked ? 3.4 : 2.4;
        ctx.fillRect(0, -13, len, 26);
        ctx.strokeRect(0, -13, len, 26);

        // Moving rubber belt bed
        ctx.fillStyle = '#1f252b';
        ctx.fillRect(4, -9, len - 8, 18);

        // Animated directional chevron belt cleats
        ctx.save();
        ctx.beginPath();
        ctx.rect(4, -9, len - 8, 18);
        ctx.clip();
        const spacing = 18;
        ctx.strokeStyle = dirSign > 0 ? '#4d6070' : '#8f5d38';
        ctx.lineWidth = 2.6;
        for (let bx = -spacing + offset; bx < len + spacing; bx += spacing) {
          ctx.beginPath();
          ctx.moveTo(bx, -8);
          ctx.lineTo(bx + (dirSign > 0 ? 5 : -5), 0);
          ctx.lineTo(bx, 8);
          ctx.stroke();
        }
        ctx.restore();

        // Station gate / end bumper indicator bars (turns amber/red when blocked or idle intake)
        const gateClosedEnd = (name === 'upperIn' && state.centrifugeActive === false) || (isBlocked && dirSign > 0);
        const gateClosedStart = isBlocked && dirSign < 0;
        ctx.fillStyle = gateClosedStart ? '#ff5a4a' : '#2dd496';
        ctx.fillRect(1, -11, 3.5, 22);
        ctx.fillStyle = gateClosedEnd ? '#ff5a4a' : '#2dd496';
        ctx.fillRect(len - 4.5, -11, 3.5, 22);

        // End spinning brass idler rollers synced with true belt velocity & direction
        [6, len - 6].forEach((rx) => {
          ctx.save();
          ctx.translate(rx, 0);
          ctx.rotate(rollerAng);
          ctx.beginPath();
          ctx.arc(0, 0, 8, 0, Math.PI * 2);
          ctx.fillStyle = dirSign < 0 ? '#e89d42' : '#d4a23c';
          ctx.fill();
          ctx.strokeStyle = '#1a1f24';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-6, 0);
          ctx.lineTo(6, 0);
          ctx.strokeStyle = '#5c410d';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        });

        // Live direction indicator badge (ALWAYS shown on adjacent centrifuge belts, plus hover/rev/blocked)
        if (isAdjacent || isHovered || dirSign < 0 || isBlocked || warnActive) {
          ctx.save();
          ctx.translate(len * 0.5, -24);
          ctx.rotate(-ang); // keep label upright
          const bW = warnActive ? 86 : 60;
          ctx.fillStyle = warnActive && warnFlash ? 'rgba(130, 44, 14, 0.96)' : 'rgba(20, 26, 32, 0.9)';
          ctx.beginPath();
          ctx.roundRect(-bW * 0.5, -9.5, bW, 19, 5);
          ctx.fill();
          ctx.strokeStyle = warnActive
            ? '#ffe066'
            : isBlocked ? '#ff5a4a'
            : revArmed ? '#f2c45a'
            : dirSign < 0 ? '#ffb86c'
            : '#6cf0bf';
          ctx.lineWidth = warnActive ? 2 : 1.3;
          ctx.stroke();
          ctx.font = '800 9px "JetBrains Mono", monospace';
          ctx.fillStyle = warnActive
            ? '#ffe985'
            : isBlocked ? '#ff8f80'
            : revArmed ? '#f2c45a'
            : dirSign < 0 ? '#ffb86c'
            : '#6cf0bf';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const badgeTxt = warnActive
            ? (dirSign > 0 ? '⚠ AUTO ▸' : '⚠ AUTO ◂')
            : isBlocked ? 'HOLD'
            : dirSign > 0 ? 'FWD ▸'
            : '◂ REV';
          ctx.fillText(badgeTxt, 0, 0.5);
          ctx.restore();
        }

        // Rotating amber warning strobe lamp at Centrifuge-facing terminal on adjacent belts
        if (isAdjacent && (warnActive || revArmed)) {
          const termX = name === 'upperIn' ? len - 2 : 2;
          const strobeOn = warnActive ? Math.sin(t * 20) > 0 : Math.sin(t * 5) > 0;
          ctx.save();
          ctx.translate(termX, -18);
          if (strobeOn) {
            ctx.beginPath();
            ctx.arc(0, 0, warnActive ? 14 : 9, 0, Math.PI * 2);
            ctx.fillStyle = warnActive ? 'rgba(255, 190, 56, 0.42)' : 'rgba(242, 196, 90, 0.25)';
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(0, 0, 5, 0, Math.PI * 2);
          ctx.fillStyle = strobeOn ? (warnActive ? '#ff5824' : '#f2c45a') : '#4d3616';
          ctx.fill();
          ctx.strokeStyle = '#181e24';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
      };

      // ---- 1) INFEED CONVEYORS (West Feeder -> Crusher 01 -> Centrifuge Intake) ----
      drawConveyor('upperIn', -555, 68, -386, 12);
      drawConveyor('lowerIn', -690, 152, -525, 118);

      // ---- 2) OUTFEED CONVEYORS (East Collector -> Ore Mill 02 -> Loading Dock) ----
      const sepMode = state.sepMode ?? 1;
      drawConveyor('upperOut', 386, -12, 558, 56);
      drawConveyor('lowerOut', 525, 118, 695, 165);

      // ---- 2b) Live Entity-Based Colored Mixed Ores Traveling Along Belts ----
      this.drawBeltOres(ctx, state);

      // ---- 3) WEST ORE PROCESSING STATION (Primary Crusher & Hopper Silo) ----
      ctx.save();
      ctx.translate(-555, 8);

      // Stone cliff foundation block
      ctx.fillStyle = '#475563';
      ctx.strokeStyle = '#1c242c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-96, 108, 192, 68, 8);
      ctx.fill();
      ctx.stroke();

      // Rising exhaust steam puffs from tall industrial chimney
      this.steamSeed.forEach((phase) => {
        const life = (t * 0.42 + phase) % 1;
        const sx = -54 + life * 48;
        const sy = -148 - life * 82;
        ctx.save();
        ctx.globalAlpha = (1 - life) * 0.56;
        ctx.fillStyle = '#f5f9fc';
        ctx.beginPath();
        ctx.arc(sx, sy, 12 + life * 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Tall smokestack chimney
      ctx.fillStyle = '#3a4652';
      ctx.strokeStyle = '#182028';
      ctx.lineWidth = 2.2;
      ctx.fillRect(-64, -148, 22, 86);
      ctx.strokeRect(-64, -148, 22, 86);
      ctx.fillStyle = '#d93829';
      ctx.fillRect(-64, -138, 22, 10);

      // Tall cylindrical raw ore storage silo
      const siloGrad = ctx.createLinearGradient(-84, 0, -24, 0);
      siloGrad.addColorStop(0, '#5a6875');
      siloGrad.addColorStop(0.5, '#8999a8');
      siloGrad.addColorStop(1, '#3d4854');
      ctx.fillStyle = siloGrad;
      ctx.strokeStyle = '#182028';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-84, -64, 58, 174, 8);
      ctx.fill();
      ctx.stroke();
      // Silo reinforcement hoops
      for (let ry = -40; ry <= 86; ry += 28) {
        ctx.beginPath();
        ctx.moveTo(-84, ry);
        ctx.lineTo(-26, ry);
        ctx.strokeStyle = '#25303b';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      // Snow cap on silo roof dome
      ctx.beginPath();
      ctx.ellipse(-55, -66, 30, 9, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#f2f7fc';
      ctx.fill();
      ctx.strokeStyle = '#182028';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Main corrugated steel crusher millhouse
      ctx.fillStyle = '#6c382c'; // warm alpine rust-red industrial siding
      ctx.strokeStyle = '#181e24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-24, -42, 102, 152, 4);
      ctx.fill();
      ctx.stroke();

      // Corrugation ribs
      ctx.strokeStyle = 'rgba(20, 14, 14, 0.22)';
      ctx.lineWidth = 2;
      for (let rx = -12; rx <= 68; rx += 12) {
        ctx.beginPath();
        ctx.moveTo(rx, -40);
        ctx.lineTo(rx, 108);
        ctx.stroke();
      }

      // Gable snowy roof
      ctx.beginPath();
      ctx.moveTo(-36, -38);
      ctx.lineTo(27, -86);
      ctx.lineTo(90, -38);
      ctx.closePath();
      ctx.fillStyle = '#2b3642';
      ctx.fill();
      ctx.strokeStyle = '#151b20';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      // Thick snow drift on roof slopes
      ctx.beginPath();
      ctx.moveTo(-38, -38);
      ctx.lineTo(27, -88);
      ctx.lineTo(92, -38);
      ctx.strokeStyle = '#f4f9fd';
      ctx.lineWidth = 8.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      // Glowing warm mill windows
      ctx.fillStyle = '#ffdf85';
      [[-4, -22], [28, -22], [28, 12]].forEach(([wx, wy]) => {
        ctx.fillRect(wx, wy, 20, 18);
        ctx.strokeStyle = '#1c2026';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx, wy, 20, 18);
      });

      // Signboard
      ctx.fillStyle = '#1e252c';
      ctx.fillRect(-16, 48, 86, 16);
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#f2c45a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CRUSHER 01', 27, 56);

      // Large animated rotating Density Drum cutaway & flywheel gears
      const drumAngle = state.drumAngle ?? t * 1.15;
      const drumSel = state.selectedMachine === 'drum';
      const drumHover = state.hoverMachine === 'drum';
      drawGear(ctx, -18, 66, 36, 12, 6.5, drumAngle, drumSel ? '#f2c45a' : '#c99330', '#181d22', 5);
      // Cutaway rotating density drum cavity with helical trommel vanes & tumbling ore chunks
      ctx.save();
      ctx.translate(-18, 66);
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#141c24';
      ctx.fill();
      ctx.clip();

      // Rotating helical internal lifters
      ctx.save();
      ctx.rotate(drumAngle);
      ctx.strokeStyle = 'rgba(212, 162, 60, 0.45)';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 6; i++) {
        const aa = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(aa) * 7, Math.sin(aa) * 7);
        ctx.lineTo(Math.cos(aa + 0.32) * 19, Math.sin(aa + 0.32) * 19);
        ctx.stroke();
      }
      ctx.restore();

      // Tumbling ore nuggets obeying realistic bottom-cascade motion
      for (let i = 0; i < 9; i++) {
        const ph = drumAngle * 1.1 + i * 0.72;
        const ox = Math.cos(ph) * (6 + (i % 3) * 4) - 2;
        const oy = Math.abs(Math.sin(ph)) * 12 + 1;
        ctx.fillStyle = i % 3 === 0 ? '#e3a634' : i % 3 === 1 ? '#b86c3a' : '#8596a6';
        ctx.fillRect(ox - 2.6, oy - 2.6, 5.2, 5.2);
      }

      // Sight-glass curved specular sheen
      ctx.strokeStyle = 'rgba(215, 240, 255, 0.32)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(-2, -2, 16, Math.PI * 1.05, Math.PI * 1.65);
      ctx.stroke();
      ctx.restore();

      // Sight-glass riveted brass bezel
      ctx.beginPath();
      ctx.arc(-18, 66, 20, 0, Math.PI * 2);
      ctx.strokeStyle = drumSel ? '#f2c45a' : '#9c7220';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Animated V-belt linking top drive motor pulley to the density drum
      ctx.save();
      ctx.strokeStyle = '#181e24';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-26, 22);
      ctx.lineTo(-34, 62);
      ctx.moveTo(-10, 22);
      ctx.lineTo(-2, 62);
      ctx.stroke();
      ctx.strokeStyle = '#536270';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -drumAngle * 18;
      ctx.stroke();
      ctx.setLineDash([]);
      // Upper drive motor pulley
      ctx.translate(-18, 22);
      ctx.rotate(drumAngle * 2.1);
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#4c5b6a';
      ctx.fill();
      ctx.strokeStyle = '#181e24';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.strokeStyle = '#d4a23c';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Pneumatic shaker chute micro-vibration feed
      const vibe = Math.sin(t * 28) * (0.8 + (state.drumDensity ?? 0.55) * 2.0);
      ctx.fillStyle = '#465463';
      ctx.strokeStyle = '#181e24';
      ctx.lineWidth = 2;
      ctx.fillRect(46, 54 + vibe, 26, 20);
      ctx.strokeRect(46, 54 + vibe, 26, 20);

      drawGear(ctx, 26, 92, 19, 9, 4.5, -drumAngle * 1.35 + 0.3, '#8898a8', '#181d22', 4);

      // Selection / hover reticle for Density Drum
      if (drumSel || drumHover) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(-18, 66, 46 + (drumSel ? Math.sin(t * 5) * 2.5 : 0), 0, Math.PI * 2);
        ctx.strokeStyle = drumSel ? '#f2c45a' : 'rgba(255,255,255,0.75)';
        ctx.lineWidth = drumSel ? 3 : 2;
        ctx.setLineDash([8, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(22, 28, 34, 0.9)';
        ctx.beginPath();
        ctx.roundRect(-62, 114, 88, 22, 6);
        ctx.fill();
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#f2c45a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`DRUM ${Math.round((state.drumDensity ?? 0.55) * 100)}%`, -18, 125);
        ctx.restore();
      }

      ctx.restore();

      // ---- 4) EAST ORE PROCESSING STATION (Separator Tower & Ore Stockpile) ----
      ctx.save();
      ctx.translate(558, 6);

      // Stone cliff pad
      ctx.fillStyle = '#475563';
      ctx.strokeStyle = '#1c242c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-94, 108, 192, 68, 8);
      ctx.fill();
      ctx.stroke();

      // Sparkling crushed ore stockpile mound beside base
      ctx.beginPath();
      ctx.moveTo(42, 112);
      ctx.quadraticCurveTo(92, 40, 146, 112);
      ctx.closePath();
      const moundGrad = ctx.createLinearGradient(50, 50, 130, 112);
      moundGrad.addColorStop(0, '#8091a1');
      moundGrad.addColorStop(0.55, '#596673');
      moundGrad.addColorStop(1, '#313a42');
      ctx.fillStyle = moundGrad;
      ctx.fill();
      ctx.strokeStyle = '#181e24';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Shimmering copper/gold ore glints
      [[78, 86], [96, 78], [108, 92], [86, 98], [116, 102]].forEach(([gx, gy], idx) => {
        ctx.fillStyle = idx % 2 === 0 ? '#e3a634' : '#c9783e';
        ctx.fillRect(gx, gy, 7, 5);
      });

      // Multi-tier steel Separator Millhouse
      ctx.fillStyle = '#335266'; // crisp alpine slate-teal steel cladding
      ctx.strokeStyle = '#181e24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-74, -56, 112, 166, 4);
      ctx.fill();
      ctx.stroke();

      // Snow-covered sloping shed roof
      ctx.beginPath();
      ctx.moveTo(-88, -50);
      ctx.lineTo(-18, -94);
      ctx.lineTo(52, -50);
      ctx.closePath();
      ctx.fillStyle = '#25313c';
      ctx.fill();
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-90, -50);
      ctx.lineTo(-18, -96);
      ctx.lineTo(54, -50);
      ctx.strokeStyle = '#f2f7fc';
      ctx.lineWidth = 8.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      // Glowing amber tower beacon
      const beaconOn = Math.sin(t * 3.5) > -0.1;
      ctx.beginPath();
      ctx.arc(-18, -104, 6, 0, Math.PI * 2);
      ctx.fillStyle = beaconOn ? '#ffbd38' : '#735416';
      ctx.fill();
      ctx.strokeStyle = '#181d22';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Exterior steel catwalk balcony + rail
      ctx.fillStyle = '#232c35';
      ctx.fillRect(-82, 22, 128, 8);
      ctx.strokeStyle = '#e6aa28';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-82, 12);
      ctx.lineTo(46, 12);
      for (let rx = -82; rx <= 46; rx += 21) {
        ctx.moveTo(rx, 12);
        ctx.lineTo(rx, 24);
      }
      ctx.stroke();

      // Glowing control room windows
      ctx.fillStyle = '#ffe59c';
      [[-58, -34], [-28, -34], [2, -34]].forEach(([wx, wy]) => {
        ctx.fillRect(wx, wy, 20, 18);
        ctx.strokeStyle = '#182028';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx, wy, 20, 18);
      });

      // Signboard
      ctx.fillStyle = '#1b2229';
      ctx.fillRect(-62, -6, 90, 16);
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#6cf0bf';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ORE MILL 02', -17, 2);

      // Triple-gear reduction train (mathematically meshed tooth ratios!)
      const sepSpeed = 0.7 + (state.sepTrim ?? 0.65) * 1.3;
      const sepSel = state.selectedMachine === 'separator';
      const sepHover = state.hoverMachine === 'separator';
      drawGear(ctx, -40, 70, 32, 14, 6, t * sepSpeed, sepSel ? '#f2c45a' : '#d4a23c', '#181d22', 6);
      drawGear(ctx, 10, 56, 22, 9, 5, -t * sepSpeed * (14 / 9) + 0.25, '#8fa2b2', '#181d22', 5);
      drawGear(ctx, -12, 104, 15, 7, 3.8, -t * sepSpeed * (14 / 7) + 0.1, '#687988', '#181d22', 4);

      // Pulsing magnetic field rings around separator gate when in AUTO MAG or PURE ORE
      if (sepMode >= 1) {
        const pulse = (t * 1.4) % 1;
        ctx.save();
        ctx.translate(22, 98);
        ctx.beginPath();
        ctx.arc(0, 0, 14 + pulse * 26, -0.7, 0.7);
        ctx.strokeStyle = sepMode === 2
          ? `rgba(244, 197, 66, ${(1 - pulse) * 0.68})`
          : `rgba(108, 240, 191, ${(1 - pulse) * 0.58})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }

      // Pivoting Magnetic Ore Diverter Gate / Chute Vane
      const vaneAngle = sepMode === 0 ? -0.45 : sepMode === 1 ? 0 : 0.45;
      ctx.save();
      ctx.translate(22, 98);
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fillStyle = '#252e38';
      ctx.fill();
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.rotate(vaneAngle);
      ctx.fillStyle = sepMode === 2 ? '#f4c542' : sepMode === 1 ? '#6cf0bf' : '#b8c4cf';
      ctx.fillRect(0, -4, 30, 8);
      ctx.strokeRect(0, -4, 30, 8);
      ctx.restore();

      // Animated cascading sorted ore stream dropping onto stockpile mound
      for (let i = 0; i < 6; i++) {
        const ph = (t * 1.8 + i * 0.17) % 1;
        const dx = 48 + ph * 42 + Math.sin(i * 3.1) * 4;
        const dy = 52 + ph * ph * 56;
        ctx.fillStyle = sepMode === 2 ? '#ffdb6e' : sepMode === 1 ? '#d9982e' : '#7b8b9c';
        ctx.beginPath();
        ctx.arc(dx, dy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Selection / hover reticle for Ore Separator
      if (sepSel || sepHover) {
        const modeNames = ['RAW SLAG', 'AUTO MAG', 'PURE ORE'];
        ctx.save();
        ctx.beginPath();
        ctx.arc(-14, 62, 56 + (sepSel ? Math.sin(t * 5) * 2.5 : 0), 0, Math.PI * 2);
        ctx.strokeStyle = sepSel ? '#6cf0bf' : 'rgba(255,255,255,0.75)';
        ctx.lineWidth = sepSel ? 3 : 2;
        ctx.setLineDash([8, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(22, 28, 34, 0.9)';
        ctx.beginPath();
        ctx.roundRect(-62, 118, 98, 22, 6);
        ctx.fill();
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#6cf0bf';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(modeNames[sepMode] || 'AUTO MAG', -13, 129);
        ctx.restore();
      }

      ctx.restore();
    }

    drawOreCrystal(ctx, x, y, size, rot, color, hiColor, glint = false) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      // Faceted hexagonal ore nugget
      ctx.beginPath();
      ctx.moveTo(-size, -size * 0.25);
      ctx.lineTo(-size * 0.2, -size * 0.95);
      ctx.lineTo(size * 0.78, -size * 0.65);
      ctx.lineTo(size, size * 0.3);
      ctx.lineTo(size * 0.22, size * 0.92);
      ctx.lineTo(-size * 0.76, size * 0.65);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#181d22';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Sunlit crystal bevel facet
      ctx.beginPath();
      ctx.moveTo(-size * 0.65, -size * 0.2);
      ctx.lineTo(-size * 0.15, -size * 0.7);
      ctx.lineTo(size * 0.45, -size * 0.42);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = hiColor;
      ctx.fill();

      // Extra bright sparkle on high-grade sorted gold/cobalt ore
      if (glint) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fillRect(-1.5, -size * 0.45, 3, 3);
      }

      ctx.restore();
    }

    getOreWorldPos(o) {
      const lerpSeg = (x1, y1, x2, y2, u, lane) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        return {
          x: lerp(x1, x2, u) + nx * lane,
          y: lerp(y1, y2, u) + ny * lane
        };
      };

      if (o.stage === 'lowerIn') return lerpSeg(-690, 152, -525, 118, o.u, o.lane);
      if (o.stage === 'upperIn') return lerpSeg(-555, 68, -386, 12, o.u, o.lane);
      if (o.stage === 'upperOut') return lerpSeg(386, -12, 558, 56, o.u, o.lane);
      if (o.stage === 'lowerOut') return lerpSeg(525, 118, 695, 165, o.u, o.lane);
      const rPos = o.ringRadius ?? 366;
      return {
        x: Math.cos(o.ringAngle) * rPos,
        y: Math.sin(o.ringAngle) * rPos
      };
    }

    drawBeltOres(ctx, state) {
      const ores = state.ores;
      if (!ores || !ores.length) return;
      for (let i = 0; i < ores.length; i++) {
        const o = ores[i];
        if (o.stage === 'ring') continue; // drawn cleanly atop the outer collector ring
        const p = this.getOreWorldPos(o);
        const glint = o.refined && (o.type === 'gold' || o.type === 'cobalt');
        // Crisp collision flash halo when ore bumps another ore or closed station gate
        if (o.hitFlash > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, o.size + 4.5, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 224, 128, ${Math.min(1, o.hitFlash * 4)})`;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
        this.drawOreCrystal(ctx, p.x, p.y, o.size, o.rot, o.color, o.hi, glint);
      }
    }

    drawSecondaryCentrifuge(ctx, state, t) {
      const bx = 542;
      const by = -212;
      const br = 104;
      const syncPct = state.rigBSync ?? 100;
      const crossDir = state.crossBeltDir ?? 1;
      const crossOff = state.crossBeltOffset ?? 0;

      // 1) Synchronized Power/Telemetry Drive Link connecting Rig A (0,0) ↔ Rig B (bx,by)
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(bx, by);
      ctx.strokeStyle = 'rgba(28, 38, 48, 0.7)';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.strokeStyle = syncPct >= 82 ? '#6cf0bf' : '#f2c45a';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([12, 14]);
      ctx.lineDashOffset = -t * 58 * (state.centrifugeActive ? 1 : 0.25);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 2) Challenging Crossover Conveyor Belts (Rig A ↔ Rig B ↔ Ore Mill 02)
      const drawCrossBelt = (x1, y1, x2, y2, dir, colA, colB) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(x1, y1);
        ctx.rotate(ang);
        ctx.fillStyle = '#33414d';
        ctx.strokeStyle = dir > 0 ? '#6cf0bf' : '#ffb86c';
        ctx.lineWidth = 2;
        ctx.fillRect(0, -10, len, 20);
        ctx.strokeRect(0, -10, len, 20);
        ctx.fillStyle = '#1b2229';
        ctx.fillRect(3, -7, len - 6, 14);
        ctx.save();
        ctx.beginPath();
        ctx.rect(3, -7, len - 6, 14);
        ctx.clip();
        ctx.strokeStyle = dir > 0 ? '#4e8a7d' : '#b8763e';
        ctx.lineWidth = 2;
        const off = dir > 0 ? crossOff : (16 - crossOff);
        for (let cx = -16 + off; cx < len + 16; cx += 16) {
          ctx.beginPath();
          ctx.moveTo(cx, -6);
          ctx.lineTo(cx + (dir > 0 ? 4 : -4), 0);
          ctx.lineTo(cx, 6);
          ctx.stroke();
        }
        ctx.restore();
        // Traveling ore droplets on crossover belt
        for (let i = 0; i < 3; i++) {
          const u = ((t * 0.42 * dir + i / 3) % 1 + 1) % 1;
          ctx.beginPath();
          ctx.arc(lerp(8, len - 8, u), Math.sin(i * 2.1) * 2.5, 4, 0, Math.PI * 2);
          ctx.fillStyle = i % 2 === 0 ? colA : colB;
          ctx.fill();
          ctx.strokeStyle = '#14191e';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
        ctx.restore();
      };

      drawCrossBelt(345, -135, 456, -188, crossDir, '#8f84b5', '#2aa86e');
      drawCrossBelt(546, -102, 546, -42, 1, '#c4d2e0', '#e6b42e');

      // 2b) Level 5 Split Overhead Y-Conveyor Branch (CRUSHER 01 -> RIG B Direct Split Feed!)
      if (state.level?.splitConveyors) {
        // High-altitude split feed spanning cleanly behind the upper skyline arc
        const sPts = [
          [-520, -48],
          [-260, -398],
          [160, -398],
          [446, -248]
        ];
        for (let s = 0; s < sPts.length - 1; s++) {
          const [x1, y1] = sPts[s];
          const [x2, y2] = sPts[s + 1];
          drawCrossBelt(x1, y1, x2, y2, crossDir, '#e6b42e', '#5c524a');
        }
        // Oscillating Y-Splitter Diverter Gate above CRUSHER 01
        ctx.save();
        ctx.translate(-520, -48);
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fillStyle = '#242d36';
        ctx.fill();
        ctx.strokeStyle = '#ffe066';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.rotate(Math.sin(t * 2.4) * 0.42);
        ctx.fillStyle = '#f4581e';
        ctx.fillRect(-2, -16, 4, 24);
        ctx.restore();

        // Compact floating overhead badge
        ctx.save();
        ctx.fillStyle = 'rgba(20, 26, 32, 0.88)';
        ctx.beginPath();
        ctx.roundRect(-84, -426, 108, 18, 5);
        ctx.fill();
        ctx.strokeStyle = crossDir > 0 ? '#6cf0bf' : '#ffb86c';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.font = '800 8.5px "JetBrains Mono", monospace';
        ctx.fillStyle = crossDir > 0 ? '#6cf0bf' : '#ffb86c';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(crossDir > 0 ? 'SPLIT LINE ▸' : '◂ SPLIT LINE', -30, -417);
        ctx.restore();
      }

      // 3) Rig B Elevated Platform, Outer Gear & Separate 3 Collector Rings
      ctx.save();
      ctx.translate(bx, by);

      // Platform shadow
      ctx.beginPath();
      ctx.arc(8, 12, br + 22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 24, 32, 0.36)';
      ctx.fill();

      // Meshed outer gear
      drawGear(ctx, 0, 0, br + 19, 28, 6.5, state.rigBTheta * 0.25, '#3b4856', '#151c24', 0);

      // Concrete pad
      ctx.beginPath();
      ctx.arc(0, 0, br + 10, 0, Math.PI * 2);
      ctx.fillStyle = '#c8d1ce';
      ctx.fill();
      ctx.strokeStyle = '#1c242c';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Separate 3 Dedicated Collector Rings for Rig B (Ti/Fe, Ma/Cu, Pt/Au)
      const bRings = [
        { r: br - 18, col: 'rgba(143, 132, 181, 0.58)' },
        { r: br - 7, col: 'rgba(42, 168, 110, 0.58)' },
        { r: br + 3, col: 'rgba(218, 228, 238, 0.72)' }
      ];
      bRings.forEach((rg) => {
        ctx.beginPath();
        ctx.arc(0, 0, rg.r, 0, Math.PI * 2);
        ctx.strokeStyle = rg.col;
        ctx.lineWidth = 6.5;
        ctx.stroke();
      });

      // Swirling ores inside Rig B's separate collector rings
      if (state.rigBOres) {
        for (let i = 0; i < state.rigBOres.length; i++) {
          const bo = state.rigBOres[i];
          const rr = bRings[bo.ring].r;
          this.drawOreCrystal(
            ctx,
            Math.cos(bo.angle) * rr,
            Math.sin(bo.angle) * rr,
            bo.size,
            bo.angle,
            bo.color,
            bo.hi,
            bo.ring === 2
          );
        }
      }

      // Synchronized Rotating Boom Arm, Brass Sheave & Secondary Orange Gondola
      ctx.save();
      ctx.rotate(state.rigBTheta);
      ctx.fillStyle = '#2c353f';
      ctx.strokeStyle = '#151a20';
      ctx.lineWidth = 2;
      ctx.fillRect(-16, -7, 86, 14);
      ctx.strokeRect(-16, -7, 86, 14);

      // Sheave wheel
      ctx.beginPath();
      ctx.arc(18, 0, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#d4a23c';
      ctx.fill();
      ctx.stroke();

      // Secondary Gondola pod
      ctx.fillStyle = '#1ea87a';
      ctx.beginPath();
      ctx.roundRect(62, -10, 18, 20, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f2f7fc';
      ctx.fillRect(67, -8, 4, 16);
      ctx.restore();

      // Center drive hub
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fillStyle = '#28323c';
      ctx.fill();
      ctx.strokeStyle = '#151b20';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fillStyle = syncPct >= 82 ? '#6cf0bf' : '#f2c45a';
      ctx.fill();

      // Floating label badge
      const isDualTarget = !!state.level?.dualTargetMode;
      if (isDualTarget) {
        // Dual-target pulsing lock ring around Rig B
        ctx.beginPath();
        ctx.arc(0, 0, br + 13, 0, Math.PI * 2);
        ctx.strokeStyle = syncPct >= 82 ? 'rgba(108, 240, 191, 0.85)' : 'rgba(255, 110, 66, 0.72)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([8, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = 'rgba(20, 26, 32, 0.9)';
      ctx.beginPath();
      ctx.roundRect(-54, -br - 34, 108, 21, 6);
      ctx.fill();
      ctx.strokeStyle = syncPct >= 82 ? '#6cf0bf' : '#f2c45a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = '800 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = syncPct >= 82 ? '#6cf0bf' : '#ffe070';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isDualTarget ? `TGT B · ${syncPct}%` : `RIG B · ${syncPct}%`, 0, -br - 23.5);

      ctx.restore();
    }

    drawPeripheralRingGear(ctx, state) {
      const ringAngle = state.theta * 0.14;
      // Outer heavy machined ring gear rotating beneath the elevated deck rim
      drawGear(ctx, 0, 0, WORLD_RADIUS + 36, 56, 10, ringAngle, '#3a4654', '#161e26', 0);

      // Four corner drive pinion motors meshing tightly with the outer ring gear
      const pinionDist = WORLD_RADIUS + 50;
      [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].forEach((pa) => {
        const px = Math.cos(pa) * pinionDist;
        const py = Math.sin(pa) * pinionDist;
        // Steel mounting plinth
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(pa);
        ctx.fillStyle = '#252f3a';
        ctx.strokeStyle = '#13191f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-22, -22, 46, 44, 7);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Counter-rotating brass pinion gear meshed with 56-tooth outer ring
        drawGear(ctx, px, py, 20, 10, 4.5, -ringAngle * 5.6 + 0.2, '#d4a23c', '#181e24', 4);
      });
    }

    drawOuterCollectorRing(ctx, state, t) {
      const rings = [
        { r: 354, base: 'rgba(137, 178, 184, 0.34)', active: 'rgba(154, 212, 218, 0.72)', paddle: '#7ca4ab', label: 'Fe/Qz' },
        { r: 366, base: 'rgba(212, 110, 56, 0.32)', active: 'rgba(244, 152, 88, 0.74)', paddle: '#d46e38', label: 'Cu/Co' },
        { r: 378, base: 'rgba(230, 180, 46, 0.34)', active: 'rgba(255, 224, 102, 0.85)', paddle: '#f2c45a', label: 'Au' }
      ];
      const spinForce = state.spinForce ?? 0.55;
      const energizedRing = spinForce < 0.42 ? 0 : spinForce < 0.92 ? 1 : 2;
      const scoopAngle = t * (state.centrifugeActive === false ? 0.08 : 0.25 + Math.abs(state.omega) * 0.09);

      ctx.save();
      // Subtle dark recessed steel bed holding all 3 concentric collector channels
      ctx.beginPath();
      ctx.arc(0, 0, 366, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(22, 29, 36, 0.48)';
      ctx.lineWidth = 34;
      ctx.stroke();

      // Render all 3 designated outer collector rings
      rings.forEach((rg, idx) => {
        const hot = idx === energizedRing && state.centrifugeActive !== false;
        ctx.beginPath();
        ctx.arc(0, 0, rg.r, 0, Math.PI * 2);
        ctx.strokeStyle = hot ? rg.active : rg.base;
        ctx.lineWidth = hot ? 9.5 : 8;
        ctx.stroke();

        // Divider rail lip between rings
        ctx.beginPath();
        ctx.arc(0, 0, rg.r - 5.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(20, 26, 32, 0.6)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Sweeping brass/colored scraper paddles on each ring
        const paddleCount = idx === 2 ? 10 : idx === 1 ? 8 : 6;
        const dir = idx % 2 === 1 ? -0.75 : 1.0;
        for (let i = 0; i < paddleCount; i++) {
          const a = scoopAngle * dir + (i / paddleCount) * Math.PI * 2;
          ctx.save();
          ctx.translate(Math.cos(a) * rg.r, Math.sin(a) * rg.r);
          ctx.rotate(a);
          ctx.fillStyle = rg.paddle;
          ctx.strokeStyle = '#181e24';
          ctx.lineWidth = 0.9;
          ctx.fillRect(-3.8, -1.8, 7.6, 3.6);
          ctx.strokeRect(-3.8, -1.8, 7.6, 3.6);
          ctx.restore();
        }
      });

      // Live entity-based mixed ores swirling & migrating radially under real Fc & delta-rho!
      const ores = state.ores;
      if (ores && ores.length) {
        for (let i = 0; i < ores.length; i++) {
          const o = ores[i];
          if (o.stage !== 'ring') continue;
          const p = this.getOreWorldPos(o);
          const matched = o.currentRing === o.targetRing;

          // Diegetic radial Centrifugal Force (Fc) vector arrow when migrating radially
          const fcNorm = clamp((o.fc ?? 0) / 1.4, 0, 1);
          if (fcNorm > 0.12) {
            const vecLen = 5 + fcNorm * 11;
            const ax = p.x + Math.cos(o.ringAngle) * vecLen;
            const ay = p.y + Math.sin(o.ringAngle) * vecLen;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(ax, ay);
            ctx.strokeStyle = matched ? 'rgba(108, 240, 191, 0.78)' : 'rgba(255, 198, 92, 0.72)';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }

          this.drawOreCrystal(ctx, p.x, p.y, o.size * 0.88, o.rot, o.color, o.hi, matched && o.u > 0.35);
        }
      }

      // 3-Bay East Collector Intake Manifold (slides smoothly with collectorOffset / sepTrim!)
      const cOff = state.collectorOffset ?? 0;
      const aligned = Math.abs(cOff) <= 0.085;
      const flashes = state.collectorFlashes || [0, 0, 0];
      const flashKinds = state.collectorFlashKinds || ['ok', 'ok', 'ok'];
      const bays = [
        { r: 354, baseAng: -0.18 + cOff, color: '#89b2b8', label: 'A' },
        { r: 366, baseAng: 0.0 + cOff, color: '#d46e38', label: 'B' },
        { r: 378, baseAng: 0.18 + cOff, color: '#f2c45a', label: 'C' }
      ];

      bays.forEach((bay, idx) => {
        const bx = Math.cos(bay.baseAng) * bay.r;
        const by = Math.sin(bay.baseAng) * bay.r;
        const fl = flashes[idx] || 0;
        const flCol = flashKinds[idx] === 'miss' ? '#ff4e3b' : flashKinds[idx] === 'align' ? '#f2c45a' : '#6cf0bf';

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(bay.baseAng);

        if (fl > 0.02) {
          ctx.beginPath();
          ctx.arc(0, 0, 11 + (1 - fl) * 14, 0, Math.PI * 2);
          ctx.strokeStyle = flCol;
          ctx.globalAlpha = fl;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        ctx.fillStyle = fl > 0.15 ? flCol : '#232c35';
        ctx.strokeStyle = aligned ? bay.color : '#e99a1c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-8, -7, 16, 14, 3);
        ctx.fill();
        ctx.stroke();

        ctx.font = '800 8px "JetBrains Mono", monospace';
        ctx.fillStyle = fl > 0.15 ? '#12181f' : bay.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bay.label, 0, 0.5);
        ctx.restore();
      });

      // Cardinal fixed discharge anchor housings (N, S, W)
      [Math.PI * 0.5, Math.PI, Math.PI * 1.5].forEach((na, idx) => {
        const nx = Math.cos(na) * (WORLD_RADIUS + 8);
        const ny = Math.sin(na) * (WORLD_RADIUS + 8);
        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(na);
        ctx.fillStyle = '#33404e';
        ctx.strokeStyle = '#151b21';
        ctx.lineWidth = 2;
        ctx.fillRect(-10, -10, 22, 20);
        ctx.strokeRect(-10, -10, 22, 20);
        const active = Math.sin(t * 4 + idx * 1.5) > -0.1 && state.centrifugeActive !== false;
        ctx.fillStyle = active ? '#6cf0bf' : '#d97714';
        ctx.fillRect(4, -5, 5, 10);
        ctx.restore();
      });

      // Live Fluid Density (rho_f) readout badge beside West feed nozzle
      const rhoFluid = state.rhoFluid ?? 3.1;
      ctx.save();
      ctx.fillStyle = 'rgba(20, 26, 32, 0.85)';
      ctx.beginPath();
      ctx.roundRect(-348, -14, 70, 22, 5);
      ctx.fill();
      ctx.strokeStyle = '#f2c45a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#f2c45a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`ρf ${rhoFluid.toFixed(1)}`, -313, -3);
      ctx.restore();

      // Tiny painted ring labels tucked cleanly along the bottom edge of the collector deck
      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      [
        { r: 354, text: 'Fe/Qz', col: '#d8f0f2', ang: Math.PI * 0.5 },
        { r: 366, text: 'Cu/Co', col: '#ffd2b0', ang: Math.PI * 0.5 + 0.14 },
        { r: 378, text: 'Au', col: '#ffe885', ang: Math.PI * 0.5 - 0.12 }
      ].forEach((lbl) => {
        const lx = Math.cos(lbl.ang) * lbl.r;
        const ly = Math.sin(lbl.ang) * lbl.r;
        ctx.fillStyle = 'rgba(18, 24, 30, 0.78)';
        ctx.fillRect(lx - 15, ly - 5, 30, 10);
        ctx.fillStyle = lbl.col;
        ctx.fillText(lbl.text, lx, ly + 0.5);
      });

      ctx.restore();
    }

    drawCentralDriveMachinery(ctx, state, t) {
      // Recessed planetary gear ring housed inside the octagonal plinth
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 52, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 26, 32, 0.72)';
      ctx.fill();
      ctx.strokeStyle = '#2d3742';
      ctx.lineWidth = 3;
      ctx.stroke();

      // 3 orbiting meshed brass planet gears turning around the central mast
      const orbitA = state.theta * 0.35;
      for (let i = 0; i < 3; i++) {
        const pa = orbitA + (i / 3) * Math.PI * 2;
        const px = Math.cos(pa) * 35;
        const py = Math.sin(pa) * 35;
        drawGear(ctx, px, py, 12, 8, 2.8, -state.theta * 1.4, '#c49635', '#181e24', 3);
      }

      // Twin miniature sight-glass density drum rings pulsing on plinth corners
      const drumSpin = state.drumAngle ?? t;
      [-40, 40].forEach((ox) => {
        ctx.save();
        ctx.translate(ox, 0);
        ctx.rotate(drumSpin * 0.65);
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = '#1b242c';
        ctx.fill();
        ctx.strokeStyle = '#7b8c9e';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(4, 0);
        ctx.strokeStyle = '#f2c45a';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      });

      ctx.restore();
    }

    drawAtmosphere(ctx, t, level) {
      const { width, height } = this;
      const weather = (level && level.environment && level.environment.weather) || 'clear';

      if (weather === 'rainstorm') {
        // Diagonal heavy rain streaks
        ctx.save();
        ctx.strokeStyle = 'rgba(195, 215, 235, 0.38)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < this.snowflakes.length; i++) {
          const f = this.snowflakes[i];
          const y = ((f.y + t * f.vy * 8.5) % 1) * height;
          const x = ((f.x + t * f.vx * 5.2) % 1) * width;
          ctx.moveTo(x, y);
          ctx.lineTo(x + 9, y + 22);
        }
        ctx.stroke();

        // Occasional distant lightning flash
        const flashPhase = (t * 0.43) % 4.5;
        if (flashPhase < 0.08 || (flashPhase > 0.14 && flashPhase < 0.2)) {
          ctx.fillStyle = 'rgba(215, 230, 255, 0.22)';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.restore();
        return;
      }

      if (weather === 'sleet') {
        ctx.save();
        ctx.strokeStyle = 'rgba(225, 238, 248, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < this.snowflakes.length; i++) {
          const f = this.snowflakes[i];
          const y = ((f.y + t * f.vy * 3.4) % 1) * height;
          const x = ((f.x + t * f.vx * 4.8) % 1) * width;
          ctx.moveTo(x, y);
          ctx.lineTo(x + 7, y + 6);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (weather === 'embers') {
        ctx.save();
        // Subtle pulsing forge glow along the bottom horizon
        const pulse = 0.08 + Math.sin(t * 2.2) * 0.03;
        const hg = ctx.createLinearGradient(0, height * 0.68, 0, height);
        hg.addColorStop(0, 'rgba(255, 92, 32, 0)');
        hg.addColorStop(1, `rgba(255, 86, 28, ${pulse})`);
        ctx.fillStyle = hg;
        ctx.fillRect(0, height * 0.68, width, height * 0.32);

        // Rising glowing embers & drifting ash
        for (let i = 0; i < this.snowflakes.length; i++) {
          const f = this.snowflakes[i];
          const isEmber = i % 3 !== 0;
          const y = isEmber
            ? (1 - ((f.y + t * f.vy * 1.35) % 1)) * height
            : ((f.y + t * f.vy * 0.7) % 1) * height;
          const x = ((f.x + t * f.vx * 0.8 + Math.sin(t * 1.1 + f.sway) * 0.014) % 1 + 1) % 1 * width;
          ctx.globalAlpha = isEmber ? 0.45 + 0.35 * Math.sin(t * 5 + i) : 0.28;
          ctx.fillStyle = isEmber ? (i % 2 === 0 ? '#ff9d3b' : '#ff5a26') : '#382a28';
          ctx.beginPath();
          ctx.arc(x, y, isEmber ? f.r * 0.9 : f.r * 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        return;
      }

      // Default: clear meadow (calm) or aurora frost motes
      this.drawSnowflakes(ctx, t, weather === 'clear');
    }

    drawSnowflakes(ctx, t, calm = false) {
      const { width, height } = this;
      const spdMult = calm ? 0.38 : 1.0;
      const limit = calm ? Math.floor(this.snowflakes.length * 0.4) : this.snowflakes.length;
      ctx.save();
      for (let i = 0; i < limit; i++) {
        const f = this.snowflakes[i];
        const y = ((f.y + t * f.vy * spdMult) % 1) * height;
        const x = ((f.x + t * f.vx * spdMult + Math.sin(t * 0.65 + f.sway) * 0.008) % 1 + 1) % 1 * width;
        ctx.globalAlpha = calm ? f.a * 0.55 : f.a;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawCurrentRadiusGuide(ctx, state) {
      const obj = state.objectives[state.objectiveIndex];
      if (!obj) return;

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, obj.radius, 0, Math.PI * 2);
      ctx.strokeStyle = obj.type === 'dock' ? 'rgba(30, 168, 122, 0.34)' : 'rgba(244, 88, 30, 0.24)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, state.r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    drawObjectives(ctx, state) {
      const time = state.time;

      state.objectives.forEach((obj, idx) => {
        const done = idx < state.objectiveIndex;
        const active = idx === state.objectiveIndex;
        if (done) {
          if (obj.type === 'beacon') {
            const x = Math.cos(obj.angle) * obj.radius;
            const y = Math.sin(obj.angle) * obj.radius;
            ctx.beginPath();
            ctx.arc(x, y, 16, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(30, 168, 122, 0.16)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(30, 168, 122, 0.5)';
            ctx.lineWidth = 2;
            ctx.stroke();
          } else if (obj.type === 'gate') {
            ctx.beginPath();
            ctx.arc(0, 0, obj.radius, obj.angle - obj.arcSpan * 0.5, obj.angle + obj.arcSpan * 0.5);
            ctx.strokeStyle = 'rgba(30, 168, 122, 0.22)';
            ctx.lineWidth = obj.halfWidth * 1.1;
            ctx.stroke();
          }
          return;
        }

        if (!active && idx > state.objectiveIndex + 1) return;
        const alpha = active ? 1 : 0.3;
        const pulse = active ? 0.5 + 0.5 * Math.sin(time * 5.2) : 0;

        ctx.save();
        ctx.globalAlpha = alpha;

        if (obj.type === 'gate') {
          const rIn = obj.radius - obj.halfWidth;
          const rOut = obj.radius + obj.halfWidth;
          const a0 = obj.angle - obj.arcSpan * 0.5;
          const a1 = obj.angle + obj.arcSpan * 0.5;

          ctx.beginPath();
          ctx.arc(0, 0, rOut, a0, a1);
          ctx.arc(0, 0, rIn, a1, a0, true);
          ctx.closePath();
          ctx.fillStyle = active ? `rgba(244, 88, 30, ${0.18 + pulse * 0.14})` : 'rgba(244, 88, 30, 0.1)';
          ctx.fill();
          ctx.lineWidth = active ? 3.2 : 1.8;
          ctx.strokeStyle = active ? '#f4581e' : 'rgba(244, 88, 30, 0.7)';
          ctx.stroke();

          const mx = Math.cos(obj.angle);
          const my = Math.sin(obj.angle);
          [rIn, rOut].forEach((pr) => {
            ctx.beginPath();
            ctx.arc(mx * pr, my * pr, 6, 0, Math.PI * 2);
            ctx.fillStyle = active ? '#ffde73' : '#f4581e';
            ctx.fill();
            ctx.strokeStyle = '#1d2329';
            ctx.lineWidth = 2;
            ctx.stroke();
          });

          if (active) {
            ctx.save();
            ctx.translate(mx * obj.radius, my * obj.radius);
            ctx.rotate(obj.angle + Math.PI * 0.5);
            ctx.fillStyle = '#fff';
            ctx.font = '800 13px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(obj.label || 'GATE', 0, -2);
            ctx.restore();
          }
        } else if (obj.type === 'beacon') {
          const x = Math.cos(obj.angle) * obj.radius;
          const y = Math.sin(obj.angle) * obj.radius;
          const rad = obj.radiusTol;

          if (active) {
            ctx.beginPath();
            ctx.arc(x, y, rad + ((time * 28) % 24), 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(244, 88, 30, ${0.42 - ((time * 28) % 24) / 60})`;
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fillStyle = active ? `rgba(244, 88, 30, ${0.18 + pulse * 0.14})` : 'rgba(244, 88, 30, 0.08)';
          ctx.fill();
          ctx.lineWidth = active ? 3 : 1.5;
          ctx.strokeStyle = '#f4581e';
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.fillStyle = active ? '#ffde73' : '#f4581e';
          ctx.fill();
          ctx.strokeStyle = '#1d2329';
          ctx.lineWidth = 2;
          ctx.stroke();

          if (active) {
            ctx.font = '800 12px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#1d2329';
            ctx.fillText(obj.label || 'BEACON', x, y - rad - 10);
          }
        } else if (obj.type === 'hold') {
          const rIn = obj.radius - obj.halfWidth;
          const rOut = obj.radius + obj.halfWidth;
          const inBand = state.inHoldBand;
          const holdPct = clamp(state.holdProgress / obj.holdDuration, 0, 1);

          ctx.beginPath();
          ctx.arc(0, 0, rOut, 0, Math.PI * 2);
          ctx.arc(0, 0, rIn, Math.PI * 2, 0, true);
          ctx.closePath();
          ctx.fillStyle = inBand
            ? 'rgba(30, 168, 122, 0.24)'
            : `rgba(217, 119, 20, ${0.12 + pulse * 0.06})`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(0, 0, rIn, 0, Math.PI * 2);
          ctx.strokeStyle = inBand ? '#1ea87a' : '#d97714';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, rOut, 0, Math.PI * 2);
          ctx.stroke();

          if (holdPct > 0.005) {
            ctx.beginPath();
            ctx.arc(0, 0, obj.radius, -Math.PI * 0.5, -Math.PI * 0.5 + holdPct * Math.PI * 2);
            ctx.strokeStyle = '#1ea87a';
            ctx.lineWidth = obj.halfWidth * 1.15;
            ctx.globalAlpha = 0.38;
            ctx.stroke();
            ctx.globalAlpha = alpha;
          }

          if (active) {
            ctx.font = '800 13px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#1d2329';
            ctx.fillText(inBand ? `LOCK ${Math.round(holdPct * 100)}%` : obj.label, 0, obj.radius);
          }
        } else if (obj.type === 'dock') {
          const rIn = obj.radius - obj.halfWidth;
          const rOut = obj.radius + obj.halfWidth;
          const a0 = obj.angle - obj.arcSpan * 0.5;
          const a1 = obj.angle + obj.arcSpan * 0.5;
          const pct = clamp(state.holdProgress / obj.holdDuration, 0, 1);

          ctx.beginPath();
          ctx.arc(0, 0, rOut, a0, a1);
          ctx.arc(0, 0, rIn, a1, a0, true);
          ctx.closePath();
          ctx.fillStyle = state.inHoldBand ? 'rgba(30, 168, 122, 0.38)' : `rgba(30, 168, 122, ${0.18 + pulse * 0.1})`;
          ctx.fill();
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = '#16875f';
          ctx.stroke();

          if (pct > 0.005) {
            ctx.beginPath();
            ctx.arc(0, 0, obj.radius, a0, a0 + (a1 - a0) * pct);
            ctx.strokeStyle = '#6cf0bf';
            ctx.lineWidth = 10;
            ctx.stroke();
          }

          const mx = Math.cos(obj.angle) * obj.radius;
          const my = Math.sin(obj.angle) * obj.radius;
          ctx.font = '800 13px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#132a22';
          ctx.fillText(state.inHoldBand ? 'BRAKING LOCK' : obj.label, mx, my);
        }

        ctx.restore();
      });
    }

    drawPylons(ctx, state) {
      state.level.pylons.forEach((p) => {
        const x = Math.cos(p.angle) * p.radius;
        const y = Math.sin(p.angle) * p.radius;

        ctx.save();
        ctx.beginPath();
        ctx.arc(x + 8, y + 10, p.size + 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(20, 24, 28, 0.3)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(x, y, p.size + 8, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(217, 56, 41, 0.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = '#252c34';
        ctx.fill();
        ctx.clip();
        ctx.fillStyle = '#e8ad2c';
        for (let s = -p.size * 2; s < p.size * 2; s += 11) {
          ctx.beginPath();
          ctx.moveTo(x + s - 5, y - p.size - 4);
          ctx.lineTo(x + s + 1, y - p.size - 4);
          ctx.lineTo(x + s - 14, y + p.size + 4);
          ctx.lineTo(x + s - 20, y + p.size + 4);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        ctx.beginPath();
        ctx.arc(x, y, p.size * 0.72, 0, Math.PI * 2);
        ctx.fillStyle = '#4c5763';
        ctx.fill();
        ctx.strokeStyle = '#191e24';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, y, p.size * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = '#d93829';
        ctx.fill();
        ctx.strokeStyle = '#191e24';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.strokeStyle = '#171b20';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      });
    }

    drawCounterBooms(ctx, state) {
      state.booms.forEach((b) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, (b.innerR + b.outerR) * 0.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(29, 35, 41, 0.14)';
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 12]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.rotate(b.angle);

        ctx.fillStyle = 'rgba(18, 22, 26, 0.25)';
        ctx.fillRect(b.innerR + 6, -b.width * 0.5 + 8, b.outerR - b.innerR, b.width);

        ctx.fillStyle = '#323b45';
        ctx.strokeStyle = '#161b20';
        ctx.lineWidth = 2.2;
        ctx.fillRect(b.innerR, -b.width * 0.5, b.outerR - b.innerR, b.width);
        ctx.strokeRect(b.innerR, -b.width * 0.5, b.outerR - b.innerR, b.width);

        ctx.save();
        ctx.beginPath();
        ctx.rect(b.innerR + 2, -b.width * 0.5 + 2, b.outerR - b.innerR - 4, b.width - 4);
        ctx.clip();
        ctx.fillStyle = '#d93829';
        for (let x = b.innerR - 12; x < b.outerR + 12; x += 20) {
          ctx.beginPath();
          ctx.moveTo(x, -b.width);
          ctx.lineTo(x + 9, -b.width);
          ctx.lineTo(x - 2, b.width);
          ctx.lineTo(x - 11, b.width);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        [b.innerR, b.outerR].forEach((er) => {
          ctx.beginPath();
          ctx.arc(er, 0, b.width * 0.56, 0, Math.PI * 2);
          ctx.fillStyle = '#f2c45a';
          ctx.fill();
          ctx.strokeStyle = '#161b20';
          ctx.lineWidth = 2;
          ctx.stroke();
        });

        ctx.restore();
      });
    }

    drawSteamVents(ctx, state) {
      state.steamVents.forEach((v) => {
        const a0 = v.angle - v.halfArc;
        const a1 = v.angle + v.halfArc;

        const nx = Math.cos(v.angle) * v.innerR;
        const ny = Math.sin(v.angle) * v.innerR;
        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(v.angle);
        ctx.fillStyle = '#4a535d';
        ctx.strokeStyle = '#181c20';
        ctx.lineWidth = 2;
        ctx.fillRect(-10, -14, 20, 28);
        ctx.strokeRect(-10, -14, 20, 28);
        ctx.fillStyle = v.state === 'active' ? '#ff6a3d' : v.state === 'telegraph' ? '#f2c45a' : '#2a3036';
        ctx.fillRect(-3, -9, 6, 18);
        ctx.restore();

        if (v.state === 'telegraph') {
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, 0, v.outerR, a0, a1);
          ctx.arc(0, 0, v.innerR, a1, a0, true);
          ctx.closePath();
          ctx.fillStyle = `rgba(242, 196, 90, ${0.14 + v.telegraphRatio * 0.18})`;
          ctx.fill();
          ctx.strokeStyle = 'rgba(217, 119, 20, 0.72)';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.restore();
        } else if (v.state === 'active') {
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, 0, v.outerR, a0, a1);
          ctx.arc(0, 0, v.innerR, a1, a0, true);
          ctx.closePath();
          const sg = ctx.createRadialGradient(0, 0, v.innerR, 0, 0, v.outerR);
          sg.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
          sg.addColorStop(0.65, 'rgba(220, 232, 238, 0.62)');
          sg.addColorStop(1, 'rgba(255, 255, 255, 0.18)');
          ctx.fillStyle = sg;
          ctx.fill();
          ctx.strokeStyle = 'rgba(217, 56, 41, 0.65)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        }
      });
    }

    drawArcHazards(ctx, state) {
      state.arcs.forEach((arc) => {
        const a0 = arc.angle - arc.arcSpan * 0.5;
        const a1 = arc.angle + arc.arcSpan * 0.5;
        const x0 = Math.cos(a0) * arc.radius;
        const y0 = Math.sin(a0) * arc.radius;
        const x1 = Math.cos(a1) * arc.radius;
        const y1 = Math.sin(a1) * arc.radius;

        [[x0, y0], [x1, y1]].forEach(([px, py]) => {
          ctx.beginPath();
          ctx.arc(px, py, 10, 0, Math.PI * 2);
          ctx.fillStyle = '#33404c';
          ctx.fill();
          ctx.strokeStyle = '#14191e';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = arc.state === 'active' ? '#58e3ff' : arc.state === 'telegraph' ? '#f2c45a' : '#7b8b9c';
          ctx.fill();
        });

        if (arc.state === 'telegraph') {
          ctx.beginPath();
          ctx.arc(0, 0, arc.radius, a0, a1);
          ctx.strokeStyle = 'rgba(242, 196, 90, 0.65)';
          ctx.lineWidth = 3;
          ctx.setLineDash([6, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (arc.state === 'active') {
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 212, 255, 0.45)';
          ctx.lineWidth = 14;
          ctx.beginPath();
          ctx.arc(0, 0, arc.radius, a0, a1);
          ctx.stroke();

          ctx.beginPath();
          const segs = 12;
          for (let i = 0; i <= segs; i++) {
            const aa = lerp(a0, a1, i / segs);
            const jit = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * 16;
            const rr = arc.radius + jit;
            if (i === 0) ctx.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
            else ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
          }
          ctx.strokeStyle = '#e6fbff';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.restore();
        }
      });
    }

    drawWindStreaks(ctx, state) {
      const a = state.windAngle;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      ctx.save();
      ctx.globalAlpha = Math.min(0.65, state.windActive * 0.62);
      ctx.strokeStyle = '#ffffff';
      ctx.lineCap = 'round';
      for (let i = 0; i < 16; i++) {
        const phase = ((state.time * 420 + i * 97) % 760) - 380;
        const lane = ((i * 53) % 620) - 310;
        const sx = cos * phase - sin * lane;
        const sy = sin * phase + cos * lane;
        const len = 36 + (i % 4) * 14;
        ctx.lineWidth = i % 3 === 0 ? 2.8 : 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + cos * len, sy + sin * len);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawTrail(ctx, state) {
      const trail = state.trail;
      if (trail.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        const p0 = trail[i - 1];
        const p1 = trail[i];
        const t = i / trail.length;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        const speedTint = clamp((state.gForce - 1.5) / 4.2, 0, 1);
        const r = Math.round(lerp(255, 244, speedTint));
        const g = Math.round(lerp(255, 108, speedTint));
        const b = Math.round(lerp(255, 42, speedTint));
        ctx.strokeStyle = `rgba(${r},${g},${b},${t * 0.42})`;
        ctx.lineWidth = 2 + t * 9 * (0.45 + speedTint * 0.55);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawRotorAndCable(ctx, state) {
      const boomAngle = state.theta;
      const gx = state.gx;
      const gy = state.gy;
      const tension = state.tensionRatio;
      const isHot = tension > 0.72;
      const isCrit = tension > 0.9;

      const sx = Math.cos(boomAngle) * SHEAVE_DIST;
      const sy = Math.sin(boomAngle) * SHEAVE_DIST;

      if (!state.snapped) {
        const dx = gx - sx;
        const dy = gy - sy;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = -dy / dist;
        const ny = dx / dist;

        ctx.save();
        const elev = 6 + clamp(state.gForce * 2.2, 0, 12);
        ctx.beginPath();
        ctx.moveTo(sx + 6, sy + 8);
        ctx.lineTo(gx + elev * 0.7, gy + elev);
        ctx.strokeStyle = 'rgba(20, 24, 28, 0.24)';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.restore();

        const cableColor = isCrit ? '#ff3d2e' : isHot ? '#f29a24' : '#2a323b';
        const sheenColor = isCrit ? '#ffd0a6' : isHot ? '#ffe59c' : '#8b99a8';

        ctx.save();
        ctx.beginPath();
        const swayAmp = Math.abs(state.lag || 0) * 28;
        const unstable = state.level?.cableInstability || 0;
        const segs = isHot || swayAmp > 2 || unstable > 0 ? 14 : 2;
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          let vib = 0;
          if (i > 0 && i < segs) {
            if (isHot) {
              const amp = (tension - 0.7) * 9.5;
              vib += Math.sin(u * Math.PI) * Math.sin(state.time * 65 + u * 18) * amp;
            }
            if (swayAmp > 2) {
              vib += Math.sin(u * Math.PI) * Math.sign(state.lag) * swayAmp;
            }
            if (unstable > 0) {
              vib += Math.sin(u * Math.PI * 2) * Math.sin(state.time * 24 + u * 9) * 5.2 * unstable;
            }
          }
          const px = sx + dx * u + nx * vib;
          const py = sy + dy * u + ny * vib;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = cableColor;
        ctx.lineWidth = 4.6;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.strokeStyle = sheenColor;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([7, 7]);
        ctx.lineDashOffset = state.r * 1.4;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        const whip = state.snapTimer * 28;
        ctx.quadraticCurveTo(
          sx + Math.cos(boomAngle + 0.6) * 48,
          sy + Math.sin(boomAngle + 0.6) * 48,
          sx + Math.cos(boomAngle - Math.sin(whip) * 0.7) * 86,
          sy + Math.sin(boomAngle - Math.sin(whip) * 0.7) * 86
        );
        ctx.strokeStyle = '#ff4b38';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.rotate(boomAngle);

      // Boom arm drop shadow (tail counterweight through main sheave)
      ctx.fillStyle = 'rgba(18, 22, 26, 0.28)';
      ctx.fillRect(-52 + 7, -15 + 9, SHEAVE_DIST + 64, 30);

      // Rear steel counterweight block (balances the spinning centrifuge arm!)
      ctx.fillStyle = '#38434e';
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-54, -18, 30, 36, 5);
      ctx.fill();
      ctx.stroke();
      // Amber counterweight hazard band
      ctx.fillStyle = '#e6aa28';
      ctx.fillRect(-51, -14, 7, 28);
      ctx.fillStyle = '#1b2128';
      ctx.font = '700 7px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.save();
      ctx.translate(-35, 0);
      ctx.rotate(-Math.PI * 0.5);
      ctx.fillStyle = '#f3efe6';
      ctx.fillText('4.2T', 0, 0);
      ctx.restore();

      // Main riveted steel lattice boom fork holding the dual sheaves
      ctx.fillStyle = '#2d353e';
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-24, -15, SHEAVE_DIST + 34, 30, 8);
      ctx.fill();
      ctx.stroke();

      // Twin reciprocating hydraulic tension pistons flanking the boom base
      const pistonExt = clamp(tension * 7, 0, 7) + (state.braking ? 2.5 : 0);
      [-14, 14].forEach((py) => {
        // Outer cylinder sleeve
        ctx.fillStyle = '#475563';
        ctx.fillRect(-16, py - 2.6, 16, 5.2);
        // Chrome sliding piston rod
        ctx.fillStyle = '#d6e2eb';
        ctx.fillRect(-1 + pistonExt * 0.35, py - 1.3, 12, 2.6);
      });

      // Tension compression coil spring visibly compressing as load climbs!
      const springComp = clamp(tension, 0, 1);
      ctx.strokeStyle = isCrit ? '#ff6438' : isHot ? '#f2c45a' : '#8ea2b3';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const sStart = 8;
      const sEnd = 28 - springComp * 7;
      for (let i = 0; i <= 6; i++) {
        const sx2 = lerp(sStart, sEnd, i / 6);
        const sy2 = i % 2 === 0 ? -4.5 : 4.5;
        if (i === 0) ctx.moveTo(sx2, 0);
        else ctx.lineTo(sx2, sy2);
      }
      ctx.stroke();

      // Internal cable line running from winch drum over deflector roller to main brass sheave
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(SHEAVE_DIST, -SHEAVE_RADIUS * 0.65);
      ctx.strokeStyle = '#7e8fa1';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Inline brass deflector guide sheave
      ctx.save();
      ctx.translate(22, -7);
      ctx.rotate(-state.sheaveAngle * 1.45);
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = '#c49635';
      ctx.fill();
      ctx.strokeStyle = '#1c180f';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(4, 0);
      ctx.strokeStyle = '#5c410d';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(SHEAVE_DIST, 0);
      ctx.rotate(state.sheaveAngle);
      ctx.beginPath();
      ctx.arc(0, 0, SHEAVE_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = isCrit ? '#ff6438' : '#d4a23c';
      ctx.fill();
      ctx.strokeStyle = '#1c180f';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, SHEAVE_RADIUS - 3.6, 0, Math.PI * 2);
      ctx.strokeStyle = '#735314';
      ctx.lineWidth = 2;
      ctx.stroke();

      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (SHEAVE_RADIUS - 4), Math.sin(a) * (SHEAVE_RADIUS - 4));
        ctx.strokeStyle = '#5c410d';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#252b32';
      ctx.fill();
      ctx.restore();

      const level = state.level;
      const reeledRatio = 1 - clamp((state.r - level.minRadius) / (level.maxRadius - level.minRadius), 0, 1);
      const drumOuterR = 17 + reeledRatio * 13;

      ctx.beginPath();
      ctx.arc(0, 0, 33, 0, Math.PI * 2);
      ctx.fillStyle = '#262d35';
      ctx.fill();
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, drumOuterR, 0, Math.PI * 2);
      ctx.fillStyle = '#566370';
      ctx.fill();
      for (let rr = 18; rr < drumOuterR; rr += 3.2) {
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(220, 232, 242, 0.28)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#38434e';
      ctx.fill();
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#f2c45a';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(5, -4);
      ctx.lineTo(5, 4);
      ctx.closePath();
      ctx.fill();

      const lampColor = isCrit ? '#ff3324' : state.centrifugeActive === false ? '#e99a1c' : state.braking ? '#f2c45a' : isHot ? '#f4861e' : '#2dd496';
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = lampColor;
      ctx.fill();
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();

      // Subtle selection / hover reticle around central Centrifuge Hub
      if (state.selectedMachine === 'centrifuge' || state.hoverMachine === 'centrifuge') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 68, 0, Math.PI * 2);
        ctx.strokeStyle = state.centrifugeActive === false ? 'rgba(233, 154, 28, 0.8)' : 'rgba(242, 196, 90, 0.72)';
        ctx.lineWidth = state.hoverMachine === 'centrifuge' ? 2.6 : 1.8;
        ctx.setLineDash([10, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    drawGondola(ctx, state) {
      const gx = state.gx;
      const gy = state.gy;
      const angle = state.gondolaAngle;
      const invulnBlink = state.invuln > 0 && Math.floor(state.invuln * 18) % 2 === 0;
      const lift = clamp(state.gForce * 2.4, 2, 14);
      const scaleLift = 1 + lift * 0.011;

      ctx.save();
      ctx.translate(gx + lift * 0.85, gy + lift * 1.15);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.roundRect(-14, -18, 28, 36, 9);
      ctx.fillStyle = 'rgba(18, 22, 26, 0.28)';
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(angle);
      ctx.scale(scaleLift, scaleLift);
      if (invulnBlink) ctx.globalAlpha = 0.55;

      ctx.fillStyle = '#2d353e';
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 2;
      ctx.fillRect(-19, -5, 9, 10);
      ctx.strokeRect(-19, -5, 9, 10);

      ctx.fillStyle = '#252c34';
      ctx.fillRect(-8, -22, 12, 5);
      ctx.fillRect(-8, 17, 12, 5);

      const bodyGrad = ctx.createLinearGradient(-14, -16, 14, 16);
      bodyGrad.addColorStop(0, '#ff7d45');
      bodyGrad.addColorStop(0.55, '#f4581e');
      bodyGrad.addColorStop(1, '#b8360a');
      ctx.beginPath();
      ctx.roundRect(-14, -18, 28, 36, 9);
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#1a1f24';
      ctx.stroke();

      ctx.fillStyle = '#f3efe6';
      ctx.fillRect(-6, -15, 7, 30);

      ctx.beginPath();
      ctx.roundRect(1, -11, 10, 22, 5);
      ctx.fillStyle = '#1f2b36';
      ctx.fill();
      ctx.strokeStyle = '#14191e';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.roundRect(3, -8, 3.2, 12, 2);
      ctx.fillStyle = 'rgba(200, 235, 255, 0.52)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(-10, 0, 3, 0, Math.PI * 2);
      ctx.fillStyle = state.braking ? '#ffde59' : '#6cf0bf';
      ctx.fill();

      ctx.restore();
    }

    drawDiegeticMeter(ctx, state) {
      const obj = state.objectives[state.objectiveIndex];
      if (!obj || state.snapped || (obj.type !== 'hold' && obj.type !== 'dock')) return;

      const x = state.gx;
      const y = state.gy - 34;
      const inBand = state.inHoldBand;

      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(24, 29, 35, 0.88)';
      ctx.beginPath();
      ctx.roundRect(-34, -11, 68, 20, 6);
      ctx.fill();
      ctx.strokeStyle = inBand ? '#1ea87a' : '#f2c45a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = inBand ? '#7df0c7' : '#fff';
      let txt = `${state.gForce.toFixed(1)}G`;
      if (obj.type === 'hold') {
        if (state.gForce < obj.minG) txt = '▲ SPIN';
        else if (state.gForce > obj.maxG) txt = '▼ BRAKE';
        else txt = '✓ HOLD';
      } else if (obj.type === 'dock') {
        if (state.gForce > obj.maxG) txt = '▼ BRAKE';
        else txt = '✓ DOCK';
      }
      ctx.fillText(txt, 0, -1);
      ctx.restore();
    }

    drawParticles(ctx, state) {
      for (let i = 0; i < state.particles.length; i++) {
        const p = state.particles[i];
        const a = clamp(p.life / p.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        if (p.kind === 'ring') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size + (1 - a) * 34, 0, Math.PI * 2);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3 * a + 1;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.45 + a * 0.55), 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();
        }
        ctx.restore();
      }
    }

    drawCallouts(ctx, state) {
      state.callouts.forEach((c) => {
        const a = clamp(c.life / c.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = '800 18px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(20, 24, 28, 0.85)';
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      });
    }
  }

  window.GameRenderer = GameRenderer;
})();
