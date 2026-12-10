(function () {
  function mount() {
    let ctx = null;
    let master = null;
    let scene = 'off';
    let nodes = [];
    let timers = [];
    let want = 'off';
    let enabled = false;

    function context() {
      if (ctx) return ctx;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
      return ctx;
    }

    function clear() {
      for (const timer of timers) clearInterval(timer);
      timers = [];
      for (const node of nodes) {
        try { node.stop?.(); } catch {}
        try { node.disconnect?.(); } catch {}
      }
      nodes = [];
    }

    function noise(audio, seconds, color) {
      const length = Math.floor(audio.sampleRate * seconds);
      const buffer = audio.createBuffer(1, length, audio.sampleRate);
      const data = buffer.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.02 * white) / 1.02;
        data[i] = color === 'white' ? white * 0.6 : brown * 3.4;
      }
      return buffer;
    }

    function source(audio, buffer, loop) {
      const node = audio.createBufferSource();
      node.buffer = buffer;
      node.loop = Boolean(loop);
      nodes.push(node);
      return node;
    }

    function gain(audio, value) {
      const node = audio.createGain();
      node.gain.value = value;
      nodes.push(node);
      return node;
    }

    function filter(audio, type, freq, q) {
      const node = audio.createBiquadFilter();
      node.type = type;
      node.frequency.value = freq;
      if (q) node.Q.value = q;
      nodes.push(node);
      return node;
    }

    function bed(audio, color, type, freq, volume) {
      const src = source(audio, noise(audio, 2, color), true);
      const tone = filter(audio, type, freq, 0.7);
      const amp = gain(audio, 0);
      src.connect(tone);
      tone.connect(amp);
      amp.connect(master);
      const now = audio.currentTime;
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(volume, now + 0.6);
      src.start();
      return {amp, tone};
    }

    function oneShot(audio, freq, dur, volume, delay, type) {
      const osc = audio.createOscillator();
      const amp = audio.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      osc.connect(amp);
      amp.connect(master);
      const now = audio.currentTime + (delay || 0);
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(volume, now + 0.02);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.start(now);
      osc.stop(now + dur + 0.03);
      osc.onended = () => { osc.disconnect(); amp.disconnect(); };
    }

    function rainDrop(audio, buffer, heavy) {
      const src = audio.createBufferSource();
      src.buffer = buffer;
      const tone = audio.createBiquadFilter();
      tone.type = 'bandpass';
      const now = audio.currentTime;
      const dur = heavy ? 0.24 : 0.08;
      tone.frequency.setValueAtTime(heavy ? 480 : 1200 + Math.random() * 1600, now);
      tone.frequency.exponentialRampToValueAtTime(heavy ? 160 : 420, now + dur);
      tone.Q.value = heavy ? 0.55 : 0.9;
      const amp = audio.createGain();
      src.connect(tone);
      tone.connect(amp);
      amp.connect(master);
      src.playbackRate.value = heavy ? 0.5 + Math.random() * 0.25 : 0.8 + Math.random() * 0.55;
      const peak = heavy ? 0.085 : 0.016 + Math.random() * 0.018;
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(peak, now + 0.01);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.onended = () => { src.disconnect(); tone.disconnect(); amp.disconnect(); };
      src.start(now);
      src.stop(now + dur + 0.02);
    }

    function droplet(audio, buffer) {
      const src = audio.createBufferSource();
      src.buffer = buffer;
      const tone = audio.createBiquadFilter();
      tone.type = 'bandpass';
      tone.frequency.value = 900 + Math.random() * 2200;
      tone.Q.value = 0.8;
      const amp = audio.createGain();
      src.connect(tone);
      tone.connect(amp);
      amp.connect(master);
      src.playbackRate.value = 0.7 + Math.random() * 1.1;
      const now = audio.currentTime;
      const peak = 0.03 + Math.random() * 0.045;
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(peak, now + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      src.onended = () => { src.disconnect(); tone.disconnect(); amp.disconnect(); };
      src.start(now);
      src.stop(now + 0.12);
    }

    function bell(audio) {
      const now = audio.currentTime;
      const freq = [523.25, 587.33, 659.25, 783.99][Math.floor(Math.random() * 4)];
      const amp = audio.createGain();
      amp.connect(master);
      const voices = [];
      for (const multiple of [1, 2.01]) {
        const osc = audio.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq * multiple;
        osc.connect(amp);
        osc.start(now);
        osc.stop(now + 2.6);
        voices.push(osc);
      }
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(0.045, now + 0.03);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
      voices[0].onended = () => { for (const osc of voices) osc.disconnect(); amp.disconnect(); };
    }

    function schedule(fn, gap) {
      const timer = setInterval(fn, gap);
      timers.push(timer);
    }

    function play(name) {
      const audio = context();
      if (!audio || !master) return;
      clear();
      if (name === 'off') return;
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      if (name === 'rain') {
        const low = bed(audio, 'brown', 'lowpass', 360, 0.08);
        const mid = bed(audio, 'brown', 'bandpass', 980, 0.04);
        bed(audio, 'white', 'highpass', 2800, 0.01);
        const drops = noise(audio, 0.3, 'white');
        schedule(() => {
          const now = audio.currentTime;
          mid.tone.frequency.setTargetAtTime(640 + Math.random() * 1100, now, 0.7);
          mid.amp.gain.setTargetAtTime(0.028 + Math.random() * 0.028, now, 0.55);
          low.amp.gain.setTargetAtTime(0.06 + Math.random() * 0.03, now, 0.8);
        }, 1600);
        schedule(() => { if (Math.random() < 0.62) rainDrop(audio, drops, false); }, 240);
        schedule(() => rainDrop(audio, drops, true), 1900);
      } else if (name === 'snow') {
        bed(audio, 'brown', 'lowpass', 520, 0.045);
      } else if (name === 'wind') {
        const air = bed(audio, 'white', 'bandpass', 420, 0.1);
        schedule(() => {
          const now = audio.currentTime;
          air.tone.frequency.setTargetAtTime(280 + Math.random() * 700, now, 0.4);
          air.amp.gain.setTargetAtTime(0.06 + Math.random() * 0.08, now, 0.3);
        }, 1600);
      } else if (name === 'leaves') {
        bed(audio, 'brown', 'lowpass', 700, 0.05);
        const rustle = noise(audio, 0.5, 'white');
        schedule(() => droplet(audio, rustle), 520);
      } else if (name === 'haze') {
        bed(audio, 'brown', 'lowpass', 280, 0.04);
      } else if (name === 'christmas') {
        bed(audio, 'brown', 'lowpass', 480, 0.04);
        schedule(() => bell(audio), 9000);
      }
    }

    function cue(kind) {
      if (!enabled) return;
      const audio = context();
      if (!audio || !master) return;
      const notes = () => {
        if (kind === 'arrive') {
          oneShot(audio, 196, 0.09, 0.05, 0, 'sine');
          oneShot(audio, 392, 0.14, 0.07, 0.06, 'triangle');
          oneShot(audio, 523.25, 0.22, 0.06, 0.16, 'triangle');
          return;
        }
        oneShot(audio, 659.25, 0.1, 0.055, 0, 'sine');
        oneShot(audio, 880, 0.12, 0.045, 0.08, 'sine');
        oneShot(audio, 784, 0.18, 0.04, 0.16, 'triangle');
      };
      if (audio.state === 'suspended') audio.resume().then(notes).catch(() => {});
      else notes();
    }

    function allow(on) { enabled = Boolean(on); }

    function setScene(name) {
      const next = ['rain', 'snow', 'leaves', 'christmas', 'wind', 'haze'].includes(name) ? name : 'off';
      if (next === scene && (next === 'off' || ctx)) return;
      scene = next;
      want = next;
      if (next === 'off') {
        clear();
        return;
      }
      play(next);
    }

    function resume() {
      if (!ctx || ctx.state !== 'suspended') return;
      ctx.resume().then(() => { if (want !== 'off') play(want); }).catch(() => {});
    }

    return {setScene, resume, allow, arrive: () => cue('arrive'), greet: () => cue('greet')};
  }

  window.QuietAmbiance = {mount};
})();
