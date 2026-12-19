// Synthesised sound, no audio files: a propeller hum that follows airspeed, a bright
// two-note chime for a threaded ring, a soft tick for stars, a thud for impacts and a
// little fanfare on landing. The context starts on the first user gesture (browser rule)
// and M mutes everything.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 72;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(master);
    engineOsc.start();
    return true;
  }

  function tone(freq, at, dur, type = 'sine', gain = 0.22) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
    /** Engine hum follows speed and boost; silent on menus. */
    engine(speedKnots, flying) {
      if (!ctx || !engineOsc) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(46 + speedKnots * 0.42, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.055 : 0, t, 0.12);
    },
    ring(centre) {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(880, t, 0.22, 'sine', 0.24);
      tone(1318, t + 0.09, 0.3, 'sine', 0.22);
      if (centre) tone(1760, t + 0.18, 0.36, 'triangle', 0.2);
    },
    star() {
      if (!ensure()) return;
      tone(1568, ctx.currentTime, 0.16, 'triangle', 0.16);
    },
    fuel() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(523, t, 0.14, 'triangle', 0.18);
      tone(784, t + 0.1, 0.2, 'triangle', 0.18);
    },
    miss() {
      if (!ensure()) return;
      tone(220, ctx.currentTime, 0.28, 'sine', 0.16);
    },
    nearMiss() {
      if (!ensure()) return;
      tone(1175, ctx.currentTime, 0.12, 'triangle', 0.14);
    },
    thud() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(72, t, 0.34, 'sine', 0.4);
      tone(48, t, 0.42, 'triangle', 0.34);
    },
    fanfare() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.13, 0.42, 'triangle', 0.22));
    },
  };
}
