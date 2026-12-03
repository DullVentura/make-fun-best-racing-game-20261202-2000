// Synthesised sound, no audio files: a WebAudio engine hum that follows the
// player's speed, plus beeps and chimes. Everything is guarded — a browser
// without audio (or a headless screenshot run) simply stays silent.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      engineOsc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, dur, type = 'sine', vol = 0.18, when = 0) {
    if (muted || !ensure()) return;
    try {
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch { /* silent */ }
  }

  return {
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    setMuted(m) {
      muted = m;
      if (engineGain) engineGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    engine(speed01, racing) {
      if (muted || !ctx || !engineGain) return;
      try {
        const f = 55 + speed01 * 165;
        engineOsc.frequency.value = f;
        engineOsc2.frequency.value = f * 1.5 + 3;
        engineGain.gain.value = racing ? 0.045 + speed01 * 0.05 : 0.02;
      } catch { /* silent */ }
    },
    engineOff() {
      if (engineGain) engineGain.gain.value = 0;
    },
    count(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.22, 'sine', 0.22);
    },
    lap() {
      beep(660, 0.12, 'triangle', 0.2);
      beep(880, 0.2, 'triangle', 0.2, 0.12);
    },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.28, 'triangle', 0.2, i * 0.14));
    },
    bump() {
      beep(140, 0.12, 'square', 0.1);
    },
  };
}
