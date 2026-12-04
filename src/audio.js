/**
 * Procedural Web Audio synthesizer for mechanical pull-chain acoustics,
 * incandescent filament hum, validation brownout flutter, and subtle UI feedback.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.humGain = null;
    this.humOscA = null;
    this.humOscB = null;
    this._noiseBuffer = null;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted && this.humGain && this.ctx) {
      this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  isMuted() {
    return this.muted;
  }

  _buildNoiseBuffer() {
    if (!this.ctx) return;
    const length = Math.floor(this.ctx.sampleRate * 0.2);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.25));
    }
    this._noiseBuffer = buffer;
  }

  _canPlay() {
    if (this.muted) return false;
    this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  playBeadTick(intensity = 0.5) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 3200 + Math.random() * 600;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(1400, now + 0.018);

    const vol = Math.min(0.06, 0.02 + intensity * 0.035);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  playSwitchToggle(isOn) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;

    // 1. Crisp metallic relay / brass pull-chain transient
    if (this._noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isOn ? 2800 : 1900, now);
      filter.Q.setValueAtTime(2.6, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(isOn ? 0.16 : 0.13, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.05);
    }

    // 2. Two-stage mechanical snap resonance
    const bodyOsc = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(isOn ? 920 : 680, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(isOn ? 260 : 180, now + 0.038);

    bodyGain.gain.setValueAtTime(0.11, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(this.ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.046);

    // Secondary brass spring echo 18ms later
    const pingOsc = this.ctx.createOscillator();
    const pingGain = this.ctx.createGain();
    pingOsc.type = 'sine';
    pingOsc.frequency.setValueAtTime(isOn ? 3600 : 2400, now + 0.016);
    pingOsc.frequency.exponentialRampToValueAtTime(isOn ? 1850 : 1100, now + 0.052);
    pingGain.gain.setValueAtTime(0.0001, now);
    pingGain.gain.setValueAtTime(0.035, now + 0.016);
    pingGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.058);

    pingOsc.connect(pingGain);
    pingGain.connect(this.ctx.destination);
    pingOsc.start(now + 0.014);
    pingOsc.stop(now + 0.062);

    // 3. Subtle incandescent warm hum pulse when turning ON
    if (isOn) {
      this._triggerFilamentHum();
    } else if (this.humGain) {
      this.humGain.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  _triggerFilamentHum() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (!this.humGain) {
      this.humGain = this.ctx.createGain();
      this.humGain.gain.setValueAtTime(0, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(220, now);

      this.humOscA = this.ctx.createOscillator();
      this.humOscA.type = 'sine';
      this.humOscA.frequency.setValueAtTime(60, now);

      this.humOscB = this.ctx.createOscillator();
      this.humOscB.type = 'triangle';
      this.humOscB.frequency.setValueAtTime(120, now);

      const subGainB = this.ctx.createGain();
      subGainB.gain.setValueAtTime(0.28, now);

      this.humOscA.connect(filter);
      this.humOscB.connect(subGainB);
      subGainB.connect(filter);
      filter.connect(this.humGain);
      this.humGain.connect(this.ctx.destination);

      this.humOscA.start(now);
      this.humOscB.start(now);
    }

    // Gentle ignition swell fading out to ultra-soft ambient warmth
    this.humGain.gain.cancelScheduledValues(now);
    this.humGain.gain.setValueAtTime(0.0001, now);
    this.humGain.gain.linearRampToValueAtTime(0.022, now + 0.08);
    this.humGain.gain.exponentialRampToValueAtTime(0.0035, now + 0.9);
    this.humGain.gain.setTargetAtTime(0, now + 1.2, 0.6);
  }

  playBrownout() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(62, now);
    osc.frequency.setValueAtTime(55, now + 0.09);
    osc.frequency.setValueAtTime(60, now + 0.17);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.03);
    gain.gain.setValueAtTime(0.015, now + 0.09);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playUiTick(pitch = 1) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1400 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(650 * pitch, now + 0.018);

    gain.gain.setValueAtTime(0.022, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.022);
  }

  playDiscFlip() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;

    if (this._noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, now);
      filter.frequency.exponentialRampToValueAtTime(860, now + 0.14);
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.34);
      filter.Q.setValueAtTime(1.4, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.34);
    }

    const ping = this.ctx.createOscillator();
    const pGain = this.ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(540, now + 0.24);
    ping.frequency.exponentialRampToValueAtTime(310, now + 0.34);
    pGain.gain.setValueAtTime(0.0001, now);
    pGain.gain.setValueAtTime(0.018, now + 0.24);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    ping.connect(pGain);
    pGain.connect(this.ctx.destination);
    ping.start(now + 0.23);
    ping.stop(now + 0.38);
  }

  playSuccessChime() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const freqs = [293.66, 440, 554.37, 659.25]; // D major add9 warm chord
    freqs.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + idx * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.028 / (1 + idx * 0.15), start + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.75);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.8);
    });
  }
}
