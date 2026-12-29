/* Core simulation, physics, input, progression & UI controller for SHEAVE */
(function () {
  const STORAGE_KEY = 'sheave_progress_v1';
  const FIXED_DT = 1 / 120;
  const G_SCALE = 520;
  const I_HUB = 3200; // Effective hub inertia so reeling in gives thrilling, controllable whip speedup
  const GONDOLA_RADIUS = 16;

  function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function angleDiff(a, b) {
    return Math.abs(normAngle(a - b));
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function distPointToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  class CentrifugeGame {
    constructor() {
      this.canvas = document.getElementById('gameCanvas');
      this.renderer = new window.GameRenderer(this.canvas);
      this.sound = new window.SoundEngine();

      this.levels = window.LEVELS;
      this.progress = this.loadProgress();
      this.selectedLevelIdx = clamp(this.progress.highestUnlocked - 1, 0, this.levels.length - 1);

      this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'complete' | 'failed'
      this.rafId = null;
      this.lastFrameTime = 0;
      this.accumulator = 0;

      // Active input flags
      this.keys = {
        cw: false,
        ccw: false,
        reelIn: false,
        reelOut: false,
        brake: false
      };
      this.touchControls = {
        cw: false,
        ccw: false,
        reelIn: false,
        reelOut: false,
        brake: false
      };
      this.wheelWinchImpulse = 0;

      // Simulation state
      this.state = null;
      this.bannerTimer = 0;
      this.lockTickAccum = 0;

      this.bindDOM();
      this.bindEvents();
      this.initStateForLevel(this.selectedLevelIdx, true);
      this.renderer.resize();
      this.renderLevelGrid();
      this.updateAudioIcons();
      this.startLoop();
    }

    bindDOM() {
      this.elHud = document.getElementById('hud');
      this.elDeck = document.getElementById('controlDeck');
      this.elBanner = document.getElementById('liveBanner');

      this.elLevelBadge = document.getElementById('hudLevelBadge');
      this.elLevelName = document.getElementById('hudLevelName');
      this.elObjective = document.getElementById('hudObjective');
      this.elTimer = document.getElementById('hudTimer');
      this.elIntegrity = document.getElementById('hudIntegrity');
      this.elGForce = document.getElementById('hudGForce');
      this.elCable = document.getElementById('hudCable');
      this.elStressBar = document.getElementById('hudStressBar');

      this.elTitleOverlay = document.getElementById('titleOverlay');
      this.elPauseOverlay = document.getElementById('pauseOverlay');
      this.elCompleteOverlay = document.getElementById('completeOverlay');
      this.elFailOverlay = document.getElementById('failOverlay');

      this.elLevelGrid = document.getElementById('levelGrid');
      this.elTotalStars = document.getElementById('totalStarsLabel');
      this.elBtnTitleMute = document.getElementById('btnTitleMute');
      this.elIconSoundOn = document.getElementById('iconSoundOn');
      this.elIconSoundOff = document.getElementById('iconSoundOff');

      this.elCompleteEyebrow = document.getElementById('completeEyebrow');
      this.elCompleteTitle = document.getElementById('completeTitle');
      this.elCompleteStars = document.getElementById('completeStars');
      this.elStatTime = document.getElementById('statTime');
      this.elStatPeakG = document.getElementById('statPeakG');
      this.elStatHull = document.getElementById('statHull');
      this.elCompleteNote = document.getElementById('completeNote');
      this.elBtnNextLevel = document.getElementById('btnNextLevel');

      this.elFailTitle = document.getElementById('failTitle');
      this.elFailReason = document.getElementById('failReason');
      this.elFailProgress = document.getElementById('failProgress');
      this.elFailPeakG = document.getElementById('failPeakG');
      this.elFailTime = document.getElementById('failTime');
    }

    bindEvents() {
      window.addEventListener('resize', () => this.renderer.resize());

      // Keyboard controls
      window.addEventListener('keydown', (e) => {
        const k = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) {
          e.preventDefault();
        }
        this.sound.unlock();

        if (k === 'KeyD' || k === 'ArrowRight') this.keys.cw = true;
        if (k === 'KeyA' || k === 'ArrowLeft') this.keys.ccw = true;
        if (k === 'KeyW' || k === 'ArrowUp') this.keys.reelIn = true;
        if (k === 'KeyS' || k === 'ArrowDown') this.keys.reelOut = true;
        if (k === 'Space') this.keys.brake = true;

        if (!e.repeat) {
          if (k === 'KeyM') this.toggleMute();
          if (k === 'KeyP' && (this.mode === 'playing' || this.mode === 'paused')) {
            this.togglePause();
          }
          if (k === 'Escape') {
            if (this.mode === 'playing') this.togglePause();
            else if (this.mode === 'paused') this.showTitle();
          }
          if (k === 'KeyR' && (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'failed' || this.mode === 'complete')) {
            this.startLevel(this.selectedLevelIdx);
          }
          if (k === 'Enter' && this.mode === 'title') {
            this.startLevel(this.selectedLevelIdx);
          }
        }
        this.syncControlButtonVisuals();
      }, { passive: false });

      window.addEventListener('keyup', (e) => {
        const k = e.code;
        if (k === 'KeyD' || k === 'ArrowRight') this.keys.cw = false;
        if (k === 'KeyA' || k === 'ArrowLeft') this.keys.ccw = false;
        if (k === 'KeyW' || k === 'ArrowUp') this.keys.reelIn = false;
        if (k === 'KeyS' || k === 'ArrowDown') this.keys.reelOut = false;
        if (k === 'Space') this.keys.brake = false;
        this.syncControlButtonVisuals();
      });

      window.addEventListener('blur', () => {
        Object.keys(this.keys).forEach((k) => { this.keys[k] = false; });
        Object.keys(this.touchControls).forEach((k) => { this.touchControls[k] = false; });
        this.syncControlButtonVisuals();
      });

      // Mouse wheel smoothly reels cable in/out
      this.canvas.addEventListener('wheel', (e) => {
        if (this.mode !== 'playing') return;
        e.preventDefault();
        this.sound.unlock();
        this.wheelWinchImpulse = clamp(this.wheelWinchImpulse + e.deltaY * 0.55, -210, 210);
      }, { passive: false });

      // Tactile bottom button bindings (supports multi-touch!)
      document.querySelectorAll('[data-control]').forEach((btn) => {
        const ctrl = btn.getAttribute('data-control');
        const setPressed = (down, e) => {
          if (e) e.preventDefault();
          this.sound.unlock();
          this.touchControls[ctrl] = down;
          btn.classList.toggle('active', down);
        };
        btn.addEventListener('pointerdown', (e) => {
          btn.setPointerCapture?.(e.pointerId);
          setPressed(true, e);
        });
        btn.addEventListener('pointerup', (e) => setPressed(false, e));
        btn.addEventListener('pointercancel', (e) => setPressed(false, e));
        btn.addEventListener('lostpointercapture', () => setPressed(false));
      });

      // UI action buttons
      document.getElementById('btnPlay').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.startLevel(this.selectedLevelIdx);
      });
      this.elBtnTitleMute.addEventListener('click', () => this.toggleMute());
      document.getElementById('btnMute').addEventListener('click', () => this.toggleMute());
      document.getElementById('btnRestart').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.startLevel(this.selectedLevelIdx);
      });
      document.getElementById('btnPause').addEventListener('click', () => {
        this.sound.unlock();
        this.togglePause();
      });
      document.getElementById('btnMenuFromHud').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.showTitle();
      });
      document.getElementById('btnResume').addEventListener('click', () => this.togglePause());
      document.getElementById('btnPauseRestart').addEventListener('click', () => this.startLevel(this.selectedLevelIdx));
      document.getElementById('btnPauseMenu').addEventListener('click', () => this.showTitle());

      this.elBtnNextLevel.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        const next = this.selectedLevelIdx + 1;
        if (next < this.levels.length) this.startLevel(next);
        else this.showTitle();
      });
      document.getElementById('btnReplayLevel').addEventListener('click', () => this.startLevel(this.selectedLevelIdx));
      document.getElementById('btnCompleteMenu').addEventListener('click', () => this.showTitle());

      document.getElementById('btnRetry').addEventListener('click', () => this.startLevel(this.selectedLevelIdx));
      document.getElementById('btnFailMenu').addEventListener('click', () => this.showTitle());
    }

    syncControlButtonVisuals() {
      const map = {
        ctrlCCW: this.keys.ccw || this.touchControls.ccw,
        ctrlCW: this.keys.cw || this.touchControls.cw,
        ctrlIn: this.keys.reelIn || this.touchControls.reelIn,
        ctrlOut: this.keys.reelOut || this.touchControls.reelOut,
        ctrlBrake: this.keys.brake || this.touchControls.brake
      };
      Object.entries(map).forEach(([id, active]) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('active', !!active);
      });
    }

    loadProgress() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            highestUnlocked: clamp(parsed.highestUnlocked || 1, 1, this.levels.length),
            stars: Array.isArray(parsed.stars) ? parsed.stars : [0, 0, 0, 0, 0],
            bestTimes: Array.isArray(parsed.bestTimes) ? parsed.bestTimes : [null, null, null, null, null]
          };
        }
      } catch (_) {}
      return {
        highestUnlocked: 1,
        stars: [0, 0, 0, 0, 0],
        bestTimes: [null, null, null, null, null]
      };
    }

    saveProgress() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
      } catch (_) {}
    }

    renderLevelGrid() {
      this.elLevelGrid.innerHTML = '';
      let totalStars = 0;
      this.levels.forEach((lv, idx) => {
        const unlocked = idx + 1 <= this.progress.highestUnlocked;
        const stars = this.progress.stars[idx] || 0;
        totalStars += stars;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'level-tile' + (idx === this.selectedLevelIdx ? ' selected' : '');
        btn.disabled = !unlocked;
        btn.setAttribute('role', 'listitem');
        btn.innerHTML = `
          <span class="tile-num">${lv.code}</span>
          <span class="tile-name">${lv.shortName}</span>
          <span class="tile-stars">${unlocked ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '🔒'}</span>
        `;
        btn.addEventListener('click', () => {
          if (!unlocked) return;
          this.sound.unlock();
          this.sound.playClick();
          this.selectedLevelIdx = idx;
          this.initStateForLevel(idx, true);
          this.renderLevelGrid();
        });
        this.elLevelGrid.appendChild(btn);
      });
      this.elTotalStars.textContent = `★ ${totalStars} / ${this.levels.length * 3}`;
    }

    toggleMute() {
      this.sound.unlock();
      this.sound.toggleMute();
      this.updateAudioIcons();
    }

    updateAudioIcons() {
      const m = this.sound.muted;
      this.elIconSoundOn.classList.toggle('hidden', m);
      this.elIconSoundOff.classList.toggle('hidden', !m);
      this.elBtnTitleMute.textContent = m ? 'AUDIO: OFF' : 'AUDIO: ON';
    }

    initStateForLevel(idx, isAttract = false) {
      const level = this.levels[idx];
      const r = level.startRadius;
      const theta = level.startAngle;
      const gx = Math.cos(theta) * r;
      const gy = Math.sin(theta) * r;

      this.state = {
        level,
        time: 0,
        elapsed: 0,
        r,
        vr: 0,
        theta,
        omega: isAttract ? 1.15 : level.startOmega,
        lag: 0,
        lagVel: 0,
        sheaveAngle: 0,
        gondolaAngle: theta,
        gx,
        gy,
        prevGx: gx,
        prevGy: gy,
        prevAngle: theta,
        gForce: 0,
        peakG: 0,
        tensionRatio: 0,
        heat: 0,
        hull: level.hull,
        invuln: 0,
        braking: false,
        snapped: false,
        snapTimer: 0,
        hitstop: 0,
        shake: 0,
        objectiveIndex: 0,
        objectives: level.objectives.map((o) => ({ ...o })),
        holdProgress: 0,
        inHoldBand: false,
        booms: level.booms.map((b) => ({ ...b })),
        steamVents: level.steamVents.map((v) => ({ ...v, state: 'idle', telegraphRatio: 0 })),
        arcs: level.arcs.map((a) => ({ ...a, state: 'idle', telegraphRatio: 0 })),
        windActive: 0,
        windAngle: 0,
        trail: [],
        particles: [],
        callouts: [],
        hadHit: false
      };

      this.renderIntegrityPips();
      this.updateHUD();
    }

    renderIntegrityPips() {
      this.elIntegrity.innerHTML = '';
      const maxHull = this.state.level.hull;
      for (let i = 0; i < maxHull; i++) {
        const pip = document.createElement('span');
        pip.className = 'hull-pip' + (i >= this.state.hull ? ' lost' : '');
        this.elIntegrity.appendChild(pip);
      }
    }

    showBanner(text, variant = '', duration = 2.6) {
      this.elBanner.textContent = text;
      this.elBanner.className = 'live-banner' + (variant ? ' ' + variant : '');
      this.elBanner.classList.remove('hidden');
      this.bannerTimer = duration;
    }

    hideAllOverlays() {
      this.elTitleOverlay.classList.add('hidden');
      this.elPauseOverlay.classList.add('hidden');
      this.elCompleteOverlay.classList.add('hidden');
      this.elFailOverlay.classList.add('hidden');
    }

    startLevel(idx) {
      this.selectedLevelIdx = idx;
      this.hideAllOverlays();
      this.elHud.classList.remove('hidden');
      this.elDeck.classList.remove('hidden');
      this.wheelWinchImpulse = 0;
      this.initStateForLevel(idx, false);
      this.mode = 'playing';
      this.renderer.resize();
      this.showBanner(this.state.level.banner, '', 3.1);
    }

    showTitle() {
      this.mode = 'title';
      this.hideAllOverlays();
      this.elHud.classList.add('hidden');
      this.elDeck.classList.add('hidden');
      this.elBanner.classList.add('hidden');
      this.elTitleOverlay.classList.remove('hidden');
      this.sound.updateLoops({ active: false });
      this.initStateForLevel(this.selectedLevelIdx, true);
      this.renderLevelGrid();
    }

    togglePause() {
      if (this.mode === 'playing') {
        this.mode = 'paused';
        this.elPauseOverlay.classList.remove('hidden');
        this.sound.updateLoops({ active: false });
      } else if (this.mode === 'paused') {
        this.mode = 'playing';
        this.elPauseOverlay.classList.add('hidden');
        this.lastFrameTime = performance.now();
      }
    }

    completeLevel() {
      this.mode = 'complete';
      this.sound.updateLoops({ active: false });
      this.sound.playVictory();

      const st = this.state;
      const lv = st.level;
      let stars = 1;
      if (st.elapsed <= lv.parTime) stars = 2;
      if (st.elapsed <= lv.maxTime3Star && st.hull === lv.hull) stars = 3;

      const idx = this.selectedLevelIdx;
      this.progress.stars[idx] = Math.max(this.progress.stars[idx] || 0, stars);
      if (this.progress.bestTimes[idx] === null || st.elapsed < this.progress.bestTimes[idx]) {
        this.progress.bestTimes[idx] = st.elapsed;
      }
      if (idx + 2 > this.progress.highestUnlocked && idx + 1 < this.levels.length) {
        this.progress.highestUnlocked = idx + 2;
      }
      this.saveProgress();

      const isFinal = idx === this.levels.length - 1;
      this.elCompleteEyebrow.textContent = isFinal ? 'ALL 5 SECTORS CERTIFIED' : `${lv.code} SECTOR CLEARED`;
      this.elCompleteTitle.textContent = isFinal ? 'CENTRIFUGE MASTER' : `${lv.name.toUpperCase()} DONE`;
      this.elCompleteStars.innerHTML = [0, 1, 2]
        .map((i) => `<span class="${i < stars ? 'earned' : ''}">★</span>`)
        .join('');
      this.elStatTime.textContent = `${st.elapsed.toFixed(1)}s`;
      this.elStatPeakG.textContent = `${st.peakG.toFixed(1)}G`;
      this.elStatHull.textContent = `${st.hull}/${lv.hull}`;

      if (stars === 3) {
        this.elCompleteNote.textContent = 'Flawless engineering run — full 3-star rating!';
      } else if (stars === 2) {
        this.elCompleteNote.textContent = `3★ goal: under ${lv.maxTime3Star}s with zero hull damage.`;
      } else {
        this.elCompleteNote.textContent = `2★ goal: finish under ${lv.parTime}s.`;
      }

      this.elBtnNextLevel.textContent = isFinal ? 'FINISH & SELECT' : 'NEXT LEVEL';
      this.elCompleteOverlay.classList.remove('hidden');
      this.elBanner.classList.add('hidden');
    }

    failLevel(title, reason) {
      this.mode = 'failed';
      this.sound.updateLoops({ active: false });
      const st = this.state;
      this.elFailTitle.textContent = title;
      this.elFailReason.textContent = reason;
      this.elFailProgress.textContent = `${st.objectiveIndex} / ${st.objectives.length}`;
      this.elFailPeakG.textContent = `${st.peakG.toFixed(1)}G`;
      this.elFailTime.textContent = `${st.elapsed.toFixed(1)}s`;
      this.elFailOverlay.classList.remove('hidden');
      this.elBanner.classList.add('hidden');
    }

    spawnParticles(x, y, count, color, speed = 120, size = 3.5, life = 0.45) {
      const st = this.state;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = speed * (0.35 + Math.random() * 0.85);
        st.particles.push({
          kind: 'dot',
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: size * (0.65 + Math.random() * 0.7),
          color,
          life: life * (0.6 + Math.random() * 0.55),
          maxLife: life
        });
      }
    }

    spawnRingFlash(x, y, size, color) {
      this.state.particles.push({
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        size,
        color,
        life: 0.45,
        maxLife: 0.45
      });
    }

    addCallout(x, y, text, color = '#fff') {
      this.state.callouts.push({
        x,
        y,
        text,
        color,
        life: 0.9,
        maxLife: 0.9
      });
    }

    damageHull(reasonText, bounceFactor = -0.45) {
      const st = this.state;
      if (st.invuln > 0 || st.snapped) return;

      st.hull -= 1;
      st.hadHit = true;
      st.invuln = 1.15;
      st.hitstop = 0.055;
      st.shake = 1.0;
      st.omega *= bounceFactor;
      this.sound.playClang(1.0);
      this.spawnParticles(st.gx, st.gy, 18, '#ffde73', 210, 4, 0.45);
      this.spawnRingFlash(st.gx, st.gy, 18, '#ff5833');
      this.addCallout(st.gx, st.gy - 22, reasonText, '#ff7d66');
      this.renderIntegrityPips();

      if (st.hull <= 0) {
        this.failLevel('HULL BREACHED', 'Gondola structural integrity depleted after hazard impacts.');
      } else {
        this.showBanner(`HULL HIT · ${st.hull} LEFT`, 'danger', 1.5);
      }
    }

    stepPhysics(dt) {
      const st = this.state;
      const lv = st.level;

      // Attract-mode idle spin behind title card
      if (this.mode === 'title') {
        st.time += dt;
        st.omega = 0.95;
        st.theta = normAngle(st.theta + st.omega * dt);
        st.r = lv.startRadius + Math.sin(st.time * 0.8) * 58;
        st.gondolaAngle = st.theta - 0.06;
        st.gx = Math.cos(st.gondolaAngle) * st.r;
        st.gy = Math.sin(st.gondolaAngle) * st.r;
        st.gForce = (st.omega * st.omega * st.r) / G_SCALE;
        st.sheaveAngle += Math.cos(st.time * 0.8) * 0.04;
        st.booms.forEach((b) => { b.angle = normAngle(b.angle + b.omega * dt); });
        this.updateTrail(st);
        return;
      }

      if (this.mode !== 'playing') return;

      st.time += dt;
      if (st.snapped) {
        st.snapTimer += dt;
        this.updateParticles(st, dt);
        if (st.snapTimer > 0.72) {
          this.failLevel('CABLE SNAPPED', 'Sustained centrifugal load exceeded brass sheave rating.');
        }
        return;
      }

      if (st.hitstop > 0) {
        st.hitstop -= dt;
        this.updateParticles(st, dt);
        return;
      }

      st.elapsed += dt;
      if (st.invuln > 0) st.invuln = Math.max(0, st.invuln - dt);
      if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 3.8);

      // 1) Read merged input (keyboard + touch buttons + wheel impulse)
      const inpCW = this.keys.cw || this.touchControls.cw ? 1 : 0;
      const inpCCW = this.keys.ccw || this.touchControls.ccw ? 1 : 0;
      const inpIn = this.keys.reelIn || this.touchControls.reelIn ? 1 : 0;
      const inpOut = this.keys.reelOut || this.touchControls.reelOut ? 1 : 0;
      const braking = this.keys.brake || this.touchControls.brake;
      st.braking = braking;

      const spinDir = inpCW - inpCCW;
      let winchDir = inpOut - inpIn;

      // Wheel impulse blends cleanly into radial velocity
      if (Math.abs(this.wheelWinchImpulse) > 1) {
        winchDir += clamp(this.wheelWinchImpulse / 140, -1.2, 1.2);
        this.wheelWinchImpulse *= Math.pow(0.06, dt);
      } else {
        this.wheelWinchImpulse = 0;
      }

      // 2) Winch reel radial velocity & cable travel
      const rPrev = st.r;
      const targetVr = clamp(winchDir, -1.2, 1.2) * lv.winchMaxSpeed;
      st.vr += (targetVr - st.vr) * Math.min(1, dt * 14);
      st.r = clamp(st.r + st.vr * dt, lv.minRadius, lv.maxRadius);
      if ((st.r <= lv.minRadius && st.vr < 0) || (st.r >= lv.maxRadius && st.vr > 0)) {
        st.vr = 0;
      }
      const dr = st.r - rPrev;
      st.sheaveAngle += dr / 13;

      // 3) Conservation of Angular Momentum (L = (r^2 + I_hub) * omega)
      if (Math.abs(dr) > 0.0001) {
        const inertiaPrev = rPrev * rPrev + I_HUB;
        const inertiaNow = st.r * st.r + I_HUB;
        st.omega = clamp(st.omega * (inertiaPrev / inertiaNow), -5.4, 5.4);
      }

      // 4) Motor torque + aerodynamic drag + magnetic brake
      const radiusFactor = 0.45 + 0.55 * (st.r / 200);
      let alpha = (spinDir * lv.motorTorque) / radiusFactor;

      // Natural drag & bearing friction
      const drag = lv.dragCoeff * st.omega * Math.abs(st.omega) * Math.pow(st.r / 200, 1.15);
      alpha -= drag + st.omega * 0.14;

      if (braking) {
        const brakeForce = 4.6;
        if (Math.abs(st.omega) < brakeForce * dt) {
          st.omega = 0;
          alpha = 0;
        } else {
          alpha -= Math.sign(st.omega) * brakeForce;
        }
        if (Math.abs(st.omega) > 0.8 && Math.random() < 0.25) {
          this.spawnParticles(Math.cos(st.theta) * 42, Math.sin(st.theta) * 42, 1, '#ffcf5c', 95, 2.2, 0.2);
        }
      }

      st.omega = clamp(st.omega + alpha * dt, -5.4, 5.4);
      st.prevAngle = st.gondolaAngle;
      st.theta = normAngle(st.theta + st.omega * dt);

      // 5) Crosswind gust update
      let windTangential = 0;
      if (lv.wind) {
        const cycle = st.elapsed % lv.wind.basePeriod;
        if (cycle > lv.wind.basePeriod - lv.wind.gustDuration) {
          const p = (cycle - (lv.wind.basePeriod - lv.wind.gustDuration)) / lv.wind.gustDuration;
          st.windActive = Math.sin(p * Math.PI) * lv.wind.strength;
          st.windAngle = lv.wind.angleBase + Math.sin(st.elapsed * 0.25) * 0.2;
          const gustSide = Math.sin(st.windAngle - st.gondolaAngle);
          windTangential = gustSide * st.windActive * 0.55;
        } else {
          st.windActive = Math.max(0, st.windActive - dt * 2.5);
        }
      } else {
        st.windActive = 0;
      }

      // 6) Gondola cable swing lag (damped spring)
      const targetLag = clamp(-alpha * 0.042 + windTangential * 0.16, -0.34, 0.34);
      const springK = 36 + st.gForce * 8;
      const damper = 8.5;
      st.lagVel += ((targetLag - st.lag) * springK - st.lagVel * damper) * dt;
      st.lag = clamp(st.lag + st.lagVel * dt, -0.38, 0.38);

      st.prevGx = st.gx;
      st.prevGy = st.gy;
      st.gondolaAngle = normAngle(st.theta + st.lag);
      st.gx = Math.cos(st.gondolaAngle) * st.r;
      st.gy = Math.sin(st.gondolaAngle) * st.r;

      // 7) G-force & cable sheave tension heat
      const centripetal = (st.omega * st.omega * st.r) / G_SCALE;
      const radialStress = Math.abs(st.vr) / lv.winchMaxSpeed * 0.22;
      const windStress = Math.abs(windTangential) * 0.28;
      st.gForce = centripetal;
      if (st.gForce > st.peakG) st.peakG = st.gForce;

      const instantTension = (centripetal + radialStress + windStress) / lv.tensionLimitG;
      if (instantTension >= 1.0) {
        st.heat = Math.min(1.05, st.heat + (lv.heatRate + (instantTension - 1) * 1.45) * dt);
        if (Math.random() < 0.45) {
          this.spawnParticles(Math.cos(st.theta) * 42, Math.sin(st.theta) * 42, 1, '#ff7340', 130, 2.5, 0.22);
        }
      } else {
        st.heat = Math.max(0, st.heat - lv.coolRate * dt);
      }

      st.tensionRatio = Math.max(instantTension * 0.85, st.heat);
      if (st.heat >= 1.0) {
        st.snapped = true;
        st.snapTimer = 0;
        st.shake = 1.4;
        this.sound.playSnap();
        this.spawnParticles(Math.cos(st.theta) * 42, Math.sin(st.theta) * 42, 26, '#ffae42', 260, 4.2, 0.65);
        this.spawnParticles(st.gx, st.gy, 18, '#ff5833', 210, 4.5, 0.65);
        this.addCallout(st.gx, st.gy - 18, 'SNAP!', '#ff4c3b');
        return;
      }

      // 8) Update moving hazards
      st.booms.forEach((b) => {
        b.angle = normAngle(b.angle + b.omega * dt);
      });

      st.steamVents.forEach((v) => {
        const t = (st.elapsed + v.phase) % v.period;
        if (t < v.telegraph) {
          v.state = 'telegraph';
          v.telegraphRatio = t / v.telegraph;
        } else if (t < v.telegraph + v.activeDuration) {
          v.state = 'active';
          v.telegraphRatio = 1;
        } else {
          v.state = 'idle';
          v.telegraphRatio = 0;
        }
      });

      st.arcs.forEach((a) => {
        const t = (st.elapsed + a.phase) % a.period;
        if (t < a.telegraph) {
          a.state = 'telegraph';
          a.telegraphRatio = t / a.telegraph;
        } else if (t < a.telegraph + a.activeDuration) {
          a.state = 'active';
          a.telegraphRatio = 1;
        } else {
          a.state = 'idle';
          a.telegraphRatio = 0;
        }
      });

      // 9) Check hazard collisions
      this.checkCollisions(st);
      if (this.mode !== 'playing') return;

      // 10) Check objective progress
      this.checkObjectives(st, dt);

      // 11) Trail, particles & audio loops
      this.updateTrail(st);
      this.updateParticles(st, dt);

      this.sound.updateLoops({
        active: true,
        omegaAbs: Math.abs(st.omega),
        tensionRatio: st.tensionRatio,
        winchSpeedAbs: Math.abs(st.vr),
        braking,
        windStrength: st.windActive
      });
    }

    checkCollisions(st) {
      if (st.invuln > 0) return;

      // Static concrete pylons
      for (const p of st.level.pylons) {
        const px = Math.cos(p.angle) * p.radius;
        const py = Math.sin(p.angle) * p.radius;
        if (Math.hypot(st.gx - px, st.gy - py) < p.size + GONDOLA_RADIUS - 3) {
          this.damageHull('PYLON!', -0.45);
          return;
        }
      }

      // Sweeping counter-boom arms
      for (const b of st.booms) {
        const x1 = Math.cos(b.angle) * b.innerR;
        const y1 = Math.sin(b.angle) * b.innerR;
        const x2 = Math.cos(b.angle) * b.outerR;
        const y2 = Math.sin(b.angle) * b.outerR;
        const d = distPointToSegment(st.gx, st.gy, x1, y1, x2, y2);
        if (d < b.width * 0.5 + GONDOLA_RADIUS - 2) {
          this.damageHull('BOOM!', -0.55);
          return;
        }
      }

      // Steam vents
      for (const v of st.steamVents) {
        if (v.state !== 'active') continue;
        if (st.r >= v.innerR - 6 && st.r <= v.outerR + 8 && angleDiff(st.gondolaAngle, v.angle) <= v.halfArc) {
          this.damageHull('STEAM!', 0.5);
          return;
        }
      }

      // Electrostatic arcs
      for (const a of st.arcs) {
        if (a.state !== 'active') continue;
        if (Math.abs(st.r - a.radius) <= GONDOLA_RADIUS + 8 && angleDiff(st.gondolaAngle, a.angle) <= a.arcSpan * 0.5) {
          this.damageHull('ARC!', -0.35);
          return;
        }
      }
    }

    checkObjectives(st, dt) {
      const obj = st.objectives[st.objectiveIndex];
      if (!obj) return;
      st.inHoldBand = false;

      if (obj.type === 'gate') {
        const inRadius = Math.abs(st.r - obj.radius) <= obj.halfWidth + 8;
        const inArc = angleDiff(st.gondolaAngle, obj.angle) <= obj.arcSpan * 0.55;
        if (inRadius && inArc) {
          if (st.gForce >= (obj.minG || 0)) {
            this.advanceObjective(`${obj.label} OK!`, '#6cf0bf');
          } else if (this.bannerTimer <= 0.2) {
            this.showBanner(`SPIN FASTER · NEED ${obj.minG.toFixed(1)}G+`, '', 0.9);
          }
        }
      } else if (obj.type === 'beacon') {
        const bx = Math.cos(obj.angle) * obj.radius;
        const by = Math.sin(obj.angle) * obj.radius;
        const d = distPointToSegment(bx, by, st.prevGx, st.prevGy, st.gx, st.gy);
        if (d <= obj.radiusTol + GONDOLA_RADIUS - 2) {
          this.advanceObjective(`${obj.label} ✓`, '#ffde73');
        }
      } else if (obj.type === 'hold') {
        const inRadius = Math.abs(st.r - obj.radius) <= obj.halfWidth;
        const inG = st.gForce >= obj.minG && st.gForce <= obj.maxG;
        if (inRadius && inG) {
          st.inHoldBand = true;
          st.holdProgress += dt;
          this.lockTickAccum += dt;
          if (this.lockTickAccum > 0.24) {
            this.lockTickAccum = 0;
            this.sound.playLockTick(st.holdProgress / obj.holdDuration);
          }
          if (st.holdProgress >= obj.holdDuration) {
            this.advanceObjective('SYNC LOCK!', '#6cf0bf');
          }
        } else {
          st.holdProgress = Math.max(0, st.holdProgress - dt * 0.45);
        }
      } else if (obj.type === 'dock') {
        const inRadius = Math.abs(st.r - obj.radius) <= obj.halfWidth;
        const inArc = angleDiff(st.gondolaAngle, obj.angle) <= obj.arcSpan * 0.55;
        const slowEnough = st.gForce <= obj.maxG;
        if (inRadius && inArc && slowEnough) {
          st.inHoldBand = true;
          st.holdProgress += dt;
          this.lockTickAccum += dt;
          if (this.lockTickAccum > 0.22) {
            this.lockTickAccum = 0;
            this.sound.playLockTick(st.holdProgress / obj.holdDuration);
          }
          if (st.holdProgress >= obj.holdDuration) {
            this.advanceObjective('DOCKED!', '#6cf0bf');
          }
        } else {
          st.holdProgress = Math.max(0, st.holdProgress - dt * 0.6);
        }
      }
    }

    advanceObjective(callout, color) {
      const st = this.state;
      this.sound.playGate(st.objectiveIndex);
      this.spawnParticles(st.gx, st.gy, 14, color, 165, 3.8, 0.42);
      this.spawnRingFlash(st.gx, st.gy, 16, color);
      this.addCallout(st.gx, st.gy - 22, callout, color);
      st.holdProgress = 0;
      st.inHoldBand = false;
      st.objectiveIndex += 1;

      if (st.objectiveIndex >= st.objectives.length) {
        this.completeLevel();
      } else {
        const nextObj = st.objectives[st.objectiveIndex];
        if (nextObj.type === 'dock') {
          this.showBanner('BRAKE INTO DOCKING BAY (<0.95G)', 'ok', 3.0);
        } else if (nextObj.type === 'hold') {
          this.showBanner(`HOLD ${nextObj.label}`, '', 2.4);
        }
      }
    }

    updateTrail(st) {
      if (Math.hypot(st.gx - (st.trail[st.trail.length - 1]?.x || 9999), st.gy - (st.trail[st.trail.length - 1]?.y || 9999)) > 5) {
        st.trail.push({ x: st.gx, y: st.gy });
        if (st.trail.length > 26) st.trail.shift();
      }
    }

    updateParticles(st, dt) {
      for (let i = st.particles.length - 1; i >= 0; i--) {
        const p = st.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.life -= dt;
        if (p.life <= 0) st.particles.splice(i, 1);
      }
      for (let i = st.callouts.length - 1; i >= 0; i--) {
        const c = st.callouts[i];
        c.y -= 32 * dt;
        c.life -= dt;
        if (c.life <= 0) st.callouts.splice(i, 1);
      }
    }

    updateHUD(dt = 0) {
      const st = this.state;
      const lv = st.level;
      this.elLevelBadge.textContent = lv.code;
      this.elLevelName.textContent = lv.name;
      this.elObjective.textContent = `${Math.min(st.objectiveIndex, st.objectives.length)} / ${st.objectives.length}`;
      this.elTimer.textContent = `${st.elapsed.toFixed(1)}s`;

      this.elGForce.innerHTML = `${st.gForce.toFixed(1)}<small>G</small>`;
      this.elGForce.className = 'telemetry-val' + (st.tensionRatio > 0.9 ? ' danger' : st.tensionRatio > 0.72 ? ' warn' : '');

      const cableM = (st.r / 11).toFixed(1);
      this.elCable.innerHTML = `${cableM}<small>m</small>`;

      const stressPct = clamp(st.tensionRatio * 100, 0, 100);
      this.elStressBar.style.width = `${stressPct.toFixed(1)}%`;

      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0 && this.mode === 'playing') {
          this.elBanner.classList.add('hidden');
        }
      }
    }

    startLoop() {
      this.lastFrameTime = performance.now();
      const tick = (now) => {
        const frameDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
        this.lastFrameTime = now;

        this.accumulator += frameDt;
        while (this.accumulator >= FIXED_DT) {
          this.stepPhysics(FIXED_DT);
          this.accumulator -= FIXED_DT;
        }

        if (this.mode === 'playing') this.updateHUD(frameDt);
        this.renderer.render(this.state);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.__sheaveGame = new CentrifugeGame();
  });
})();
