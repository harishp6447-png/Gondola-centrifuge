/* Core simulation, physics, input, settings, menu & progression controller for SHEAVE */
(function () {
  const STORAGE_KEY = 'sheave_progress_v1';
  const SETTINGS_KEY = 'sheave_settings_v1';
  const FIXED_DT = 1 / 120;
  const G_SCALE = 520;
  const I_HUB = 3200;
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
      this.settings = this.loadSettings();
      const maxUnlockedIdx = clamp(this.progress.highestUnlocked - 1, 0, this.levels.length - 1);
      const savedIdx = typeof this.progress.lastPlayedLevel === 'number' ? this.progress.lastPlayedLevel : maxUnlockedIdx;
      this.selectedLevelIdx = clamp(savedIdx, 0, maxUnlockedIdx);

      this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'complete' | 'failed' | 'exited'
      this.activeSubModal = null; // null | 'levels' | 'instructions' | 'settings'
      this.settingsReturnTo = 'title'; // 'title' | 'paused'
      this.resetArmed = false;
      this.resetArmTimer = null;

      this.rafId = null;
      this.lastFrameTime = 0;
      this.accumulator = 0;

      // Active input flags
      this.keys = {
        cw: false, ccw: false, reelIn: false, reelOut: false, brake: false,
        drumDec: false, drumInc: false, trimDec: false, trimInc: false
      };
      this.touchControls = { cw: false, ccw: false, reelIn: false, reelOut: false, brake: false };
      this.wheelWinchImpulse = 0;

      // Mouse interaction state for direct canvas machinery control
      this.pointerDrag = null;
      this.hoverMachine = null;

      // Live ore spawning & pipeline tracking
      this.oreSpawnAccum = 0;
      this.nextOreId = 1;
      this.state = null;
      this.bannerTimer = 0;
      this.lockTickAccum = 0;

      this.bindDOM();
      this.bindEvents();
      this.initStateForLevel(this.selectedLevelIdx, true);
      this.renderer.resize();
      this.renderLevelGrid();
      this.syncAllMenuUI();
      this.startLoop();
    }

    bindDOM() {
      this.elHud = document.getElementById('hud');
      this.elDeck = document.getElementById('controlDeck');
      this.elBanner = document.getElementById('liveBanner');
      this.elAtmosphere = document.getElementById('menuAtmosphere');

      // Machinery Control Bar
      this.elMachBar = document.getElementById('machineryBar');
      this.elMachSelectDrum = document.getElementById('machSelectDrum');
      this.elMachDrumVal = document.getElementById('machDrumVal');
      this.elMachDrumBar = document.getElementById('machDrumBar');
      this.elMachSelectCent = document.getElementById('machSelectCentrifuge');
      this.elMachCentState = document.getElementById('machCentState');
      this.elMachCentLed = document.getElementById('machCentLed');
      this.elMachTogglePower = document.getElementById('machTogglePower');
      this.elMachPowerLabel = document.getElementById('machPowerLabel');
      this.elMachRevCycle = document.getElementById('machRevCycle');
      this.elMachSelectSep = document.getElementById('machSelectSeparator');
      this.elMachSepMode = document.getElementById('machSepMode');
      this.elMachSepBar = document.getElementById('machSepBar');
      this.elMachCycleSep = document.getElementById('machCycleSep');
      this.elMachOreTons = document.getElementById('machOreTons');
      this.elMachPurity = document.getElementById('machPurity');
      this.elCntRing0 = document.getElementById('cntRing0');
      this.elCntRing1 = document.getElementById('cntRing1');
      this.elCntRing2 = document.getElementById('cntRing2');
      this.elMachAlignBadge = document.getElementById('machAlignBadge');
      this.elMachToggleBeltDir = document.getElementById('machToggleBeltDir');
      this.elMachBeltDirIcon = document.getElementById('machBeltDirIcon');
      this.elMachBeltDirLabel = document.getElementById('machBeltDirLabel');

      // Guided beginner card
      this.elGuideCard = document.getElementById('guideCard');
      this.elGuideStepBadge = document.getElementById('guideStepBadge');
      this.elGuideText = document.getElementById('guideText');
      this.guideDismissed = false;

      this.elLevelBadge = document.getElementById('hudLevelBadge');
      this.elLevelName = document.getElementById('hudLevelName');
      this.elObjective = document.getElementById('hudObjective');
      this.elTimer = document.getElementById('hudTimer');
      this.elIntegrity = document.getElementById('hudIntegrity');
      this.elGForce = document.getElementById('hudGForce');
      this.elCable = document.getElementById('hudCable');
      this.elStressBar = document.getElementById('hudStressBar');

      // Overlays
      this.elTitleOverlay = document.getElementById('titleOverlay');
      this.elLevelsOverlay = document.getElementById('levelsOverlay');
      this.elInstructionsOverlay = document.getElementById('instructionsOverlay');
      this.elSettingsOverlay = document.getElementById('settingsOverlay');
      this.elExitOverlay = document.getElementById('exitOverlay');
      this.elPauseOverlay = document.getElementById('pauseOverlay');
      this.elCompleteOverlay = document.getElementById('completeOverlay');
      this.elFailOverlay = document.getElementById('failOverlay');

      // Main menu indicators
      this.elMenuStarsPill = document.getElementById('menuStarsPill');
      this.elMenuSelectedBay = document.getElementById('menuSelectedBay');
      this.elBtnMenuMusic = document.getElementById('btnMenuMusic');
      this.elMenuMusicState = document.getElementById('menuMusicState');
      this.elBtnMenuSound = document.getElementById('btnMenuSound');
      this.elMenuSoundState = document.getElementById('menuSoundState');

      // Level select
      this.elLevelGrid = document.getElementById('levelGrid');
      this.elTotalStars = document.getElementById('totalStarsLabel');
      this.elTotalScore = document.getElementById('totalScoreLabel');
      this.elSelectedLevelSummary = document.getElementById('selectedLevelSummary');
      this.elBtnLaunchSelected = document.getElementById('btnLaunchSelected');

      // HUD audio icons
      this.elIconSoundOn = document.getElementById('iconSoundOn');
      this.elIconSoundOff = document.getElementById('iconSoundOff');

      // Settings controls
      this.elSliderMusic = document.getElementById('sliderMusic');
      this.elSetMusicVal = document.getElementById('setMusicVal');
      this.elToggleSetMusic = document.getElementById('toggleSetMusic');
      this.elSliderSfx = document.getElementById('sliderSfx');
      this.elSetSfxVal = document.getElementById('setSfxVal');
      this.elToggleSetSfx = document.getElementById('toggleSetSfx');
      this.elToggleShake = document.getElementById('toggleShake');
      this.elToggleGuides = document.getElementById('toggleGuides');
      this.elBtnCycleControls = document.getElementById('btnCycleControls');
      this.elBtnResetProgress = document.getElementById('btnResetProgress');

      // Exit overlay
      this.elExitStatusText = document.getElementById('exitStatusText');
      this.elExitNote = document.getElementById('exitNote');

      // Complete overlay
      this.elCompleteEyebrow = document.getElementById('completeEyebrow');
      this.elCompleteTitle = document.getElementById('completeTitle');
      this.elCompleteStars = document.getElementById('completeStars');
      this.elStatTime = document.getElementById('statTime');
      this.elStatPeakG = document.getElementById('statPeakG');
      this.elStatHull = document.getElementById('statHull');
      this.elCompleteNote = document.getElementById('completeNote');
      this.elBtnNextLevel = document.getElementById('btnNextLevel');

      // Fail overlay
      this.elFailTitle = document.getElementById('failTitle');
      this.elFailReason = document.getElementById('failReason');
      this.elFailProgress = document.getElementById('failProgress');
      this.elFailPeakG = document.getElementById('failPeakG');
      this.elFailTime = document.getElementById('failTime');
    }

    bindEvents() {
      window.addEventListener('resize', () => this.renderer.resize());

      // Unlock Web Audio + start ambient music on first interaction outside audio toggles
      window.addEventListener('pointerdown', (e) => {
        if (this.mode === 'exited') return;
        const target = e.target;
        if (target && target.closest && (
          target.closest('#btnMenuMusic') ||
          target.closest('#btnMenuSound') ||
          target.closest('#btnMute') ||
          target.closest('#toggleSetMusic') ||
          target.closest('#toggleSetSfx') ||
          target.closest('#btnExit')
        )) {
          return;
        }
        this.sound.unlock();
      }, { passive: true });

      // Keyboard controls
      window.addEventListener('keydown', (e) => {
        const k = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) {
          e.preventDefault();
        }
        if (this.mode !== 'exited') this.sound.unlock();

        if (k === 'KeyD' || k === 'ArrowRight') this.keys.cw = true;
        if (k === 'KeyA' || k === 'ArrowLeft') this.keys.ccw = true;
        if (k === 'KeyW' || k === 'ArrowUp') this.keys.reelIn = true;
        if (k === 'KeyS' || k === 'ArrowDown') this.keys.reelOut = true;
        if (k === 'Space') this.keys.brake = true;
        if (k === 'KeyQ' || k === 'BracketLeft') this.keys.drumDec = true;
        if (k === 'KeyE' || k === 'BracketRight') this.keys.drumInc = true;
        if (k === 'KeyZ') this.keys.trimDec = true;
        if (k === 'KeyX') this.keys.trimInc = true;

        if (!e.repeat) {
          if (k === 'Tab' && this.mode === 'playing') {
            e.preventDefault();
            this.cycleSelectedMachine();
          }
          if (k === 'Digit1' && this.mode === 'playing') this.selectMachine('drum');
          if (k === 'Digit2' && this.mode === 'playing') this.selectMachine('centrifuge');
          if (k === 'Digit3' && this.mode === 'playing') this.selectMachine('separator');
          if (k === 'KeyC' && this.mode === 'playing') this.toggleCentrifugePower();
          if (k === 'KeyF' && this.mode === 'playing') this.cycleSeparationMode();
          if (k === 'KeyV' && this.mode === 'playing') this.toggleAllBeltDirections();
          if (k === 'KeyM') this.toggleSound();
          if (k === 'KeyN') this.toggleMusic();
          if (k === 'KeyP' && (this.mode === 'playing' || this.mode === 'paused') && !this.activeSubModal) {
            this.togglePause();
          }
          if (k === 'Escape') {
            if (this.activeSubModal) {
              this.closeSubModal();
            } else if (this.mode === 'playing') {
              this.togglePause();
            } else if (this.mode === 'paused') {
              this.togglePause();
            } else if (this.mode === 'exited') {
              this.rebootRig();
            }
          }
          if (k === 'KeyR' && !this.activeSubModal && (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'failed' || this.mode === 'complete')) {
            this.startLevel(this.selectedLevelIdx);
          }
          if (k === 'Enter' && this.mode === 'title' && !this.activeSubModal) {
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
        if (k === 'KeyQ' || k === 'BracketLeft') this.keys.drumDec = false;
        if (k === 'KeyE' || k === 'BracketRight') this.keys.drumInc = false;
        if (k === 'KeyZ') this.keys.trimDec = false;
        if (k === 'KeyX') this.keys.trimInc = false;
        this.syncControlButtonVisuals();
      });

      window.addEventListener('blur', () => {
        Object.keys(this.keys).forEach((k) => { this.keys[k] = false; });
        Object.keys(this.touchControls).forEach((k) => { this.touchControls[k] = false; });
        this.syncControlButtonVisuals();
      });

      // Mouse wheel: rotates hovered/selected flank machine OR winches cable on main rig
      this.canvas.addEventListener('wheel', (e) => {
        if (this.mode !== 'playing') return;
        e.preventDefault();
        this.sound.unlock();
        const st = this.state;
        const target = this.hoverMachine || st.selectedMachine;
        const delta = Math.sign(e.deltaY);
        if (target === 'drum') {
          st.drumDensity = clamp(st.drumDensity - delta * 0.05, 0.1, 1.0);
          st.drumAngle -= delta * 0.35;
          this.syncMachineryUI();
        } else if (target === 'separator') {
          st.sepTrim = clamp(st.sepTrim - delta * 0.05, 0.1, 1.0);
          this.syncMachineryUI();
        } else {
          this.wheelWinchImpulse = clamp(this.wheelWinchImpulse + e.deltaY * 0.55, -210, 210);
        }
      }, { passive: false });

      // Direct mouse hover, click, drag & double-click controls on canvas machinery
      this.canvas.addEventListener('pointermove', (e) => {
        if (this.mode !== 'playing' || !this.state) return;
        const w = this.renderer.screenToWorld(e.clientX, e.clientY);

        if (this.pointerDrag) {
          const dx = e.clientX - this.pointerDrag.lastX;
          const dy = e.clientY - this.pointerDrag.lastY;
          this.pointerDrag.lastX = e.clientX;
          this.pointerDrag.lastY = e.clientY;
          this.pointerDrag.moved = true;

          if (this.pointerDrag.kind === 'drum') {
            this.state.drumAngle += (dx - dy) * 0.025;
            this.state.drumDensity = clamp(this.state.drumDensity + (dx - dy) * 0.004, 0.1, 1.0);
            this.syncMachineryUI();
          } else if (this.pointerDrag.kind === 'separator') {
            this.state.sepTrim = clamp(this.state.sepTrim + (dx - dy) * 0.004, 0.1, 1.0);
            this.syncMachineryUI();
          }
          return;
        }

        const hit = this.hitTestMachine(w.x, w.y);
        const beltHit = hit ? null : this.hitTestBelt(w.x, w.y);
        this.hoverMachine = hit;
        this.state.hoverMachine = hit;
        this.state.hoverBelt = beltHit;
        this.canvas.style.cursor =
          hit === 'drum' || hit === 'separator' ? 'grab' :
          hit === 'centrifuge' || beltHit ? 'pointer' :
          'crosshair';
      });

      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.mode !== 'playing' || !this.state || e.button !== 0) return;
        const w = this.renderer.screenToWorld(e.clientX, e.clientY);
        const hit = this.hitTestMachine(w.x, w.y);
        if (!hit) {
          const beltHit = this.hitTestBelt(w.x, w.y);
          if (beltHit) {
            this.sound.unlock();
            this.toggleSingleBeltDirection(beltHit);
          }
          return;
        }

        this.sound.unlock();
        if (hit === 'drum') {
          this.selectMachine('drum');
          this.pointerDrag = { kind: 'drum', lastX: e.clientX, lastY: e.clientY, moved: false };
          this.canvas.style.cursor = 'grabbing';
        } else if (hit === 'separator') {
          const already = this.state.selectedMachine === 'separator';
          this.selectMachine('separator');
          if (already) this.cycleSeparationMode();
          this.pointerDrag = { kind: 'separator', lastX: e.clientX, lastY: e.clientY, moved: false };
          this.canvas.style.cursor = 'grabbing';
        } else if (hit === 'centrifuge') {
          this.selectMachine('centrifuge');
        }
      });

      window.addEventListener('pointerup', () => {
        if (this.pointerDrag) {
          this.pointerDrag = null;
          this.canvas.style.cursor = this.hoverMachine ? 'grab' : 'crosshair';
        }
      });

      this.canvas.addEventListener('dblclick', (e) => {
        if (this.mode !== 'playing' || !this.state) return;
        const w = this.renderer.screenToWorld(e.clientX, e.clientY);
        if (this.hitTestMachine(w.x, w.y) === 'centrifuge') {
          this.toggleCentrifugePower();
        }
      });

      // Machinery control strip button wiring
      this.elMachSelectDrum.addEventListener('click', () => {
        this.sound.unlock();
        this.selectMachine('drum');
      });
      this.elMachSelectCent.addEventListener('click', () => {
        this.sound.unlock();
        this.selectMachine('centrifuge');
      });
      this.elMachTogglePower.addEventListener('click', () => {
        this.sound.unlock();
        this.toggleCentrifugePower();
      });
      this.elMachSelectSep.addEventListener('click', () => {
        this.sound.unlock();
        this.selectMachine('separator');
      });
      this.elMachCycleSep.addEventListener('click', () => {
        this.sound.unlock();
        this.cycleSeparationMode();
      });
      this.elMachToggleBeltDir.addEventListener('click', () => {
        this.sound.unlock();
        this.toggleAllBeltDirections();
      });
      document.getElementById('btnCloseGuide').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.guideDismissed = true;
        this.elGuideCard.classList.add('hidden');
      });

      // Tactile bottom button bindings (multi-touch ready)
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

      // Modal close buttons
      document.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.unlock();
          this.sound.playClick();
          this.closeSubModal();
        });
      });

      // Backdrop click closes sub-modals cleanly
      [this.elLevelsOverlay, this.elInstructionsOverlay, this.elSettingsOverlay].forEach((ov) => {
        ov.addEventListener('click', (e) => {
          if (e.target === ov) {
            this.sound.playClick();
            this.closeSubModal();
          }
        });
      });

      // ---- Main Menu Primary Buttons ----
      document.getElementById('btnPlay').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.startLevel(this.selectedLevelIdx);
      });

      document.getElementById('btnOpenLevels').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.openSubModal('levels');
      });

      document.getElementById('btnOpenInstructions').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.openSubModal('instructions');
      });

      document.getElementById('btnOpenSettings').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.settingsReturnTo = 'title';
        this.openSubModal('settings');
      });

      document.getElementById('btnExit').addEventListener('click', () => {
        this.sound.unlock();
        this.exitGame();
      });

      this.elBtnMenuMusic.addEventListener('click', () => this.toggleMusic());
      this.elBtnMenuSound.addEventListener('click', () => this.toggleSound());

      // ---- Level Select Launch ----
      document.getElementById('btnLaunchSelected').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.closeSubModal(true);
        this.startLevel(this.selectedLevelIdx);
      });

      // ---- Instructions Launch ----
      document.getElementById('btnPlayFromInst').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.closeSubModal(true);
        this.startLevel(this.selectedLevelIdx);
      });

      // ---- Settings Controls ----
      this.elSliderMusic.addEventListener('input', (e) => {
        this.sound.unlock();
        this.sound.setMusicVolume(Number(e.target.value) / 100);
        this.syncAudioUI();
      });

      this.elToggleSetMusic.addEventListener('click', () => this.toggleMusic());

      this.elSliderSfx.addEventListener('input', (e) => {
        this.sound.unlock();
        this.sound.setSfxVolume(Number(e.target.value) / 100);
        this.syncAudioUI();
      });

      this.elToggleSetSfx.addEventListener('click', () => this.toggleSound());

      this.elToggleShake.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.settings.screenShake = !this.settings.screenShake;
        this.saveSettings();
        this.syncSettingsUI();
      });

      this.elToggleGuides.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.settings.showGuides = !this.settings.showGuides;
        this.saveSettings();
        if (this.state) this.state.showGuides = this.settings.showGuides;
        this.syncSettingsUI();
      });

      this.elBtnCycleControls.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        const order = ['show', 'hide'];
        const curIdx = order.indexOf(this.settings.touchDeck);
        this.settings.touchDeck = order[(curIdx + 1) % order.length];
        this.saveSettings();
        this.syncSettingsUI();
        this.applyTouchDeckVisibility();
      });

      this.elBtnResetProgress.addEventListener('click', () => {
        this.sound.unlock();
        if (!this.resetArmed) {
          this.resetArmed = true;
          this.elBtnResetProgress.textContent = 'CONFIRM?';
          this.elBtnResetProgress.classList.add('armed');
          clearTimeout(this.resetArmTimer);
          this.resetArmTimer = setTimeout(() => this.disarmReset(), 3200);
          return;
        }
        this.disarmReset();
        this.progress = this.defaultProgress();
        this.saveProgress();
        this.selectedLevelIdx = 0;
        this.initStateForLevel(0, this.mode === 'title');
        this.renderLevelGrid();
        this.syncAllMenuUI();
        this.sound.playClang(0.5);
      });

      // ---- Exit Reboot ----
      document.getElementById('btnReboot').addEventListener('click', () => {
        this.rebootRig();
      });

      // ---- HUD & Pause Buttons ----
      document.getElementById('btnMute').addEventListener('click', () => this.toggleSound());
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
      document.getElementById('btnPauseSettings').addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playClick();
        this.settingsReturnTo = 'paused';
        this.openSubModal('settings');
      });
      document.getElementById('btnPauseMenu').addEventListener('click', () => this.showTitle());

      // ---- Complete & Fail Buttons ----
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

    disarmReset() {
      this.resetArmed = false;
      clearTimeout(this.resetArmTimer);
      if (this.elBtnResetProgress) {
        this.elBtnResetProgress.textContent = 'RESET';
        this.elBtnResetProgress.classList.remove('armed');
      }
    }

    openSubModal(name) {
      this.activeSubModal = name;
      this.elTitleOverlay.classList.add('hidden');
      this.elPauseOverlay.classList.add('hidden');
      this.elLevelsOverlay.classList.toggle('hidden', name !== 'levels');
      this.elInstructionsOverlay.classList.toggle('hidden', name !== 'instructions');
      this.elSettingsOverlay.classList.toggle('hidden', name !== 'settings');

      if (name === 'levels') this.renderLevelGrid();
      if (name === 'settings') {
        this.disarmReset();
        this.syncSettingsUI();
        this.syncAudioUI();
      }
    }

    closeSubModal(skipRestore = false) {
      this.activeSubModal = null;
      this.disarmReset();
      this.elLevelsOverlay.classList.add('hidden');
      this.elInstructionsOverlay.classList.add('hidden');
      this.elSettingsOverlay.classList.add('hidden');

      if (skipRestore) return;
      if (this.settingsReturnTo === 'paused' && this.mode === 'paused') {
        this.elPauseOverlay.classList.remove('hidden');
        this.settingsReturnTo = 'title';
      } else if (this.mode === 'title') {
        this.elTitleOverlay.classList.remove('hidden');
        this.syncAllMenuUI();
      }
    }

    exitGame() {
      this.sound.playPowerDown();
      this.sound.stopMusic();
      this.sound.updateLoops({ active: false });
      this.mode = 'exited';
      this.activeSubModal = null;
      this.hideAllOverlays();
      this.elHud.classList.add('hidden');
      const ptHide = document.getElementById('proTelemetryStrip');
      if (ptHide) ptHide.classList.add('hidden');
      this.elMachBar.classList.add('hidden');
      if (this.elGuideCard) this.elGuideCard.classList.add('hidden');
      this.elDeck.classList.add('hidden');
      this.elAtmosphere.classList.add('hidden');
      this.elExitOverlay.classList.remove('hidden');
      this.elExitStatusText.textContent = 'POWERED DOWN';

      // Attempt native close when permitted (standalone window / popup / PWA)
      try {
        window.close();
      } catch (_) {}
    }

    rebootRig() {
      this.elExitOverlay.classList.add('hidden');
      this.mode = 'title';
      this.elAtmosphere.classList.remove('hidden');
      this.elTitleOverlay.classList.remove('hidden');
      this.sound.unlock();
      this.sound.playClick();
      if (this.sound.musicEnabled) this.sound.startMusic();
      this.initStateForLevel(this.selectedLevelIdx, true);
      this.syncAllMenuUI();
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

    defaultProgress() {
      const n = this.levels.length;
      return {
        highestUnlocked: 1,
        completedStages: Array(n).fill(false),
        stars: Array(n).fill(0),
        bestTimes: Array(n).fill(null),
        bestScores: Array(n).fill(0),
        totalStars: 0,
        totalScore: 0,
        lastPlayedLevel: 0,
        updatedAt: Date.now()
      };
    }

    loadProgress() {
      const base = this.defaultProgress();
      const n = this.levels.length;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          const stars = Array(n).fill(0).map((_, i) => clamp(Number(p.stars?.[i]) || 0, 0, 3));
          const bestTimes = Array(n).fill(null).map((_, i) => (typeof p.bestTimes?.[i] === 'number' && isFinite(p.bestTimes[i]) ? p.bestTimes[i] : null));
          const bestScores = Array(n).fill(0).map((_, i) => Math.max(0, Math.round(Number(p.bestScores?.[i]) || 0)));
          const completedStages = Array(n).fill(false).map((_, i) => Boolean(p.completedStages?.[i]) || stars[i] > 0 || bestTimes[i] !== null);

          // Automatically guarantee sequential unlocking from completed stages
          let highest = clamp(Number(p.highestUnlocked) || 1, 1, n);
          for (let i = 0; i < n - 1; i++) {
            if (completedStages[i] && highest < i + 2) highest = i + 2;
          }

          return {
            highestUnlocked: highest,
            completedStages,
            stars,
            bestTimes,
            bestScores,
            totalStars: stars.reduce((a, b) => a + b, 0),
            totalScore: bestScores.reduce((a, b) => a + b, 0),
            lastPlayedLevel: clamp(Number(p.lastPlayedLevel) || 0, 0, highest - 1),
            updatedAt: Number(p.updatedAt) || Date.now()
          };
        }
      } catch (_) {}
      return base;
    }

    saveProgress() {
      if (!this.progress) return;
      this.progress.totalStars = (this.progress.stars || []).reduce((a, b) => a + (b || 0), 0);
      this.progress.totalScore = (this.progress.bestScores || []).reduce((a, b) => a + (b || 0), 0);
      this.progress.updatedAt = Date.now();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
      } catch (_) {}
    }

    loadSettings() {
      try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          return {
            screenShake: typeof p.screenShake === 'boolean' ? p.screenShake : true,
            showGuides: typeof p.showGuides === 'boolean' ? p.showGuides : true,
            touchDeck: p.touchDeck === 'hide' ? 'hide' : 'show'
          };
        }
      } catch (_) {}
      return {
        screenShake: true,
        showGuides: true,
        touchDeck: 'show'
      };
    }

    saveSettings() {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
      } catch (_) {}
    }

    applyTouchDeckVisibility() {
      const show = this.mode === 'playing' && this.settings.touchDeck !== 'hide';
      this.elDeck.classList.toggle('hidden', !show);
      const botPad = this.settings.touchDeck === 'hide' ? 22 : 78;
      this.renderer.resize(66, botPad);
    }

    syncAudioUI() {
      const musicOn = this.sound.musicEnabled;
      const sfxOn = this.sound.sfxEnabled;

      // Main menu audio pills
      this.elBtnMenuMusic.classList.toggle('active', musicOn);
      this.elBtnMenuMusic.setAttribute('aria-pressed', String(musicOn));
      this.elMenuMusicState.textContent = musicOn ? 'ON' : 'OFF';

      this.elBtnMenuSound.classList.toggle('active', sfxOn);
      this.elBtnMenuSound.setAttribute('aria-pressed', String(sfxOn));
      this.elMenuSoundState.textContent = sfxOn ? 'ON' : 'OFF';

      // HUD mute button icon
      this.elIconSoundOn.classList.toggle('hidden', !sfxOn);
      this.elIconSoundOff.classList.toggle('hidden', sfxOn);

      // Settings modal sliders & buttons
      const mPct = Math.round(this.sound.musicVolume * 100);
      const sPct = Math.round(this.sound.sfxVolume * 100);
      this.elSliderMusic.value = String(mPct);
      this.elSetMusicVal.textContent = musicOn ? `${mPct}%` : 'OFF';
      this.elToggleSetMusic.classList.toggle('on', musicOn);
      this.elToggleSetMusic.textContent = musicOn ? 'ON' : 'OFF';

      this.elSliderSfx.value = String(sPct);
      this.elSetSfxVal.textContent = sfxOn ? `${sPct}%` : 'OFF';
      this.elToggleSetSfx.classList.toggle('on', sfxOn);
      this.elToggleSetSfx.textContent = sfxOn ? 'ON' : 'OFF';
    }

    syncSettingsUI() {
      this.elToggleShake.classList.toggle('on', this.settings.screenShake);
      this.elToggleShake.textContent = this.settings.screenShake ? 'ON' : 'OFF';

      this.elToggleGuides.classList.toggle('on', this.settings.showGuides);
      this.elToggleGuides.textContent = this.settings.showGuides ? 'ON' : 'OFF';

      const showDeck = this.settings.touchDeck !== 'hide';
      this.elBtnCycleControls.classList.toggle('on', showDeck);
      this.elBtnCycleControls.textContent = showDeck ? 'SHOW' : 'HIDE';
    }

    syncAllMenuUI() {
      const lv = this.levels[this.selectedLevelIdx];
      this.elMenuSelectedBay.textContent = `${lv.code} · ${lv.name.toUpperCase()}`;
      const total = this.progress.stars.reduce((a, b) => a + (b || 0), 0);
      const label = `★ ${total} / ${this.levels.length * 3}`;
      this.elMenuStarsPill.textContent = label;
      this.elTotalStars.textContent = label;
      this.syncAudioUI();
      this.syncSettingsUI();
    }

    renderLevelGrid() {
      this.elLevelGrid.innerHTML = '';
      let totalStars = 0;
      let totalScore = 0;
      const diffClasses = ['diff-easy', 'diff-medium', 'diff-hard', 'diff-expert', 'diff-extreme'];

      this.levels.forEach((lv, idx) => {
        const unlocked = idx + 1 <= this.progress.highestUnlocked;
        const cleared = Boolean(this.progress.completedStages?.[idx]);
        const stars = this.progress.stars[idx] || 0;
        const bestTime = this.progress.bestTimes[idx];
        const bestScore = this.progress.bestScores[idx] || 0;
        totalStars += stars;
        totalScore += bestScore;

        const diffText = lv.difficulty || 'NORMAL';
        const diffCls = diffClasses[clamp((lv.diffLevel || idx + 1) - 1, 0, diffClasses.length - 1)];
        const timeLabel = bestTime !== null
          ? `BEST ${bestTime.toFixed(1)}s`
          : lv.unlimitedTime ? '∞ TIME'
          : lv.timeLimit ? `${lv.timeLimit}s LIMIT`
          : `PAR ${lv.parTime}s`;
        const statusCls = cleared ? 'cleared' : unlocked ? '' : 'locked';
        const statusTxt = cleared ? '✓ CLEARED' : unlocked ? 'UNLOCKED' : '🔒 LOCKED';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'level-tile' + (idx === this.selectedLevelIdx ? ' selected' : '');
        btn.disabled = !unlocked;
        btn.setAttribute('role', 'listitem');
        btn.setAttribute('aria-pressed', String(idx === this.selectedLevelIdx));
        btn.innerHTML = `
          <div class="tile-top-row">
            <div class="tile-code-group">
              <span class="tile-num">${lv.code}</span>
              <span class="tile-lock-badge ${statusCls}">${statusTxt}</span>
            </div>
            <span class="tile-diff-badge ${diffCls}">${diffText}</span>
          </div>
          <span class="tile-name">${lv.name}</span>
          <p class="tile-desc">${lv.description || lv.banner || ''}</p>
          <div class="tile-stats-row">
            <div class="tile-score-box">
              <span class="tile-score-val">${unlocked ? `SCORE ${bestScore.toLocaleString()}` : `CLEAR L${idx} FIRST`}</span>
              <span class="tile-meta">${unlocked ? timeLabel : `${diffText} · ${lv.timeLimit ? lv.timeLimit + 's' : 'LOCKED'}`}</span>
            </div>
            <span class="tile-stars" aria-label="${stars} of 3 stars">${unlocked ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '☆☆☆'}</span>
          </div>
        `;
        btn.addEventListener('click', () => {
          if (!unlocked) return;
          this.sound.unlock();
          this.sound.playClick();
          this.selectedLevelIdx = idx;
          this.initStateForLevel(idx, true);
          this.renderLevelGrid();
          this.syncAllMenuUI();
        });
        btn.addEventListener('dblclick', () => {
          if (!unlocked) return;
          this.closeSubModal(true);
          this.startLevel(idx);
        });
        this.elLevelGrid.appendChild(btn);
      });

      const starLabel = `★ ${totalStars} / ${this.levels.length * 3}`;
      this.elTotalStars.textContent = starLabel;
      this.elMenuStarsPill.textContent = starLabel;
      if (this.elTotalScore) {
        this.elTotalScore.textContent = `SCORE ${totalScore.toLocaleString()}`;
      }
      const selLv = this.levels[this.selectedLevelIdx];
      const clearedCount = (this.progress.completedStages || []).filter(Boolean).length;
      if (this.elSelectedLevelSummary && selLv) {
        const modeTxt = selLv.unlimitedTime ? '∞ TIME' : selLv.timeLimit ? `${selLv.timeLimit}s LIMIT` : `PAR ${selLv.parTime}s`;
        this.elSelectedLevelSummary.textContent = `CLEARED ${clearedCount}/${this.levels.length} · ${selLv.code} ${selLv.name.toUpperCase()} (${modeTxt})`;
      }
      if (this.elBtnLaunchSelected && selLv) {
        this.elBtnLaunchSelected.textContent = `LAUNCH ${selLv.code}`;
      }
    }

    toggleMusic() {
      this.sound.unlock();
      this.sound.toggleMusic();
      this.sound.playClick();
      this.syncAudioUI();
    }

    toggleSound() {
      this.sound.unlock();
      const nowOn = this.sound.toggleSfx();
      if (nowOn) this.sound.playClick();
      this.syncAudioUI();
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
        showGuides: this.settings.showGuides,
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
        hadHit: false,
        // Interactive machinery state
        selectedMachine: 'centrifuge',
        hoverMachine: null,
        drumAngle: 0,
        drumDensity: 0.58,
        centrifugeActive: true,
        sepMode: 1,
        sepTrim: 0.68,
        oreTons: 0,
        purity: 84,
        spinForce: 0.65,
        rhoFluid: 3.1,
        collectorOffset: 0,
        collectorFlashes: [0, 0, 0],
        collectorFlashKinds: ['ok', 'ok', 'ok'],
        ores: [],
        oreCounts: { iron: 0, copper: 0, gold: 0, cobalt: 0, quartz: 0 },
        ringCounts: [0, 0, 0],
        sortedCorrect: 0,
        sortedTotal: 0,
        // Directional conveyor belt network + collision tracking
        beltDirs: { lowerIn: 1, upperIn: 1, upperOut: 1, lowerOut: 1 },
        beltOffsets: { lowerIn: 0, upperIn: 0, upperOut: 0, lowerOut: 0 },
        beltRollerAngles: { lowerIn: 0, upperIn: 0, upperOut: 0, lowerOut: 0 },
        beltBlocked: { lowerIn: false, upperIn: false, upperOut: false, lowerOut: false },
        hoverBelt: null,
        oreCollisions: 0,
        // Auto-reversal after every 3rd centrifuge activation
        centrifugeActivations: 0,
        beltWarnTimer: 0,
        beltRevArmed: false,
        timeWarned15: false,
        // Twin synchronized secondary centrifuge (Rig B) & complex crossover conveyor state (Level 3)
        dualActive: !!level.dualCentrifuge,
        rigBTheta: Math.PI * 0.5,
        rigBOmega: isAttract ? -1.15 : -level.startOmega,
        rigBSync: 100,
        rigBOres: [],
        crossBeltTimer: 0,
        crossBeltDir: 1,
        crossBeltOffset: 0,
        autoBeltTimer: 0,
        autoBeltWarned: false
      };

      // Pre-seed Rig B separate collector rings with vivid mixed ores on dual-centrifuge levels
      if (level.dualCentrifuge) {
        const bPalette = [
          { color: '#8f84b5', hi: '#dfd6f7', ring: 0 }, // Ti
          { color: '#6c7f94', hi: '#a3b8ce', ring: 0 }, // Fe
          { color: '#2aa86e', hi: '#86f2bf', ring: 1 }, // Ma
          { color: '#d46e38', hi: '#f4a36d', ring: 1 }, // Cu
          { color: '#c4d2e0', hi: '#ffffff', ring: 2 }, // Pt
          { color: '#e6b42e', hi: '#ffea80', ring: 2 }  // Au
        ];
        for (let i = 0; i < 15; i++) {
          const spec = bPalette[i % bPalette.length];
          this.state.rigBOres.push({
            angle: (i / 15) * Math.PI * 2,
            ring: spec.ring,
            color: spec.color,
            hi: spec.hi,
            size: 4.2 + (i % 3) * 0.7
          });
        }
      }

      // Pre-populate mixed ores so conveyor belts are lively immediately on frame 1!
      for (let i = 0; i < 16; i++) {
        this.spawnMixedOre(true, i / 16);
      }

      this.renderIntegrityPips();
      this.syncMachineryUI();
      this.updateHUD(0);
    }

    spawnMixedOre(preseed = false, seedProgress = 0) {
      const st = this.state;
      const cap = st?.level?.maxOres || 42;
      if (!st || st.ores.length >= cap) return;

      const fullPalette = [
        // Real relative specific gravity rho (g/cm³) drives Δρ = ρ_ore - ρ_fluid and Fc!
        { type: 'iron', color: '#6c7f94', hi: '#a3b8ce', value: 1.0, rho: 4.20, targetRing: 0, tag: 'Fe' },
        { type: 'copper', color: '#d46e38', hi: '#f4a36d', value: 1.4, rho: 6.30, targetRing: 1, tag: 'Cu' },
        { type: 'gold', color: '#e6b42e', hi: '#ffea80', value: 2.2, rho: 11.40, targetRing: 2, tag: 'Au' },
        { type: 'cobalt', color: '#2d7cd6', hi: '#82beff', value: 1.8, rho: 7.10, targetRing: 1, tag: 'Co' },
        { type: 'quartz', color: '#9ab8b6', hi: '#def2f0', value: 0.6, rho: 2.65, targetRing: 0, tag: 'Qz' },
        // Additional high-altitude mountain ores introduced on Gale Ridge+
        { type: 'titanium', color: '#8f84b5', hi: '#dfd6f7', value: 1.7, rho: 4.85, targetRing: 0, tag: 'Ti' },
        { type: 'malachite', color: '#2aa86e', hi: '#86f2bf', value: 1.9, rho: 6.75, targetRing: 1, tag: 'Ma' },
        { type: 'platinum', color: '#c4d2e0', hi: '#ffffff', value: 2.8, rho: 12.60, targetRing: 2, tag: 'Pt' },
        // Complex storm ore combination introduced on Storm Reversal+
        { type: 'pyrite', color: '#b59a45', hi: '#ebd684', value: 0.9, rho: 5.02, targetRing: 0, tag: 'Py' },
        { type: 'tungsten', color: '#5c524a', hi: '#ba9f88', value: 3.2, rho: 13.80, targetRing: 2, tag: 'W' }
      ];
      const RING_RADII = [354, 366, 378];
      const r = Math.random();
      let spec;
      if (st.level.simpleOres) {
        // Level 1 beginner mix: just 2 unmistakably contrasting ores (light Quartz vs heavy Gold)
        spec = r < 0.52 ? fullPalette[4] : fullPalette[2];
      } else if (st.level.complexOres) {
        // Full 10-ore complex storm combination (including deceptive Pyrite & ultra-dense Tungsten!)
        spec = fullPalette[Math.floor(r * fullPalette.length)];
      } else if (st.level.extraOres) {
        // Expanded 8-ore mix including Titanium, Malachite & Platinum!
        spec = r < 0.16 ? fullPalette[0]
          : r < 0.30 ? fullPalette[1]
          : r < 0.44 ? fullPalette[2]
          : r < 0.56 ? fullPalette[3]
          : r < 0.66 ? fullPalette[4]
          : r < 0.78 ? fullPalette[5]
          : r < 0.90 ? fullPalette[6]
          : fullPalette[7];
      } else {
        spec = r < 0.28 ? fullPalette[0] : r < 0.52 ? fullPalette[1] : r < 0.70 ? fullPalette[2] : r < 0.86 ? fullPalette[3] : fullPalette[4];
      }

      const stages = ['lowerIn', 'upperIn', 'ring', 'upperOut', 'lowerOut'];
      let stage = 'lowerIn';
      let u = 0;
      if (preseed) {
        const sIdx = Math.min(stages.length - 1, Math.floor(seedProgress * stages.length));
        stage = stages[sIdx];
        u = (seedProgress * stages.length) % 1;
      }

      st.ores.push({
        id: this.nextOreId++,
        type: spec.type,
        tag: spec.tag,
        color: spec.color,
        hi: spec.hi,
        value: spec.value,
        rho: spec.rho,
        deltaRho: Math.max(0, spec.rho - st.rhoFluid),
        fc: 0,
        vr: 0,
        velU: 0,
        velLane: 0,
        hitFlash: 0,
        sparkCooldown: 0,
        targetRing: spec.targetRing,
        currentRing: 0,
        ringRadius: preseed && stage === 'ring' ? RING_RADII[spec.targetRing] : 354,
        destRadius: RING_RADII[spec.targetRing],
        stage,
        u,
        lane: (Math.random() - 0.5) * 9,
        size: 4.8 + Math.random() * 2.8,
        rot: Math.random() * Math.PI * 2,
        rotSpd: (Math.random() - 0.5) * 2.2,
        ringAngle: Math.PI + (Math.random() - 0.5) * 0.25,
        sorted: stage === 'upperOut' || stage === 'lowerOut',
        refined: stage === 'lowerOut'
      });
    }

    getBeltDefs() {
      return {
        lowerIn: { x1: -690, y1: 152, x2: -525, y2: 118, len: 168.5 },
        upperIn: { x1: -555, y1: 68, x2: -386, y2: 12, len: 178.0 },
        upperOut: { x1: 386, y1: -12, x2: 558, y2: 56, len: 185.0 },
        lowerOut: { x1: 525, y1: 118, x2: 695, y2: 165, len: 176.4 }
      };
    }

    hitTestBelt(wx, wy) {
      const defs = this.getBeltDefs();
      const names = ['lowerIn', 'upperIn', 'upperOut', 'lowerOut'];
      for (const name of names) {
        const b = defs[name];
        if (distPointToSegment(wx, wy, b.x1, b.y1, b.x2, b.y2) <= 20) {
          return name;
        }
      }
      return null;
    }

    toggleAllBeltDirections() {
      const st = this.state;
      if (!st) return;
      const anyFwd = Object.values(st.beltDirs).some((d) => d > 0);
      const nextDir = anyFwd ? -1 : 1;
      Object.keys(st.beltDirs).forEach((k) => { st.beltDirs[k] = nextDir; });
      this.sound.playClick();
      this.showBanner(nextDir > 0 ? 'CONVEYORS: FORWARD ▸▸' : 'CONVEYORS: REVERSE ◂◂', nextDir > 0 ? 'ok' : '', 1.6);
      this.syncMachineryUI();
    }

    toggleSingleBeltDirection(beltName) {
      const st = this.state;
      if (!st || !(beltName in st.beltDirs)) return;
      st.beltDirs[beltName] *= -1;
      const dir = st.beltDirs[beltName];
      const defs = this.getBeltDefs();
      const b = defs[beltName];
      const mx = (b.x1 + b.x2) * 0.5;
      const my = (b.y1 + b.y2) * 0.5;
      this.sound.playLockTick(dir > 0 ? 0.8 : 0.25);
      this.addCallout(mx, my - 22, dir > 0 ? 'FWD ▸' : '◂ REV', dir > 0 ? '#6cf0bf' : '#ffb86c');
      this.syncMachineryUI();
    }

    beltCoordsToWorld(beltName, u, lane) {
      const defs = this.getBeltDefs();
      const b = defs[beltName];
      const dx = b.x2 - b.x1;
      const dy = b.y2 - b.y1;
      const len = Math.hypot(dx, dy) || 1;
      return {
        x: b.x1 + dx * u + (-dy / len) * lane,
        y: b.y1 + dy * u + (dx / len) * lane
      };
    }

    resolveBeltCollisions(st, dt, isAttract) {
      const defs = this.getBeltDefs();
      const beltNames = ['lowerIn', 'upperIn', 'upperOut', 'lowerOut'];

      // Reset blocked flags; re-evaluate from bumper contacts below
      beltNames.forEach((n) => { st.beltBlocked[n] = false; });

      for (const name of beltNames) {
        const b = defs[name];
        const dx = b.x2 - b.x1;
        const dy = b.y2 - b.y1;
        const len = Math.hypot(dx, dy) || 1;
        const tx = dx / len;
        const ty = dy / len;
        const nx = -ty;
        const ny = tx;

        const group = [];
        for (let i = 0; i < st.ores.length; i++) {
          if (st.ores[i].stage === name) group.push(st.ores[i]);
        }

        // Pairwise ore-to-ore collision detection & elastic-damped separation
        for (let i = 0; i < group.length; i++) {
          const a = group[i];
          const ax = b.x1 + dx * a.u + nx * a.lane;
          const ay = b.y1 + dy * a.u + ny * a.lane;

          for (let j = i + 1; j < group.length; j++) {
            const c = group[j];
            const cx = b.x1 + dx * c.u + nx * c.lane;
            const cy = b.y1 + dy * c.u + ny * c.lane;

            const rx = cx - ax;
            const ry = cy - ay;
            const dist = Math.hypot(rx, ry);
            const minDist = a.size + c.size + 1.4;

            if (dist < minDist) {
              const overlap = minDist - Math.max(0.001, dist);
              const px = dist > 0.001 ? rx / dist : tx;
              const py = dist > 0.001 ? ry / dist : ty;

              // Project separation vector onto belt tangent (u) and lateral (lane)
              const sepT = (px * tx + py * ty) * overlap * 0.55;
              const sepN = (px * nx + py * ny) * overlap * 0.55;

              a.u = clamp(a.u - sepT / len, 0.04, 0.96);
              c.u = clamp(c.u + sepT / len, 0.04, 0.96);
              a.lane = clamp(a.lane - sepN, -5.8, 5.8);
              c.lane = clamp(c.lane + sepN, -5.8, 5.8);

              // Relative velocity exchange along belt axis
              const dvU = c.velU - a.velU;
              const impact = Math.abs(dvU);
              if (impact > 0.03) {
                const imp = (dvU * 0.55);
                a.velU += imp;
                c.velU -= imp;
              }
              a.velLane -= (px * nx + py * ny) * 9;
              c.velLane += (px * nx + py * ny) * 9;

              // Visual feedback: brief flash & sparks
              if (a.sparkCooldown <= 0 || c.sparkCooldown <= 0) {
                a.hitFlash = 0.24;
                c.hitFlash = 0.24;
                a.sparkCooldown = 0.35;
                c.sparkCooldown = 0.35;
                st.oreCollisions += 1;
                if (!isAttract) {
                  this.spawnParticles((ax + cx) * 0.5, (ay + cy) * 0.5, 2, '#ffe59c', 44, 1.8, 0.22);
                }
              }
            }
          }
        }

        // Flag belt as visibly backed-up if ores are queued tightly against either gate
        if (group.length >= 2) {
          const nearEnd = group.some((o) => o.u >= 0.93) && st.beltDirs[name] > 0;
          const nearStart = group.some((o) => o.u <= 0.07) && st.beltDirs[name] < 0;
          if (nearEnd || nearStart) st.beltBlocked[name] = true;
        }
      }
    }

    updateOres(st, dt, isAttract = false) {
      const RING_RADII = [354, 366, 378];

      // Decay East collector gate visual flashes & adjacent belt reversal warning timer
      for (let f = 0; f < 3; f++) {
        if (st.collectorFlashes[f] > 0) {
          st.collectorFlashes[f] = Math.max(0, st.collectorFlashes[f] - dt * 2.4);
        }
      }
      if (st.beltWarnTimer > 0) {
        st.beltWarnTimer = Math.max(0, st.beltWarnTimer - dt);
      }

      // Periodic automatic adjacent conveyor reversal (Level 4 Storm Reversal!)
      if (!isAttract && st.level.autoBeltInterval) {
        st.autoBeltTimer += dt;
        const interval = st.level.autoBeltInterval;
        if (!st.autoBeltWarned && st.autoBeltTimer >= interval - 2.0) {
          st.autoBeltWarned = true;
          st.beltRevArmed = true;
          this.sound.playLockTick(0.6);
          this.showBanner('⚠ AUTO BELT REVERSAL IN 2s!', '', 1.8);
        }
        if (st.autoBeltTimer >= interval) {
          st.autoBeltTimer = 0;
          st.autoBeltWarned = false;
          st.beltRevArmed = false;
          st.beltDirs.upperIn *= -1;
          st.beltDirs.upperOut *= -1;
          st.beltWarnTimer = 3.0;
          const inLabel = st.beltDirs.upperIn > 0 ? 'FWD ▸' : '◂ REV';
          const outLabel = st.beltDirs.upperOut > 0 ? 'FWD ▸' : '◂ REV';
          this.sound.playClang(0.45);
          this.sound.playReversal();
          this.addCallout(-470, -10, `STORM ${inLabel}`, '#ff9f43');
          this.addCallout(472, -16, `STORM ${outLabel}`, '#ff9f43');
          this.showBanner(`⚠ BELTS REVERSED (${inLabel} / ${outLabel})`, 'danger', 2.4);
          this.syncMachineryUI();
        }
      }

      // Density Drum controls fluid medium specific gravity rho_fluid (1.5 .. 5.2 g/cm³)
      st.rhoFluid = 1.5 + st.drumDensity * 3.7;
      st.collectorOffset = (st.sepTrim - 0.6) * 0.34;
      const collectorAligned = Math.abs(st.collectorOffset) <= 0.085;

      const omegaEff = st.centrifugeActive ? Math.max(0.25, Math.abs(st.omega)) : 0.25;
      const modeMagAssist = st.sepMode === 2 ? 1.16 : st.sepMode === 1 ? 1.0 : 0.72;
      st.spinForce = clamp((omegaEff / 3.0) * 0.7 + st.drumDensity * 0.5, 0.08, 1.45);

      const convMult = st.level.conveyorSpeedMult || 1.0;
      const inSpd = (0.28 + st.drumDensity * 0.38) * convMult;
      const ringSpd = st.centrifugeActive ? 0.34 + Math.min(0.45, Math.abs(st.omega) * 0.14) : 0.14;
      const outSpd = (0.26 + st.sepTrim * 0.32) * convMult;

      const beltSpeeds = {
        lowerIn: inSpd * 0.88,
        upperIn: inSpd,
        upperOut: outSpd,
        lowerOut: outSpd * 0.9
      };

      // Smoothly integrate belt cleats & roller rotation using per-belt direction
      Object.keys(beltSpeeds).forEach((name) => {
        const dir = st.beltDirs[name] ?? 1;
        const pxSpeed = beltSpeeds[name] * 172 * dir;
        st.beltOffsets[name] = ((st.beltOffsets[name] + pxSpeed * dt) % 18 + 18) % 18;
        st.beltRollerAngles[name] += beltSpeeds[name] * 10.5 * dir * dt;
      });

      // Automatic spawning only when lowerIn belt is running forward & intake isn't jammed
      const baseSpawn = st.level.simpleOres ? 1.15 : st.level.extraOres ? 0.44 : 0.68;
      const spawnInterval = clamp(baseSpawn - st.drumDensity * 0.26, 0.2, 1.25);
      this.oreSpawnAccum += dt;
      if (this.oreSpawnAccum >= spawnInterval && st.beltDirs.lowerIn > 0 && !st.beltBlocked.lowerIn) {
        this.oreSpawnAccum = 0;
        this.spawnMixedOre(false, 0);
      }

      const bumpGate = (beltName, o, atEnd) => {
        o.u = atEnd ? 0.955 : 0.045;
        o.velU *= -0.35;
        st.beltBlocked[beltName] = true;
        if (o.sparkCooldown <= 0) {
          o.hitFlash = 0.22;
          o.sparkCooldown = 0.45;
          if (!isAttract) {
            const p = this.beltCoordsToWorld(beltName, o.u, o.lane);
            this.spawnParticles(p.x, p.y, 2, '#ffb86c', 36, 1.7, 0.2);
          }
        }
      };

      for (let i = st.ores.length - 1; i >= 0; i--) {
        const o = st.ores[i];
        o.rot += o.rotSpd * dt;
        if (o.hitFlash > 0) o.hitFlash = Math.max(0, o.hitFlash - dt);
        if (o.sparkCooldown > 0) o.sparkCooldown = Math.max(0, o.sparkCooldown - dt);

        if (o.stage === 'lowerIn' || o.stage === 'upperIn' || o.stage === 'upperOut' || o.stage === 'lowerOut') {
          const dir = st.beltDirs[o.stage] ?? 1;
          const targetVelU = beltSpeeds[o.stage] * dir;
          o.velU += (targetVelU - o.velU) * Math.min(1, dt * 8.5);
          o.u += o.velU * dt;
          o.lane = clamp(o.lane + o.velLane * dt, -5.8, 5.8);
          o.velLane *= Math.pow(0.08, dt);

          // Station boundary transfers & bumper gate collisions
          if (o.stage === 'lowerIn') {
            if (o.u >= 1) {
              if (st.beltDirs.upperIn > 0 && !st.beltBlocked.upperIn) {
                o.stage = 'upperIn';
                o.u = 0.05;
                o.velU = beltSpeeds.upperIn * 0.8;
              } else {
                bumpGate('lowerIn', o, true);
              }
            } else if (o.u <= 0.03) {
              bumpGate('lowerIn', o, false);
            }
          } else if (o.stage === 'upperIn') {
            if (o.u >= 1) {
              if (st.centrifugeActive) {
                o.stage = 'ring';
                o.u = 0;
                o.ringAngle = Math.PI;
                o.ringRadius = 354;
                o.vr = 0;
                o.currentRing = 0;
              } else {
                // Closed intake gate while centrifuge is IDLE!
                bumpGate('upperIn', o, true);
              }
            } else if (o.u <= 0.03) {
              if (st.beltDirs.lowerIn < 0) {
                o.stage = 'lowerIn';
                o.u = 0.94;
                o.velU = -beltSpeeds.lowerIn * 0.8;
              } else {
                bumpGate('upperIn', o, false);
              }
            }
          } else if (o.stage === 'upperOut') {
            if (o.u >= 1) {
              if (st.beltDirs.lowerOut > 0 && !st.beltBlocked.lowerOut) {
                o.stage = 'lowerOut';
                o.u = 0.05;
                o.refined = o.sorted;
                o.velU = beltSpeeds.lowerOut * 0.8;
              } else {
                bumpGate('upperOut', o, true);
              }
            } else if (o.u <= 0.03) {
              bumpGate('upperOut', o, false);
            }
          } else if (o.stage === 'lowerOut') {
            if (o.u >= 1) {
              if (!isAttract) {
                const matchBoost = o.sorted ? 1.3 : 0.55;
                st.oreTons += o.value * 0.14 * matchBoost;
                if (st.oreCounts[o.type] !== undefined) st.oreCounts[o.type] += 1;
              }
              st.ores.splice(i, 1);
            } else if (o.u <= 0.03) {
              if (st.beltDirs.upperOut < 0) {
                o.stage = 'upperOut';
                o.u = 0.94;
                o.velU = -beltSpeeds.upperOut * 0.8;
              } else {
                bumpGate('lowerOut', o, false);
              }
            }
          }
        } else if (o.stage === 'ring') {
          o.ringAngle += ringSpd * dt;
          o.u += ringSpd * 0.32 * dt;

          // Physical separation: Δρ = ρ_ore - ρ_fluid, Fc = max(0, Δρ) * ω² * (r/366) * k
          o.deltaRho = o.rho - st.rhoFluid;
          const netDensity = Math.max(0, o.deltaRho);
          const magBoost = (o.type === 'cobalt' || o.type === 'iron') && st.sepMode >= 1 ? modeMagAssist : 1.0;
          const fc = netDensity * omegaEff * omegaEff * (o.ringRadius / 366) * 0.042 * magBoost;
          o.fc = fc;

          const sepRatio = clamp((fc - 0.16) / 1.08, 0, 1);
          const destR = 354 + sepRatio * 24;
          o.destRadius = destR;

          const dragK = 3.2 + st.drumDensity * 1.4;
          o.vr += ((destR - o.ringRadius) * 14 - o.vr * dragK) * dt;
          o.ringRadius = clamp(o.ringRadius + o.vr * dt, 354, 378);
          o.currentRing = o.ringRadius < 360 ? 0 : o.ringRadius < 372 ? 1 : 2;

          if (o.u >= 1) {
            const radialMatch = o.currentRing === o.targetRing;
            const perfect = radialMatch && collectorAligned;
            const bayIdx = o.currentRing;
            st.collectorFlashes[bayIdx] = 1.0;
            st.collectorFlashKinds[bayIdx] = perfect ? 'ok' : radialMatch ? 'align' : 'miss';

            if (!isAttract) {
              st.sortedTotal += 1;
              st.ringCounts[bayIdx] = (st.ringCounts[bayIdx] || 0) + 1;
              const bx = Math.cos(o.ringAngle) * o.ringRadius;
              const by = Math.sin(o.ringAngle) * o.ringRadius;

              if (perfect) {
                st.sortedCorrect += 1;
                this.spawnParticles(bx, by, 5, o.hi, 78, 2.5, 0.34);
                if (o.type === 'gold') {
                  this.addCallout(338, -20, `+${o.tag} OK`, '#ffe57a');
                }
              } else if (radialMatch && !collectorAligned) {
                this.spawnParticles(bx, by, 3, '#f2c45a', 60, 2.0, 0.25);
                if (Math.random() < 0.3) this.addCallout(338, -14, 'ALIGN!', '#f2c45a');
              } else {
                this.spawnParticles(bx, by, 4, '#ff6852', 68, 2.1, 0.28);
                if (Math.random() < 0.32) {
                  const cue = o.currentRing < o.targetRing ? 'LOW G' : 'OVER G';
                  this.addCallout(338, -14, cue, '#ff8e78');
                }
              }
            }
            // If East outfeed belt is reversed, hold ore at discharge instead of ejecting into collision
            if (st.beltDirs.upperOut > 0 && !st.beltBlocked.upperOut) {
              o.stage = 'upperOut';
              o.u = 0.04;
              o.velU = beltSpeeds.upperOut * 0.85;
              o.sorted = perfect;
              o.lane = (Math.random() - 0.5) * 9;
            } else {
              o.u = 0.08;
              o.ringAngle += 0.2;
            }
          }
        }
      }

      // Run pairwise ore-to-ore & bumper collision pass on all conveyor belts
      this.resolveBeltCollisions(st, dt, isAttract);
    }

    updateRigB(st, dt) {
      if (!st.dualActive) return;

      // Secondary centrifuge (Rig B) tracks counter-synchronized angular speed with Rig A!
      const targetOmegaB = st.centrifugeActive ? -st.omega : -0.25;
      st.rigBOmega += (targetOmegaB - st.rigBOmega) * Math.min(1, dt * 3.8);
      st.rigBTheta = normAngle(st.rigBTheta + st.rigBOmega * dt);

      // Live synchronization percentage between Rig A and Rig B
      const err = Math.abs(Math.abs(st.rigBOmega) - Math.abs(st.omega));
      st.rigBSync = clamp(Math.round(100 - err * 42), 18, 100);

      // Rotate ores inside Rig B's separate 3 collector rings (inner=Ti/Fe, mid=Ma/Cu, outer=Pt/Au)
      const ringSpeeds = [0.6, 0.95, 1.35];
      for (let i = 0; i < st.rigBOres.length; i++) {
        const bo = st.rigBOres[i];
        bo.angle = normAngle(bo.angle + st.rigBOmega * ringSpeeds[bo.ring] * 0.55 * dt);
      }

      // Dynamic crossover conveyor pattern cycles smoothly every 6.5 seconds on L3!
      if (st.level.complexConveyors) {
        st.crossBeltTimer += dt;
        if (st.crossBeltTimer >= 6.5) {
          st.crossBeltTimer = 0;
          st.crossBeltDir *= -1;
          if (this.mode === 'playing') {
            this.addCallout(455, -172, st.crossBeltDir > 0 ? 'X-BELT ▸' : '◂ X-BELT', '#6cf0bf');
          }
        }
        st.crossBeltOffset = ((st.crossBeltOffset + st.crossBeltDir * 95 * dt) % 16 + 16) % 16;
      }
    }

    hitTestMachine(wx, wy) {
      if (Math.hypot(wx + 573, wy - 74) < 62 || (wx >= -650 && wx <= -475 && wy >= -70 && wy <= 132)) {
        return 'drum';
      }
      if (Math.hypot(wx - 544, wy - 68) < 70 || (wx >= 475 && wx <= 650 && wy >= -80 && wy <= 138)) {
        return 'separator';
      }
      if (Math.hypot(wx, wy) < 74) {
        return 'centrifuge';
      }
      return null;
    }

    selectMachine(name) {
      if (!this.state) return;
      this.state.selectedMachine = name;
      this.sound.playClick();
      const labels = {
        drum: 'DENSITY DRUM SELECTED · Q/E or Drag/Wheel',
        centrifuge: 'CENTRIFUGE SELECTED · C or Dbl-Click Hub',
        separator: 'ORE SEPARATOR SELECTED · F Mode · Q/E Trim'
      };
      this.showBanner(labels[name], '', 1.8);
      this.syncMachineryUI();
    }

    cycleSelectedMachine() {
      const order = ['drum', 'centrifuge', 'separator'];
      const cur = order.indexOf(this.state?.selectedMachine || 'centrifuge');
      this.selectMachine(order[(cur + 1) % order.length]);
    }

    toggleCentrifugePower() {
      if (!this.state) return;
      const st = this.state;
      st.centrifugeActive = !st.centrifugeActive;
      this.sound.playClick();

      if (st.centrifugeActive) {
        st.centrifugeActivations = (st.centrifugeActivations || 0) + 1;
        const cyclePos = st.centrifugeActivations % 3;

        if (cyclePos === 0) {
          // Every 3rd activation: automatically reverse both adjacent conveyor belts!
          st.beltDirs.upperIn *= -1;
          st.beltDirs.upperOut *= -1;
          st.beltWarnTimer = 3.2;
          st.beltRevArmed = false;

          const inLabel = st.beltDirs.upperIn > 0 ? 'FWD ▸' : '◂ REV';
          const outLabel = st.beltDirs.upperOut > 0 ? 'FWD ▸' : '◂ REV';

          this.sound.playClang(0.55);
          this.sound.playReversal();
          this.sound.playLockTick(0.95);
          this.addCallout(-470, -10, `AUTO ${inLabel}`, '#ff9f43');
          this.addCallout(472, -16, `AUTO ${outLabel}`, '#ff9f43');
          this.spawnParticles(-386, 12, 12, '#ffb838', 110, 3.0, 0.45);
          this.spawnParticles(386, -12, 12, '#ffb838', 110, 3.0, 0.45);
          this.showBanner(`⚠ 3RD ACTIVATION · ADJACENT BELTS REVERSED (${inLabel} / ${outLabel})`, 'danger', 3.2);
        } else if (cyclePos === 2) {
          // Pre-warning before the 3rd activation triggers auto-reversal
          st.beltRevArmed = true;
          this.addCallout(0, -48, 'REV ARMED (2/3)', '#f2c45a');
          this.showBanner('⚠ WARNING: NEXT ACTIVATION REVERSES ADJACENT BELTS', '', 2.6);
        } else {
          st.beltRevArmed = false;
          this.addCallout(0, -48, `RIG ACTIVE (${cyclePos}/3)`, '#6cf0bf');
          this.showBanner(`CENTRIFUGE ACTIVATED · CYCLE ${cyclePos}/3`, 'ok', 1.6);
        }
      } else {
        this.addCallout(0, -48, 'RIG STANDBY', '#f2c45a');
        this.showBanner(
          st.beltRevArmed
            ? 'STANDBY · NEXT ON REVERSES ADJACENT BELTS!'
            : 'CENTRIFUGE IDLE · FAST COOLING',
          st.beltRevArmed ? 'danger' : '',
          2.0
        );
      }
      this.syncMachineryUI();
    }

    cycleSeparationMode() {
      if (!this.state) return;
      this.state.sepMode = (this.state.sepMode + 1) % 3;
      const names = ['RAW SLAG', 'AUTO MAG', 'PURE ORE'];
      const colors = ['#b8c4cf', '#6cf0bf', '#ffdf78'];
      this.sound.playLockTick(this.state.sepMode * 0.45);
      this.sound.playOreSort(this.state.sepMode / 2);
      this.addCallout(544, -22, names[this.state.sepMode], colors[this.state.sepMode]);
      this.showBanner(`SEPARATOR MODE: ${names[this.state.sepMode]}`, this.state.sepMode === 2 ? 'ok' : '', 1.6);
      this.syncMachineryUI();
    }

    syncMachineryUI() {
      const st = this.state;
      if (!st || !this.elMachBar) return;

      const sel = st.selectedMachine;
      this.elMachSelectDrum.classList.toggle('selected', sel === 'drum');
      this.elMachSelectCent.classList.toggle('selected', sel === 'centrifuge');
      this.elMachSelectSep.classList.toggle('selected', sel === 'separator');

      const dPct = Math.round(st.drumDensity * 100);
      this.elMachDrumVal.textContent = `${dPct}%`;
      this.elMachDrumBar.style.width = `${dPct}%`;

      const on = st.centrifugeActive;
      this.elMachCentState.textContent = on ? 'ACTIVE' : 'IDLE';
      this.elMachCentState.className = 'mach-sub ' + (on ? 'state-on' : 'state-off');
      this.elMachCentLed.classList.toggle('on', on);
      this.elMachTogglePower.classList.toggle('off', !on);
      this.elMachPowerLabel.textContent = on ? 'ON' : 'OFF';
      if (this.elMachRevCycle) {
        const pips = this.elMachRevCycle.querySelectorAll('i');
        const cyclePos = (st.centrifugeActivations || 0) % 3;
        const armed = cyclePos === 2;
        pips.forEach((pip, idx) => {
          pip.classList.toggle('lit', idx < cyclePos);
          pip.classList.toggle('armed', armed && idx === 2);
        });
      }

      const modes = ['RAW', 'AUTO', 'PURE'];
      this.elMachSepMode.textContent = modes[st.sepMode];
      this.elMachSepBar.style.width = `${Math.round(st.sepTrim * 100)}%`;

      this.elMachOreTons.textContent = `${st.oreTons.toFixed(1)}t`;
      const liveAcc = st.sortedTotal > 0 ? Math.round((st.sortedCorrect / st.sortedTotal) * 100) : Math.round(st.purity);
      this.elMachPurity.textContent = `${liveAcc}%`;
      if (this.elCntRing0) {
        this.elCntRing0.textContent = String(st.ringCounts[0] || 0);
        this.elCntRing1.textContent = String(st.ringCounts[1] || 0);
        this.elCntRing2.textContent = String(st.ringCounts[2] || 0);
      }
      if (this.elMachAlignBadge) {
        const aligned = Math.abs(st.collectorOffset || 0) <= 0.085;
        this.elMachAlignBadge.textContent = aligned ? 'ALIGN' : 'SHIFT';
        this.elMachAlignBadge.className = 'align-badge ' + (aligned ? 'ok' : 'warn');
      }
      if (this.elMachToggleBeltDir && st.beltDirs) {
        const fwdCount = Object.values(st.beltDirs).filter((d) => d > 0).length;
        const isRev = fwdCount < 2;
        this.elMachToggleBeltDir.classList.toggle('rev', isRev);
        this.elMachBeltDirIcon.textContent = fwdCount === 4 ? '▸▸' : fwdCount === 0 ? '◂◂' : '⇄';
        this.elMachBeltDirLabel.textContent = fwdCount === 4 ? 'FWD' : fwdCount === 0 ? 'REV' : 'MIX';
      }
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
      this.elLevelsOverlay.classList.add('hidden');
      this.elInstructionsOverlay.classList.add('hidden');
      this.elSettingsOverlay.classList.add('hidden');
      this.elExitOverlay.classList.add('hidden');
      this.elPauseOverlay.classList.add('hidden');
      this.elCompleteOverlay.classList.add('hidden');
      this.elFailOverlay.classList.add('hidden');
    }

    startLevel(idx) {
      this.selectedLevelIdx = idx;
      this.progress.lastPlayedLevel = idx;
      this.saveProgress();
      this.activeSubModal = null;
      this.settingsReturnTo = 'title';
      this.hideAllOverlays();
      this.elAtmosphere.classList.add('hidden');
      this.elHud.classList.remove('hidden');
      const pt = document.getElementById('proTelemetryStrip');
      if (pt) pt.classList.remove('hidden');
      this.elMachBar.classList.remove('hidden');
      this.guideDismissed = false;
      this.wheelWinchImpulse = 0;
      this.initStateForLevel(idx, false);
      if (this.state.level && this.state.level.environment) {
        this.sound.setLevelTheme(this.state.level.environment.id);
      }
      this.mode = 'playing';
      this.applyTouchDeckVisibility();
      this.syncAudioUI();
      this.updateGuideCard();
      this.showBanner(this.state.level.banner, '', 3.1);
    }

    updateGuideCard() {
      if (!this.elGuideCard) return;
      const st = this.state;
      const obj = st?.objectives?.[st.objectiveIndex];
      const shouldShow = this.mode === 'playing' && !this.guideDismissed && obj && typeof obj.hint === 'string';
      this.elGuideCard.classList.toggle('hidden', !shouldShow);
      if (shouldShow) {
        this.elGuideStepBadge.textContent = `GUIDE ${st.objectiveIndex + 1} / ${st.objectives.length}`;
        this.elGuideText.textContent = obj.hint;
      }
    }

    showTitle() {
      this.mode = 'title';
      this.activeSubModal = null;
      this.settingsReturnTo = 'title';
      this.hideAllOverlays();
      this.elHud.classList.add('hidden');
      const ptHide = document.getElementById('proTelemetryStrip');
      if (ptHide) ptHide.classList.add('hidden');
      this.elMachBar.classList.add('hidden');
      if (this.elGuideCard) this.elGuideCard.classList.add('hidden');
      this.elDeck.classList.add('hidden');
      this.elBanner.classList.add('hidden');
      this.elAtmosphere.classList.remove('hidden');
      this.elTitleOverlay.classList.remove('hidden');
      this.sound.updateLoops({ active: false });
      this.initStateForLevel(this.selectedLevelIdx, true);
      this.renderLevelGrid();
      this.syncAllMenuUI();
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
      if (lv.unlimitedTime) {
        // Unlimited time beginner mode: always 2★ minimum, 3★ for zero hull hits!
        stars = st.hull === lv.hull ? 3 : 2;
      } else {
        if (st.elapsed <= lv.parTime) stars = 2;
        if (st.elapsed <= lv.maxTime3Star && st.hull === lv.hull) stars = 3;
      }

      const idx = this.selectedLevelIdx;
      const accBonus = st.sortedTotal > 0 ? Math.round((st.sortedCorrect / st.sortedTotal) * 300) : 150;
      const timeBonus = lv.unlimitedTime
        ? 200
        : Math.max(0, Math.round(((lv.timeLimit || lv.parTime * 2) - st.elapsed) * 12));
      const runScore = (lv.id * 400) + (stars * 300) + (st.hull * 150) + Math.round(st.oreTons * 18) + accBonus + timeBonus;

      if (!Array.isArray(this.progress.completedStages)) this.progress.completedStages = Array(this.levels.length).fill(false);
      if (!Array.isArray(this.progress.bestScores)) this.progress.bestScores = Array(this.levels.length).fill(0);

      const prevBestScore = this.progress.bestScores[idx] || 0;
      const isNewHighScore = runScore > prevBestScore;
      const prevUnlocked = this.progress.highestUnlocked;
      const justUnlocked = idx + 1 < this.levels.length && prevUnlocked < idx + 2;

      this.progress.completedStages[idx] = true;
      this.progress.stars[idx] = Math.max(this.progress.stars[idx] || 0, stars);
      if (this.progress.bestTimes[idx] === null || st.elapsed < this.progress.bestTimes[idx]) {
        this.progress.bestTimes[idx] = st.elapsed;
      }
      this.progress.bestScores[idx] = Math.max(prevBestScore, runScore);
      if (justUnlocked) {
        this.progress.highestUnlocked = idx + 2;
        this.progress.lastPlayedLevel = idx + 1;
      } else {
        this.progress.lastPlayedLevel = idx;
      }
      this.saveProgress();

      const isFinal = idx === this.levels.length - 1;
      this.elCompleteEyebrow.textContent = isFinal
        ? 'ALL 5 SECTORS CERTIFIED'
        : `${lv.code} CLEARED · SCORE ${runScore.toLocaleString()}${isNewHighScore ? ' (NEW BEST!)' : ''}`;
      this.elCompleteTitle.textContent = isFinal ? 'CONGRATULATIONS, MASTER!' : 'CONGRATULATIONS!';
      this.elCompleteStars.innerHTML = [0, 1, 2]
        .map((i) => `<span class="${i < stars ? 'earned' : ''}">★</span>`)
        .join('');
      const elObj = document.getElementById('statObjectives');
      if (elObj) elObj.textContent = `${st.objectives.length}/${st.objectives.length}`;
      const elSc = document.getElementById('statScore');
      if (elSc) elSc.textContent = runScore.toLocaleString();
      const elRew = document.getElementById('statReward');
      if (elRew) elRew.textContent = `+${stars * 150 + lv.id * 100} XP`;
      this.elStatTime.textContent = `${st.elapsed.toFixed(1)}s`;
      this.elStatPeakG.textContent = `${st.peakG.toFixed(1)}G`;
      this.elStatHull.textContent = `${st.hull}/${lv.hull}`;

      // Spawn celebratory confetti burst
      const confetti = document.getElementById('confettiLayer');
      if (confetti) {
        confetti.innerHTML = '';
        const palette = ['#ffd05c', '#6cf0bf', '#ff6b4a', '#5ec8ff', '#ffffff', '#1ea87a'];
        for (let i = 0; i < 48; i++) {
          const piece = document.createElement('span');
          piece.className = 'confetti-piece';
          piece.style.left = `${Math.random() * 100}%`;
          piece.style.background = palette[i % palette.length];
          piece.style.animationDuration = `${2.1 + Math.random() * 1.8}s`;
          piece.style.animationDelay = `${Math.random() * 0.45}s`;
          confetti.appendChild(piece);
        }
      }

      const unlockMsg = justUnlocked
        ? ` 🔓 ${this.levels[idx + 1].code} · ${this.levels[idx + 1].name} unlocked!`
        : '';

      if (stars === 3) {
        this.elCompleteNote.textContent = (lv.unlimitedTime
          ? 'Calm training saved — full 3★!'
          : 'Flawless run — progress saved with 3★!') + unlockMsg;
      } else if (stars === 2) {
        this.elCompleteNote.textContent = (lv.unlimitedTime
          ? 'Saved! Zero hull hits earns all 3★.'
          : `Saved! 3★ goal: under ${lv.maxTime3Star}s with zero hits.`) + unlockMsg;
      } else {
        this.elCompleteNote.textContent = `Saved! 2★ goal: finish under ${lv.parTime}s.` + unlockMsg;
      }

      if (this.elGuideCard) this.elGuideCard.classList.add('hidden');

      if (window.Achievements) {
        const allDone = this.progress.completedStages.every(Boolean);
        window.Achievements.checkOnComplete(st, lv, allDone);
      }

      this.elBtnNextLevel.textContent = isFinal ? 'FINISH & MENU' : 'NEXT LEVEL';
      this.elCompleteOverlay.classList.remove('hidden');
      this.elBanner.classList.add('hidden');
    }

    failLevel(title, reason) {
      this.mode = 'failed';
      this.sound.updateLoops({ active: false });
      this.sound.playDefeat();
      const st = this.state;
      this.elFailTitle.textContent = title ? `GAME OVER — ${title}` : 'GAME OVER';
      this.elFailReason.textContent = reason;
      const failedCount = Math.max(0, st.objectives.length - st.objectiveIndex);
      const timeLeft = st.level.timeLimit ? `${Math.max(0, st.level.timeLimit - st.elapsed).toFixed(1)}s` : '∞';
      const elFailObj = document.getElementById('failObjectives');
      if (elFailObj) elFailObj.textContent = `${failedCount}`;
      const elFailTL = document.getElementById('failTimeLeft');
      if (elFailTL) elFailTL.textContent = timeLeft;
      const elFailOres = document.getElementById('failOres');
      if (elFailOres) elFailOres.textContent = `${st.sortedCorrect || st.sortedTotal || 0}`;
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
      st.shake = this.settings.screenShake ? 1.0 : 0;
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

      // Animated attract-mode rig behind Main Menu / sub-modals
      if (this.mode === 'title') {
        st.time += dt;
        st.drumAngle += dt * (0.8 + st.drumDensity * 1.1);
        st.omega = 0.95;
        st.theta = normAngle(st.theta + st.omega * dt);
        st.r = lv.startRadius + Math.sin(st.time * 0.78) * 62;
        st.gondolaAngle = st.theta - 0.07;
        st.gx = Math.cos(st.gondolaAngle) * st.r;
        st.gy = Math.sin(st.gondolaAngle) * st.r;
        st.gForce = (st.omega * st.omega * st.r) / G_SCALE;
        st.sheaveAngle += Math.cos(st.time * 0.78) * 0.045;
        st.booms.forEach((b) => { b.angle = normAngle(b.angle + b.omega * dt); });
        this.updateRigB(st, dt);
        this.updateOres(st, dt, true);
        this.updateTrail(st);
        return;
      }

      if (this.mode === 'exited') {
        st.omega *= Math.pow(0.2, dt);
        st.theta = normAngle(st.theta + st.omega * dt);
        st.gx = Math.cos(st.theta) * st.r;
        st.gy = Math.sin(st.theta) * st.r;
        st.gondolaAngle = st.theta;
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
      if (lv.timeLimit && st.elapsed >= lv.timeLimit) {
        st.elapsed = lv.timeLimit;
        this.failLevel('TIME EXPIRED', `The ${lv.timeLimit}-second ridge storm window closed.`);
        return;
      }
      if (lv.timeLimit && !st.timeWarned15 && lv.timeLimit - st.elapsed <= 15) {
        st.timeWarned15 = true;
        this.sound.playLockTick(0.95);
        this.showBanner('⚠ 15 SECONDS REMAINING!', 'danger', 2.4);
      }
      if (st.invuln > 0) st.invuln = Math.max(0, st.invuln - dt);
      if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 3.8);

      const inpCW = this.keys.cw || this.touchControls.cw ? 1 : 0;
      const inpCCW = this.keys.ccw || this.touchControls.ccw ? 1 : 0;
      const inpIn = this.keys.reelIn || this.touchControls.reelIn ? 1 : 0;
      const inpOut = this.keys.reelOut || this.touchControls.reelOut ? 1 : 0;
      const braking = this.keys.brake || this.touchControls.brake;
      st.braking = braking;

      // Keyboard rotation for Density Drum (Q/E) & Ore Separator Trim (Z/X or Q/E when selected)
      const qVal = (this.keys.drumInc ? 1 : 0) - (this.keys.drumDec ? 1 : 0);
      const zVal = (this.keys.trimInc ? 1 : 0) - (this.keys.trimDec ? 1 : 0);
      if (st.selectedMachine === 'separator') {
        st.sepTrim = clamp(st.sepTrim + (qVal + zVal) * 0.42 * dt, 0.1, 1.0);
      } else {
        st.drumDensity = clamp(st.drumDensity + qVal * 0.42 * dt, 0.1, 1.0);
        st.sepTrim = clamp(st.sepTrim + zVal * 0.42 * dt, 0.1, 1.0);
      }
      st.drumAngle += dt * (0.6 + st.drumDensity * 2.1 + qVal * 1.4);

      // Live Ore Separation purity & automatic mixed ore spawning/transport
      const densitySweet = 1 - Math.min(1, Math.abs(st.drumDensity - 0.62) / 0.55);
      const modeMult = st.sepMode === 2 ? 1.0 : st.sepMode === 1 ? 0.85 : 0.48;
      const targetPurity = clamp(32 + densitySweet * 34 + modeMult * 22 + st.sepTrim * 11, 22, 99);
      st.purity += (targetPurity - st.purity) * Math.min(1, dt * 3.5);
      this.updateOres(st, dt, false);
      this.updateRigB(st, dt);

      const spinDir = st.centrifugeActive ? (inpCW - inpCCW) : 0;
      let winchDir = inpOut - inpIn;

      if (Math.abs(this.wheelWinchImpulse) > 1) {
        winchDir += clamp(this.wheelWinchImpulse / 140, -1.2, 1.2);
        this.wheelWinchImpulse *= Math.pow(0.06, dt);
      } else {
        this.wheelWinchImpulse = 0;
      }

      const rPrev = st.r;
      const targetVr = clamp(winchDir, -1.2, 1.2) * lv.winchMaxSpeed;
      st.vr += (targetVr - st.vr) * Math.min(1, dt * 14);
      st.r = clamp(st.r + st.vr * dt, lv.minRadius, lv.maxRadius);
      if ((st.r <= lv.minRadius && st.vr < 0) || (st.r >= lv.maxRadius && st.vr > 0)) {
        st.vr = 0;
      }
      const dr = st.r - rPrev;
      st.sheaveAngle += dr / 13;

      // Conservation of Angular Momentum
      if (Math.abs(dr) > 0.0001) {
        const inertiaPrev = rPrev * rPrev + I_HUB;
        const inertiaNow = st.r * st.r + I_HUB;
        st.omega = clamp(st.omega * (inertiaPrev / inertiaNow), -5.4, 5.4);
      }

      const radiusFactor = 0.45 + 0.55 * (st.r / 200);
      let alpha = (spinDir * lv.motorTorque) / radiusFactor;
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

      // Crosswind gusts (with optional steady baseline ridge wind!)
      let windTangential = 0;
      if (lv.wind) {
        const steady = lv.wind.steady || 0;
        const cycle = st.elapsed % lv.wind.basePeriod;
        if (cycle > lv.wind.basePeriod - lv.wind.gustDuration) {
          const p = (cycle - (lv.wind.basePeriod - lv.wind.gustDuration)) / lv.wind.gustDuration;
          st.windActive = steady + Math.sin(p * Math.PI) * lv.wind.strength;
          st.windAngle = lv.wind.angleBase + Math.sin(st.elapsed * 0.35) * 0.28;
        } else {
          st.windActive = Math.max(steady, st.windActive - dt * 2.2);
          st.windAngle = lv.wind.angleBase + Math.sin(st.elapsed * 0.25) * 0.18;
        }
        const gustSide = Math.sin(st.windAngle - st.gondolaAngle);
        windTangential = gustSide * st.windActive * 0.62;
      } else {
        st.windActive = 0;
      }

      const swayMult = lv.swayFactor || 1.0;
      const instability = lv.cableInstability || 0;
      const flutterLag = instability > 0
        ? (Math.sin(st.time * 7.8) * 0.085 + Math.sin(st.time * 13.4) * 0.045) * instability * (0.45 + st.windActive * 0.55)
        : 0;
      const flutterR = instability > 0
        ? Math.sin(st.time * 9.2) * 14 * instability * (0.4 + st.windActive * 0.5) * dt
        : 0;
      if (flutterR !== 0) {
        st.r = clamp(st.r + flutterR, lv.minRadius, lv.maxRadius);
      }

      const targetLag = clamp((-alpha * 0.042 + windTangential * 0.18 + flutterLag) * swayMult, -0.52, 0.52);
      const springK = (36 + st.gForce * 8) / (0.8 + swayMult * 0.22);
      const damper = Math.max(4.1, 8.5 / Math.sqrt(swayMult));
      st.lagVel += ((targetLag - st.lag) * springK - st.lagVel * damper) * dt;
      st.lag = clamp(st.lag + st.lagVel * dt, -0.56, 0.56);

      st.prevGx = st.gx;
      st.prevGy = st.gy;
      st.gondolaAngle = normAngle(st.theta + st.lag);
      st.gx = Math.cos(st.gondolaAngle) * st.r;
      st.gy = Math.sin(st.gondolaAngle) * st.r;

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
        const coolBonus = (st.centrifugeActive ? 1.0 : 1.95) * (0.9 + (st.purity / 100) * 0.25);
        st.heat = Math.max(0, st.heat - lv.coolRate * coolBonus * dt);
      }

      st.tensionRatio = Math.max(instantTension * 0.85, st.heat);
      if (st.heat >= 1.0) {
        st.snapped = true;
        st.snapTimer = 0;
        st.shake = this.settings.screenShake ? 1.4 : 0;
        this.sound.playSnap();
        this.spawnParticles(Math.cos(st.theta) * 42, Math.sin(st.theta) * 42, 26, '#ffae42', 260, 4.2, 0.65);
        this.spawnParticles(st.gx, st.gy, 18, '#ff5833', 210, 4.5, 0.65);
        this.addCallout(st.gx, st.gy - 18, 'SNAP!', '#ff4c3b');
        return;
      }

      st.booms.forEach((b) => { b.angle = normAngle(b.angle + b.omega * dt); });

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

      this.checkCollisions(st);
      if (this.mode !== 'playing') return;

      this.checkObjectives(st, dt);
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

      for (const p of st.level.pylons) {
        const px = Math.cos(p.angle) * p.radius;
        const py = Math.sin(p.angle) * p.radius;
        if (Math.hypot(st.gx - px, st.gy - py) < p.size + GONDOLA_RADIUS - 3) {
          this.damageHull('PYLON!', -0.45);
          return;
        }
      }

      for (const b of st.booms) {
        const x1 = Math.cos(b.angle) * b.innerR;
        const y1 = Math.sin(b.angle) * b.innerR;
        const x2 = Math.cos(b.angle) * b.outerR;
        const y2 = Math.sin(b.angle) * b.outerR;
        if (distPointToSegment(st.gx, st.gy, x1, y1, x2, y2) < b.width * 0.5 + GONDOLA_RADIUS - 2) {
          this.damageHull('BOOM!', -0.55);
          return;
        }
      }

      for (const v of st.steamVents) {
        if (v.state !== 'active') continue;
        if (st.r >= v.innerR - 6 && st.r <= v.outerR + 8 && angleDiff(st.gondolaAngle, v.angle) <= v.halfArc) {
          this.damageHull('STEAM!', 0.5);
          return;
        }
      }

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
        if (distPointToSegment(bx, by, st.prevGx, st.prevGy, st.gx, st.gy) <= obj.radiusTol + GONDOLA_RADIUS - 2) {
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
        this.updateGuideCard();
        if (nextObj.type === 'dock') {
          this.showBanner('BRAKE INTO DOCKING BAY (<0.95G)', 'ok', 3.0);
        } else if (nextObj.type === 'hold') {
          this.showBanner(`HOLD ${nextObj.label}`, '', 2.4);
        }
      }
    }

    updateTrail(st) {
      const last = st.trail[st.trail.length - 1];
      if (!last || Math.hypot(st.gx - last.x, st.gy - last.y) > 5) {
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
      if (lv.unlimitedTime) {
        this.elTimer.textContent = '∞ NO LIMIT';
        this.elTimer.className = 'mono-val';
      } else if (lv.timeLimit) {
        const rem = Math.max(0, lv.timeLimit - st.elapsed);
        this.elTimer.textContent = `${rem.toFixed(1)}s`;
        this.elTimer.className = 'mono-val' + (rem <= 10 ? ' danger' : rem <= 25 ? ' warn' : '');
      } else {
        this.elTimer.textContent = `${st.elapsed.toFixed(1)}s`;
        this.elTimer.className = 'mono-val';
      }

      this.elGForce.innerHTML = `${st.gForce.toFixed(1)}<small>G</small>`;
      this.elGForce.className = 'telemetry-val' + (st.tensionRatio > 0.9 ? ' danger' : st.tensionRatio > 0.72 ? ' warn' : '');

      this.elCable.innerHTML = `${(st.r / 11).toFixed(1)}<small>m</small>`;
      this.elStressBar.style.width = `${clamp(st.tensionRatio * 100, 0, 100).toFixed(1)}%`;
      this.syncMachineryUI();

      // Update Professional Telemetry Strip
      const elScore = document.getElementById('hudScore');
      if (elScore) {
        const oreCount = st.ores ? st.ores.length : 0;
        const rots = Math.abs(st.totalAngle || st.angle || 0) / (Math.PI * 2);
        const acts = st.activationCount || 0;
        const objPct = st.objectives.length > 0 ? Math.round((Math.min(st.objectiveIndex, st.objectives.length) / st.objectives.length) * 100) : 0;
        const scoreVal = Math.round(st.objectiveIndex * 250 + oreCount * 10 + (st.peakG || 0) * 40);
        elScore.textContent = String(scoreVal);
        const elOre = document.getElementById('hudOreCount');
        if (elOre) elOre.textContent = String(oreCount);
        const elRot = document.getElementById('hudRotations');
        if (elRot) elRot.textContent = rots.toFixed(1);
        const elAct = document.getElementById('hudActivators');
        if (elAct) elAct.textContent = String(acts);
        const elBelt = document.getElementById('hudBeltDir');
        if (elBelt) elBelt.textContent = (st.beltDirs && st.beltDirs.upperIn < 0) ? '◂ REV' : 'FWD ▸';
        const elSepPct = document.getElementById('hudSepPct');
        if (elSepPct) elSepPct.textContent = `${objPct}%`;
        const elSepBar = document.getElementById('hudSepBar');
        if (elSepBar) elSepBar.style.width = `${objPct}%`;
      }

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
