/* Procedural Web Audio synthesizer + Ambient Music Engine for SHEAVE */
(function () {
  const STORAGE_KEY = 'sheave_audio_v2';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.sfxGain = null;
      this.musicGain = null;
      this.master = null;

      // Loop nodes
      this.motorOsc = null;
      this.motorOsc2 = null;
      this.motorGain = null;
      this.cableOsc = null;
      this.cableGain = null;
      this.winchNoise = null;
      this.winchFilter = null;
      this.winchGain = null;
      this.windGain = null;
      this.windFilter = null;
      this.brakeGain = null;
      this.noiseBuf = null;

      // Procedural background music scheduler
      this.musicTimer = null;
      this.musicStep = 0;
      this.musicActive = false;
      this.currentTheme = 'meadow';

      // Persisted audio prefs
      this.sfxEnabled = true;
      this.musicEnabled = true;
      this.sfxVolume = 0.75;
      this.musicVolume = 0.45;
      this.unlocked = false;

      this.loadPrefs();
    }

    loadPrefs() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (typeof p.sfxEnabled === 'boolean') this.sfxEnabled = p.sfxEnabled;
          if (typeof p.musicEnabled === 'boolean') this.musicEnabled = p.musicEnabled;
          if (typeof p.sfxVolume === 'number') this.sfxVolume = Math.max(0, Math.min(1, p.sfxVolume));
          if (typeof p.musicVolume === 'number') this.musicVolume = Math.max(0, Math.min(1, p.musicVolume));
        } else {
          // Migrate legacy mute flag if present
          const legacy = localStorage.getItem('sheave_muted_v1');
          if (legacy === '1') {
            this.sfxEnabled = false;
            this.musicEnabled = false;
          }
        }
      } catch (_) {}
    }

    savePrefs() {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            sfxEnabled: this.sfxEnabled,
            musicEnabled: this.musicEnabled,
            sfxVolume: this.sfxVolume,
            musicVolume: this.musicVolume
          })
        );
      } catch (_) {}
    }

    // Legacy compatibility alias
    get muted() {
      return !this.sfxEnabled;
    }

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (this.musicEnabled && !this.musicActive) {
          this.startMusic();
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();

        this.master = this.ctx.createGain();
        this.master.gain.value = 0.85;
        this.master.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxEnabled ? this.sfxVolume * 0.52 : 0;
        this.sfxGain.connect(this.master);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicEnabled ? this.musicVolume * 0.34 : 0;
        this.musicGain.connect(this.master);

        // Shared noise buffer for winch whir, brake hiss, wind & clangs
        const sampleRate = this.ctx.sampleRate;
        const bufLen = sampleRate * 2;
        const noiseBuf = this.ctx.createBuffer(1, bufLen, sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuf = noiseBuf;

        // 1) Electric rotor motor hum
        this.motorGain = this.ctx.createGain();
        this.motorGain.gain.value = 0;
        const motorFilter = this.ctx.createBiquadFilter();
        motorFilter.type = 'lowpass';
        motorFilter.frequency.value = 260;

        this.motorOsc = this.ctx.createOscillator();
        this.motorOsc.type = 'sawtooth';
        this.motorOsc.frequency.value = 48;

        this.motorOsc2 = this.ctx.createOscillator();
        this.motorOsc2.type = 'triangle';
        this.motorOsc2.frequency.value = 96;

        this.motorOsc.connect(motorFilter);
        this.motorOsc2.connect(motorFilter);
        motorFilter.connect(this.motorGain);
        this.motorGain.connect(this.sfxGain);
        this.motorOsc.start();
        this.motorOsc2.start();

        // 2) Singing tensioned steel cable
        this.cableGain = this.ctx.createGain();
        this.cableGain.gain.value = 0;
        this.cableOsc = this.ctx.createOscillator();
        this.cableOsc.type = 'sine';
        this.cableOsc.frequency.value = 290;
        this.cableOsc.connect(this.cableGain);
        this.cableGain.connect(this.sfxGain);
        this.cableOsc.start();

        // 3) Sheave winch whirring noise
        this.winchFilter = this.ctx.createBiquadFilter();
        this.winchFilter.type = 'bandpass';
        this.winchFilter.frequency.value = 540;
        this.winchFilter.Q.value = 3.2;
        this.winchGain = this.ctx.createGain();
        this.winchGain.gain.value = 0;
        this.winchNoise = this.ctx.createBufferSource();
        this.winchNoise.buffer = noiseBuf;
        this.winchNoise.loop = true;
        this.winchNoise.connect(this.winchFilter);
        this.winchFilter.connect(this.winchGain);
        this.winchGain.connect(this.sfxGain);
        this.winchNoise.start();

        // 4) Magnetic brake hiss
        const brakeFilter = this.ctx.createBiquadFilter();
        brakeFilter.type = 'highpass';
        brakeFilter.frequency.value = 1400;
        this.brakeGain = this.ctx.createGain();
        this.brakeGain.gain.value = 0;
        const brakeNoise = this.ctx.createBufferSource();
        brakeNoise.buffer = noiseBuf;
        brakeNoise.loop = true;
        brakeNoise.connect(brakeFilter);
        brakeFilter.connect(this.brakeGain);
        this.brakeGain.connect(this.sfxGain);
        brakeNoise.start();

        // 5) Crosswind ambience
        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 320;
        this.windFilter.Q.value = 1.4;
        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0;
        const windNoise = this.ctx.createBufferSource();
        windNoise.buffer = noiseBuf;
        windNoise.loop = true;
        windNoise.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.sfxGain);
        windNoise.start();

        this.unlocked = true;

        if (this.musicEnabled) {
          this.startMusic();
        }
      } catch (_) {
        this.unlocked = false;
      }
    }

    syncGains() {
      if (!this.ctx || !this.sfxGain || !this.musicGain) return;
      const now = this.ctx.currentTime;
      this.sfxGain.gain.setTargetAtTime(this.sfxEnabled ? this.sfxVolume * 0.52 : 0, now, 0.04);
      this.musicGain.gain.setTargetAtTime(this.musicEnabled ? this.musicVolume * 0.34 : 0, now, 0.06);
    }

    setSfxEnabled(enabled) {
      this.sfxEnabled = !!enabled;
      this.savePrefs();
      this.syncGains();
      return this.sfxEnabled;
    }

    toggleSfx() {
      return this.setSfxEnabled(!this.sfxEnabled);
    }

    toggleMute() {
      return !this.toggleSfx();
    }

    setSfxVolume(vol) {
      this.sfxVolume = Math.max(0, Math.min(1, Number(vol) || 0));
      if (this.sfxVolume > 0 && !this.sfxEnabled) this.sfxEnabled = true;
      this.savePrefs();
      this.syncGains();
    }

    setMusicEnabled(enabled) {
      this.musicEnabled = !!enabled;
      this.savePrefs();
      this.syncGains();
      if (this.musicEnabled) {
        this.unlock();
        this.startMusic();
      } else {
        this.stopMusic();
      }
      return this.musicEnabled;
    }

    toggleMusic() {
      return this.setMusicEnabled(!this.musicEnabled);
    }

    setMusicVolume(vol) {
      this.musicVolume = Math.max(0, Math.min(1, Number(vol) || 0));
      if (this.musicVolume > 0 && !this.musicEnabled) {
        this.musicEnabled = true;
        this.startMusic();
      }
      this.savePrefs();
      this.syncGains();
    }

    setLevelTheme(themeId) {
      const next = themeId || 'meadow';
      if (this.currentTheme === next) return;
      this.currentTheme = next;
      if (this.musicActive) {
        this.stopMusic();
        this.startMusic();
      }
    }

    // Procedural royalty-free mountain-industrial themes per level environment
    startMusic() {
      if (this.musicActive || !this.unlocked || !this.ctx || !this.musicEnabled) return;
      this.musicActive = true;

      const themes = {
        meadow: {
          stepMs: 360,
          wave: 'triangle',
          bass: [98.0, 98.0, 110.0, 123.47, 130.81, 110.0, 98.0, 82.41],
          arp: [392.0, 493.88, 587.33, 493.88, 329.63, 440.0, 523.25, 440.0, 392.0, 587.33, 659.25, 587.33, 329.63, 392.0, 493.88, 392.0],
          cutoff: 1200,
          tickFreq: 4800
        },
        gale: {
          stepMs: 280,
          wave: 'triangle',
          bass: [82.41, 82.41, 98.0, 110.0, 123.47, 110.0, 98.0, 73.42],
          arp: [329.63, 392.0, 493.88, 587.33, 329.63, 440.0, 392.0, 493.88, 293.66, 392.0, 493.88, 440.0, 246.94, 329.63, 392.0, 329.63],
          cutoff: 1450,
          tickFreq: 5600
        },
        glacier: {
          stepMs: 330,
          wave: 'sine',
          bass: [110.0, 87.31, 98.0, 82.41],
          arp: [440.0, 523.25, 659.25, 783.99, 349.23, 440.0, 523.25, 659.25, 392.0, 493.88, 587.33, 739.99, 329.63, 392.0, 493.88, 659.25],
          cutoff: 1800,
          tickFreq: 6800
        },
        storm: {
          stepMs: 250,
          wave: 'sawtooth',
          bass: [65.41, 65.41, 77.78, 87.31, 98.0, 77.78, 73.42, 65.41],
          arp: [261.63, 311.13, 392.0, 523.25, 261.63, 349.23, 311.13, 392.0, 233.08, 293.66, 349.23, 466.16, 196.0, 261.63, 311.13, 392.0],
          cutoff: 980,
          tickFreq: 4200
        },
        foundry: {
          stepMs: 238,
          wave: 'sawtooth',
          bass: [73.42, 73.42, 77.78, 73.42, 87.31, 77.78, 73.42, 65.41],
          arp: [293.66, 311.13, 440.0, 466.16, 293.66, 440.0, 349.23, 311.13, 261.63, 349.23, 392.0, 466.16, 220.0, 293.66, 311.13, 440.0],
          cutoff: 880,
          tickFreq: 3600
        }
      };

      const theme = themes[this.currentTheme] || themes.meadow;
      const stepMs = theme.stepMs;
      const bassNotes = theme.bass;
      const arpNotes = theme.arp;

      const scheduleStep = () => {
        if (!this.musicActive || !this.ctx || !this.musicEnabled || this.ctx.state !== 'running') return;
        const now = this.ctx.currentTime;
        const idx = this.musicStep;

        // Soft warm arpeggio chime every step
        const arpFreq = arpNotes[idx % arpNotes.length];
        const osc = this.ctx.createOscillator();
        const flt = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = theme.wave;
        osc.frequency.setValueAtTime(arpFreq, now);
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(theme.cutoff, now);
        flt.frequency.exponentialRampToValueAtTime(Math.max(260, theme.cutoff * 0.32), now + 0.28);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(idx % 4 === 0 ? 0.14 : 0.085, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);

        osc.connect(flt);
        flt.connect(gain);
        gain.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.31);

        // Warm pulsing bass every 4 steps
        if (idx % 4 === 0) {
          const bFreq = bassNotes[Math.floor(idx / 4) % bassNotes.length];
          const bOsc = this.ctx.createOscillator();
          const bFlt = this.ctx.createBiquadFilter();
          const bGain = this.ctx.createGain();
          bOsc.type = 'sine';
          bOsc.frequency.setValueAtTime(bFreq, now);
          bFlt.type = 'lowpass';
          bFlt.frequency.value = 240;
          bGain.gain.setValueAtTime(0.001, now);
          bGain.gain.linearRampToValueAtTime(0.32, now + 0.06);
          bGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

          bOsc.connect(bFlt);
          bFlt.connect(bGain);
          bGain.connect(this.musicGain);
          bOsc.start(now);
          bOsc.stop(now + 1.18);
        }

        // Gentle mechanical rim tick on offbeats
        if (this.noiseBuf && idx % 2 === 1) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuf;
          const hpf = this.ctx.createBiquadFilter();
          hpf.type = 'highpass';
          hpf.frequency.value = theme.tickFreq;
          const tGain = this.ctx.createGain();
          tGain.gain.setValueAtTime(idx % 4 === 3 ? 0.048 : 0.026, now);
          tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

          src.connect(hpf);
          hpf.connect(tGain);
          tGain.connect(this.musicGain);
          src.start(now);
          src.stop(now + 0.045);
        }

        this.musicStep += 1;
      };

      scheduleStep();
      this.musicTimer = setInterval(scheduleStep, stepMs);
    }

    stopMusic() {
      this.musicActive = false;
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }

    updateLoops({ active, omegaAbs, tensionRatio, winchSpeedAbs, braking, windStrength }) {
      if (!this.unlocked || !this.ctx) return;
      const now = this.ctx.currentTime;

      if (!active) {
        this.motorGain.gain.setTargetAtTime(0, now, 0.08);
        this.cableGain.gain.setTargetAtTime(0, now, 0.06);
        this.winchGain.gain.setTargetAtTime(0, now, 0.05);
        this.brakeGain.gain.setTargetAtTime(0, now, 0.05);
        this.windGain.gain.setTargetAtTime(0, now, 0.12);
        return;
      }

      const normSpeed = Math.min(1, omegaAbs / 5.2);
      this.motorOsc.frequency.setTargetAtTime(46 + normSpeed * 115, now, 0.05);
      this.motorOsc2.frequency.setTargetAtTime(92 + normSpeed * 228, now, 0.05);
      this.motorGain.gain.setTargetAtTime(0.015 + normSpeed * 0.11, now, 0.06);

      const cableAmt = Math.max(0, (tensionRatio - 0.52) / 0.65);
      this.cableOsc.frequency.setTargetAtTime(240 + tensionRatio * 340, now, 0.04);
      this.cableGain.gain.setTargetAtTime(Math.min(0.11, cableAmt * 0.095), now, 0.05);

      const winchNorm = Math.min(1, winchSpeedAbs / 190);
      this.winchFilter.frequency.setTargetAtTime(420 + winchNorm * 720, now, 0.04);
      this.winchGain.gain.setTargetAtTime(winchNorm * 0.12, now, 0.03);

      const brakeAmt = braking && omegaAbs > 0.25 ? Math.min(1, omegaAbs / 2.2) : 0;
      this.brakeGain.gain.setTargetAtTime(brakeAmt * 0.09, now, 0.03);

      const windAmt = Math.min(1, windStrength || 0);
      this.windFilter.frequency.setTargetAtTime(260 + windAmt * 380, now, 0.1);
      this.windGain.gain.setTargetAtTime(windAmt * 0.11, now, 0.12);
    }

    playGate(progressIndex) {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const notes = [440, 493.88, 554.37, 659.25, 739.99, 880];
      const base = notes[Math.min(notes.length - 1, progressIndex % notes.length)];

      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(base, now);
      osc2.frequency.setValueAtTime(base * 1.5, now + 0.04);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc2.start(now + 0.04);
      osc.stop(now + 0.38);
      osc2.stop(now + 0.38);
    }

    playLockTick(ratio) {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520 + ratio * 380, now);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playClang(intensity = 1) {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const vol = Math.min(0.45, 0.25 * intensity);

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.24);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(980, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.26);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.3);

      const ping = this.ctx.createOscillator();
      const pGain = this.ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(740, now);
      ping.frequency.exponentialRampToValueAtTime(420, now + 0.22);
      pGain.gain.setValueAtTime(vol * 0.65, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      ping.connect(pGain);
      pGain.connect(this.sfxGain);
      ping.start(now);
      ping.stop(now + 0.28);
    }

    playSnap() {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.42);
      gain.gain.setValueAtTime(0.36, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.48);

      if (this.noiseBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.32, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        src.connect(nGain);
        nGain.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.2);
      }
    }

    playVictory() {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const chord = [261.63, 329.63, 392.0, 523.25, 659.25];
      chord.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i < 3 ? 'triangle' : 'sine';
        const t = now + i * 0.09;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.24, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 1.0);
      });
    }

    playDefeat() {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const notes = [293.66, 261.63, 220.0, 174.61];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const flt = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        const t = now + i * 0.16;
        osc.frequency.setValueAtTime(freq, t);
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(750, t);
        flt.frequency.exponentialRampToValueAtTime(220, t + 0.55);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
        osc.connect(flt);
        flt.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.66);
      });
    }

    playClick() {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.045);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.055);
    }

    playPowerDown() {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.55);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(900, now);
      flt.frequency.exponentialRampToValueAtTime(120, now + 0.55);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      osc.connect(flt);
      flt.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.6);
    }

    playOreSeparate(tier = 1) {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const base = 520 + (tier % 5) * 110;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    playConveyorTick(speed = 1) {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled || !this.noiseBuf) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bpf = this.ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 1100 + Math.min(800, speed * 260);
      bpf.Q.value = 2.4;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      src.connect(bpf);
      bpf.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.04);
    }

    playGearShift() {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      for (let i = 0; i < 2; i++) {
        const t = now + i * 0.048;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(i === 0 ? 180 : 128, t);
        osc.frequency.exponentialRampToValueAtTime(64, t + 0.04);
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.055);
      }
    }

    playCableSway(intensity = 1) {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const amp = Math.max(0.03, Math.min(0.18, intensity * 0.1));
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(92, now);
      osc.frequency.linearRampToValueAtTime(118 + intensity * 24, now + 0.14);
      osc.frequency.linearRampToValueAtTime(84, now + 0.34);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.38);
    }

    playDirectionReverse() {
      if (!this.unlocked || !this.ctx || !this.sfxEnabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const flt = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.28);
      flt.type = 'lowpass';
      flt.frequency.value = 1200;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.31);
      osc.connect(flt);
      flt.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.33);
    }
  }

  window.SoundEngine = SoundEngine;
})();
