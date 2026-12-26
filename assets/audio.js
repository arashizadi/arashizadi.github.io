// A small Web Audio instrument: five sounds, five effects, and a cable between
// any of them. Nothing is created until someone presses play.

export const SOUNDS = ["lead", "bass", "hat", "snare", "kick"];
export const EFFECTS = ["dry", "filter", "echo", "reverb", "drive"];

/** Builds the instrument in any AudioContext, live or offline. */
export function createInstrument(ctx, destination = ctx.destination) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.ratio.value = 8;
  const master = ctx.createGain();
  master.gain.value = 0.5;
  // A soft ceiling after the limiter: with every cable plugged in it rounds the peaks off instead of clipping.
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 2.5) * 0.95);
  const headroom = ctx.createGain();
  headroom.gain.value = 0.4;
  master.connect(limiter).connect(headroom).connect(ceiling).connect(destination);
  const gain = (value, ...to) => {
    const node = ctx.createGain();
    node.gain.value = value;
    for (const next of to) node.connect(next);
    return node;
  };

  const noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  /* Effects: each is an input that ends at the master */

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 1100;
  filter.Q.value = 8;
  const sweep = ctx.createOscillator();
  sweep.frequency.value = 0.35;
  sweep.connect(gain(900, filter.frequency));
  sweep.start();
  filter.connect(gain(0.8, master));

  const echo = ctx.createDelay(1);
  echo.delayTime.value = 0.29;
  echo.connect(gain(0.45, echo));
  echo.connect(gain(0.55, master));

  const reverb = ctx.createConvolver();
  // A long tail is the heaviest part of the instrument. Above 48,000 Hz it cannot be worked out in time and
  // the sound stops, so there the tail is shorter and repeats into itself to last about as long.
  const length = Math.min(ctx.sampleRate * 1.8, 86400);
  const tail = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = tail.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2;
  }
  reverb.buffer = tail;
  reverb.connect(gain(0.8, master));
  if (length < ctx.sampleRate * 1.8) {
    const again = ctx.createDelay(1);
    again.delayTime.value = 0.7 * length / ctx.sampleRate;
    reverb.connect(again);
    again.connect(gain(0.35, again));
    again.connect(gain(0.35, master));
  }

  const drive = ctx.createWaveShaper();
  drive.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 511.5 - 1) * 9));
  drive.connect(gain(0.3, master));

  const inputs = {
    dry: gain(1, master), // straight to the output, with no effect
    filter,
    echo: gain(1, echo, gain(0.6, master)),
    reverb: gain(1, reverb, gain(0.55, master)),
    drive: gain(1.6, drive),
  };

  /* Cables: a gain between every sound and effect, open only when patched */

  const outputs = Object.fromEntries(SOUNDS.map((sound) => [sound, gain(1)]));
  const cables = new Map();
  for (const sound of SOUNDS) {
    for (const effect of EFFECTS) {
      const cable = gain(0, inputs[effect]);
      outputs[sound].connect(cable);
      cables.set(`${sound}>${effect}`, cable);
    }
  }

  /* Sounds */

  const envelope = (when, level, length) => {
    const node = ctx.createGain();
    node.gain.setValueAtTime(0.0001, when);
    node.gain.exponentialRampToValueAtTime(level, when + 0.006);
    node.gain.exponentialRampToValueAtTime(0.0001, when + length);
    return node;
  };
  const hiss = (sound, when, level, length, frequency) => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = frequency;
    source.connect(highpass).connect(envelope(when, level, length)).connect(outputs[sound]);
    source.start(when);
    source.stop(when + length);
  };

  return {
    /** Opens the cables in `patched`, a set of "sound>effect", and closes the rest. */
    patch(patched) {
      for (const [id, cable] of cables) cable.gain.setTargetAtTime(patched.has(id) ? 1 : 0, ctx.currentTime, 0.015);
    },
    note(sound, frequency, when, level = 0.3, length = 0.5) {
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.Q.value = 3;
      lowpass.frequency.setValueAtTime(Math.min(frequency * 9, 9000), when);
      lowpass.frequency.exponentialRampToValueAtTime(Math.max(frequency * 1.6, 200), when + length * 0.7);
      for (const [type, detune, ratio, mix] of [["triangle", 0, 1, 0.6], ["sawtooth", 7, 1, 0.22], ["sine", 0, 0.5, 0.6]]) {
        const oscillator = ctx.createOscillator();
        oscillator.type = type;
        oscillator.detune.value = detune;
        oscillator.frequency.value = frequency * ratio;
        oscillator.connect(gain(mix, lowpass));
        oscillator.start(when);
        oscillator.stop(when + length);
      }
      lowpass.connect(envelope(when, level, length)).connect(outputs[sound]);
    },
    kick(when, level = 0.9) {
      const oscillator = ctx.createOscillator();
      oscillator.frequency.setValueAtTime(140, when);
      oscillator.frequency.exponentialRampToValueAtTime(44, when + 0.12);
      oscillator.connect(envelope(when, level, 0.3)).connect(outputs.kick);
      oscillator.start(when);
      oscillator.stop(when + 0.3);
    },
    snare: (when, level = 0.45) => hiss("snare", when, level, 0.17, 1400),
    hat: (when, level = 0.2) => hiss("hat", when, level, 0.05, 7500),
  };
}

/** Minor pentatonic scale from A3. */
export const pitch = (degree) => 220 * 2 ** (([0, 3, 5, 7, 10][degree % 5] + 12 * Math.floor(degree / 5)) / 12);

/**
 * A looping step player. `sound(instrument, step, when)` schedules a step,
 * `show(step)` is called as it is heard (null when playback ends), and
 * `changed(on, rate)` when it starts or stops. `rate` is the sample rate in
 * hertz, or 0 to match the device.
 */
export function createLoop({ steps, stepSeconds, sound, show, changed, rate }) {
  let ctx = null;
  let instrument = null;
  let patched = new Set();
  let playing = false;
  let run = 0;
  let timer = 0;
  let frame = 0;
  let step = 0;
  let next = 0;
  let queue = [];

  const schedule = () => {
    while (next < ctx.currentTime + 0.12) {
      sound(instrument, step, next);
      queue.push([step, next]);
      next += stepSeconds();
      step = (step + 1) % steps;
    }
  };
  const paint = () => {
    let due = null;
    while (queue.length && queue[0][1] <= ctx.currentTime) due = queue.shift()[0];
    if (due !== null) show(due);
    frame = requestAnimationFrame(paint);
  };

  const open = () => {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    try { ctx = rate ? new Context({ sampleRate: rate }) : new Context(); }
    catch { ctx = new Context(); } // this browser cannot do that rate
    instrument = createInstrument(ctx);
    instrument.patch(patched);
  };

  const loop = {
    patch(next) {
      patched = new Set(next);
      instrument?.patch(patched);
    },
    async start() {
      if (playing) return;
      playing = true;
      const current = ++run;
      if (!ctx) open();
      changed(true, ctx.sampleRate);
      await ctx.resume().catch(() => {});
      if (current !== run) return; // stopped while the browser was waking the audio
      step = 0;
      queue = [];
      next = ctx.currentTime + 0.06;
      schedule();
      timer = setInterval(schedule, 25);
      frame = requestAnimationFrame(paint);
    },
    stop() {
      if (!playing) return;
      playing = false;
      run++;
      clearInterval(timer);
      cancelAnimationFrame(frame);
      show(null);
      changed(false);
    },
    setRate(next) {
      rate = next;
      if (!ctx) return;
      const resume = playing;
      loop.stop();
      ctx.close();
      ctx = null;
      if (resume) loop.start();
    },
    toggle() { return playing ? loop.stop() : loop.start(); },
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) loop.stop(); });
  return loop;
}
