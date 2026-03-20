/* ═══════════════════════════════════════════════════════════════
   SOUND ENGINE — Pure Web Audio API synthesis
   No external files needed. Tiny, performant, premium-feeling.
   ═══════════════════════════════════════════════════════════════ */

class SoundEngine {
    constructor() {
        this.ctx = null;
        this.enabled = true;
        this.volume = 0.3;
    }

    _ensure() {
        if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume();
    }

    _gain(vol) {
        this._ensure();
        const g = this.ctx.createGain();
        g.gain.value = (vol || 1) * this.volume;
        g.connect(this.ctx.destination);
        return g;
    }

    // Toggle ON — short rising tone
    toggleOn() {
        if (!this.enabled) return;
        this._ensure();
        const g = this._gain(0.4);
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(900, this.ctx.currentTime + 0.08);
        osc.connect(g);
        g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.12);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.12);
    }

    // Toggle OFF — short falling tone
    toggleOff() {
        if (!this.enabled) return;
        this._ensure();
        const g = this._gain(0.3);
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(400, this.ctx.currentTime + 0.1);
        osc.connect(g);
        g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.12);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.12);
    }

    // Click — tiny pop
    click() {
        if (!this.enabled) return;
        this._ensure();
        const g = this._gain(0.2);
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1200, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(600, this.ctx.currentTime + 0.04);
        osc.connect(g);
        g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.05);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.06);
    }

    // Success — two-note chime (notification sound)
    chime() {
        if (!this.enabled) return;
        this._ensure();
        const t = this.ctx.currentTime;

        [523, 784].forEach((freq, i) => {
            const g = this._gain(0.3);
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = freq;
            osc.connect(g);
            g.gain.setValueAtTime(0.001, t + i * 0.12);
            g.gain.exponentialRampToValueAtTime(0.3 * this.volume, t + i * 0.12 + 0.02);
            g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.2);
            osc.start(t + i * 0.12);
            osc.stop(t + i * 0.12 + 0.25);
        });
    }

    // Tab switch — soft whoosh using filtered noise
    tab() {
        if (!this.enabled) return;
        this._ensure();
        const g = this._gain(0.1);
        const bufferSize = this.ctx.sampleRate * 0.06;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 3000;
        filter.Q.value = 0.5;

        noise.connect(filter);
        filter.connect(g);
        g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);
        noise.start();
        noise.stop(this.ctx.currentTime + 0.08);
    }
}

// Export as global
window.SFX = new SoundEngine();
