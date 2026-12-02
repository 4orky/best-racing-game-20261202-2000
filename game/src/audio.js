// Synthesised sound, no audio files: an engine hum that follows the car's speed, a skid
// hiss when the tail steps out, countdown beeps, a checkpoint chime and a finish fanfare.
// Everything is built on the Web Audio API after the first gesture, and every call is safe
// before the context exists or while muted.

export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 82;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 620;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      engineOsc2.start();
      // Looped noise for skids, kept silent until the car slides.
      const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const skid = context.createBufferSource();
      skid.buffer = noise;
      skid.loop = true;
      const skidFilter = context.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidGain = context.createGain();
      skidGain.gain.value = 0;
      skid.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(context.destination);
      skid.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, when, seconds, type, volume) {
    if (!context) return;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(volume, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, when + seconds);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(when);
    osc.stop(when + seconds + 0.05);
  }

  return {
    /** Call from any user gesture; sound starts from here. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    /** Engine and skid follow the car each frame; silent on the title screen. */
    update(speed, topSpeed, racing, drifting, offTrack) {
      if (!started || muted || !context) return;
      const ratio = Math.min(1, Math.max(0, speed / topSpeed));
      const t = context.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + ratio * 165, t, 0.06);
      engineOsc2.frequency.setTargetAtTime(78 + ratio * 240, t, 0.06);
      engineGain.gain.setTargetAtTime(racing ? 0.035 + ratio * 0.05 : 0, t, 0.1);
      const skid = drifting || (offTrack && speed > 120) ? 0.05 : 0;
      skidGain.gain.setTargetAtTime(skid, t, 0.08);
    },
    beep(final) {
      if (!ensure() || muted) return;
      tone(final ? 880 : 440, context.currentTime, final ? 0.5 : 0.16, 'sine', 0.16);
    },
    chime() {
      if (!ensure() || muted) return;
      const t = context.currentTime;
      tone(1046, t, 0.14, 'sine', 0.1);
      tone(1318, t + 0.09, 0.2, 'sine', 0.1);
    },
    boost() {
      if (!ensure() || muted) return;
      const t = context.currentTime;
      tone(520, t, 0.1, 'triangle', 0.12);
      tone(780, t + 0.07, 0.16, 'triangle', 0.12);
    },
    bump() {
      if (!ensure() || muted) return;
      tone(120, context.currentTime, 0.12, 'triangle', 0.18);
    },
    fanfare() {
      if (!ensure() || muted) return;
      const t = context.currentTime;
      const notes = [523, 659, 784, 1046, 784, 1046];
      notes.forEach((freq, i) => tone(freq, t + i * 0.13, 0.22, 'triangle', 0.14));
    },
    toggleMute() {
      muted = !muted;
      if (context) {
        if (muted) {
          engineGain.gain.setTargetAtTime(0, context.currentTime, 0.02);
          skidGain.gain.setTargetAtTime(0, context.currentTime, 0.02);
        }
      }
      return muted;
    },
    get isMuted() {
      return muted;
    },
  };
}
