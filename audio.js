/* Procedural Web Audio synthesizer for SHEAVE — Gondola Centrifuge */
(function () {
  const STORAGE_KEY = 'sheave_muted_v1';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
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
      this.muted = false;
      this.unlocked = false;

      try {
        this.muted = localStorage.getItem(STORAGE_KEY) === '1';
      } catch (_) {
        this.muted = false;
      }
    }

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.42;
        this.master.connect(this.ctx.destination);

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
        this.motorGain.connect(this.master);
        this.motorOsc.start();
        this.motorOsc2.start();

        // 2) Singing tensioned steel cable
        this.cableGain = this.ctx.createGain();
        this.cableGain.gain.value = 0;
        this.cableOsc = this.ctx.createOscillator();
        this.cableOsc.type = 'sine';
        this.cableOsc.frequency.value = 290;
        this.cableOsc.connect(this.cableGain);
        this.cableGain.connect(this.master);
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
        this.winchGain.connect(this.master);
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
        this.brakeGain.connect(this.master);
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
        this.windGain.connect(this.master);
        windNoise.start();

        this.unlocked = true;
      } catch (_) {
        this.unlocked = false;
      }
    }

    setMuted(muted) {
      this.muted = !!muted;
      try {
        localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
      } catch (_) {}
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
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
      if (!this.unlocked || !this.ctx || this.muted) return;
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
      gain.gain.linearRampToValueAtTime(0.2, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc2.start(now + 0.04);
      osc.stop(now + 0.38);
      osc2.stop(now + 0.38);
    }

    playLockTick(ratio) {
      if (!this.unlocked || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520 + ratio * 380, now);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playClang(intensity = 1) {
      if (!this.unlocked || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const vol = Math.min(0.4, 0.22 * intensity);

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
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.3);

      // Metallic ping overtone
      const ping = this.ctx.createOscillator();
      const pGain = this.ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(740, now);
      ping.frequency.exponentialRampToValueAtTime(420, now + 0.22);
      pGain.gain.setValueAtTime(vol * 0.65, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      ping.connect(pGain);
      pGain.connect(this.master);
      ping.start(now);
      ping.stop(now + 0.28);
    }

    playSnap() {
      if (!this.unlocked || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.42);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.48);

      if (this.noiseBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.28, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        src.connect(nGain);
        nGain.connect(this.master);
        src.start(now);
        src.stop(now + 0.2);
      }
    }

    playVictory() {
      if (!this.unlocked || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const chord = [261.63, 329.63, 392.0, 523.25];
      chord.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const t = now + i * 0.08;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.76);
      });
    }

    playClick() {
      if (!this.unlocked || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(280, now);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.05);
    }
  }

  window.SoundEngine = SoundEngine;
})();
