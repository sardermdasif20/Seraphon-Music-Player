import { ambiences, type Ambience, type AudioSettings } from './state';
import type { AudioMetrics } from './model';

const initialMetrics: AudioMetrics = { bass: 0, centroid: 0, bpm: 0, confidence: 0, pulse: 0 };
export type AudioFrame = { spectrum: Uint8Array<ArrayBuffer>; wave: Uint8Array<ArrayBuffer>; metrics: AudioMetrics };
const frameValues = () => {
  const wave = new Uint8Array(2048);
  wave.fill(128);
  return { spectrum: new Uint8Array(1024), wave, metrics: { ...initialMetrics } };
};
export const idleFrame = frameValues();

function generateRoom(context: AudioContext) {
  const samples = Math.round(context.sampleRate * 2.85);
  const impulse = context.createBuffer(2, samples, context.sampleRate);
  for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < samples; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / samples) ** 3.2;
    data[Math.round(context.sampleRate * (.027 + channel * .013))] = .92;
    data[Math.round(context.sampleRate * (.061 + channel * .017))] = .55;
  }
  return impulse;
}

function ambienceBuffer(context: AudioContext, kind: Ambience) {
  const seconds = 9;
  const buffer = context.createBuffer(1, sampleCount(context, seconds), context.sampleRate);
  const noise = buffer.getChannelData(0);
  let previous = 0, red = 0, crackle = 0, murmur = 0;
  let cafePitch = 0, cafePitch2 = 0;
  for (let i = 0; i < noise.length; i++) {
    const at = i / context.sampleRate;
    const rnd = Math.random();
    const white = (rnd - .5) * 2;
    red = red * .993 + white * .023;
    murmur = murmur * .955 + white * .055;
    if (rnd > (kind === 'Vinyl crackle' ? .9976 : .99963)) crackle = .18 + Math.random() * .57;
    crackle *= kind === 'Vinyl crackle' ? .906 : .961;
    switch (kind) {
      case 'Rain': noise[i] = (white - previous * .55) * (.09 + .023 * Math.sin(at * Math.PI * 2 / 3)) + murmur * .36 + crackle * .26; break;
      case 'Fireplace': noise[i] = red * .45 + crackle * (white * .6 + .12); break;
      case 'Vinyl crackle': noise[i] = murmur * .14 + (white - previous) * .023 + crackle * (rnd - .39) * 1.2; break;
      case 'Café chatter': {
        cafePitch += (151 + 28 * Math.sin(at * 2.34) + 22 * Math.sin(at * 6.07)) * 6.283185 / context.sampleRate;
        cafePitch2 += (211 + 38 * Math.sin(at * 1.91 + .8) + 20 * Math.sin(at * 5.19)) * 6.283185 / context.sampleRate;
        const voices = (Math.sin(cafePitch) + .34 * Math.sin(2 * cafePitch)) * .017 * (1 + Math.sin(at * 7)) +
          (Math.sin(cafePitch2) + .31 * Math.sin(3 * cafePitch2)) * .014 * (1 + Math.sin(at * 6.7 + 1.1));
        noise[i] = murmur * (.21 + .19 * Math.sin(at * 4.8) ** 2) + red * .5 + voices + crackle * .1;
        break;
      }
      case 'Deep space': noise[i] = red * .43 + Math.sin(at * Math.PI * 2 * 43) * (.079 + .035 * Math.sin(at * Math.PI * 2 / 3)) + Math.sin(at * Math.PI * 2 * 58) * .04; break;
    }
    noise[i] *= Math.min(1, at / .018, (seconds - at) / .018);
    previous = white;
  }
  return buffer;
}
const sampleCount = (context: AudioContext, seconds: number) => Math.round(context.sampleRate * seconds);

class Meter {
  readonly data = frameValues();
  private previous = 0;
  private average = .07;
  private lastBeat = 0;
  private lastSample = 0;
  private intervals: number[] = [];

  constructor(private node: AnalyserNode, private sampleRate: number) {}

  read(): AudioFrame {
    const now = performance.now();
    if (now - this.lastSample < 40) return this.data;
    this.node.getByteFrequencyData(this.data.spectrum);
    this.node.getByteTimeDomainData(this.data.wave);
    this.lastSample = now;
    const binHz = this.sampleRate / this.node.fftSize;
    let low = 0, power = 0, weighted = 0;
    const lowBins = Math.max(2, Math.floor(170 / binHz));
    for (let i = 1; i < this.data.spectrum.length; i++) {
      const energy = (this.data.spectrum[i] / 255) ** 2;
      power += energy;
      weighted += energy * i * binHz;
      if (i <= lowBins) low += energy;
    }
    const bass = low / lowBins;
    let pulse = this.data.metrics.pulse * .73;
    if (bass > Math.max(.045, this.average * 1.33) && bass - this.previous > .011 && now - this.lastBeat > 264) {
      if (this.lastBeat && now - this.lastBeat < 1580) {
        let interval = now - this.lastBeat;
        while (interval < 340) interval *= 2;
        while (interval > 850) interval /= 2;
        this.intervals.push(interval);
        this.intervals = this.intervals.slice(-13);
      }
      this.lastBeat = now;
      pulse = Math.min(1, .38 + bass);
    }
    this.previous = bass;
    this.average = .92 * this.average + .08 * bass;
    const sorted = this.intervals.slice().sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] || 0;
    const close = sorted.filter(value => Math.abs(value - median) < median * .16).length;
    const confidence = now - this.lastBeat < 7000 ? Math.min(1, close / 8) : 0;
    this.data.metrics = { bass, pulse, centroid: power > .02 ? weighted / power : 0, bpm: median ? Math.round(60000 / median) : 0, confidence };
    return this.data;
  }

  reset() {
    this.average = .07;
    this.previous = 0;
    this.lastBeat = 0;
    this.intervals = [];
    this.data.metrics = { ...initialMetrics };
  }
}

export class AudioGraph {
  readonly context = new AudioContext({ latencyHint: 'interactive' });
  private readonly bus = this.context.createGain();
  private readonly output = this.context.createGain();
  private readonly dry = this.context.createGain();
  private readonly wet = this.context.createGain();
  private readonly room = this.context.createConvolver();
  private readonly mix = this.context.createGain();
  private readonly pan = this.context.createStereoPanner();
  private readonly sweep = this.context.createOscillator();
  private readonly rotation = this.context.createGain();
  private readonly analyser = this.context.createAnalyser();
  private readonly meter = new Meter(this.analyser, this.context.sampleRate);
  private readonly filter: BiquadFilterNode[];
  private readonly ambience = new Map<Ambience, { source: AudioBufferSourceNode; gain: GainNode }>();
  private pitch?: AudioWorkletNode;
  private semitones = 0;
  private pitchLoad: Promise<boolean> | undefined;
  private roomReady = false;

  constructor(settings: AudioSettings) {
    const compressor = this.context.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 5;
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = .72;
    this.analyser.minDecibels = -90;
    this.analyser.maxDecibels = -13;
    this.filter = settings.eq.map(() => {
      const filter = this.context.createBiquadFilter();
      filter.type = 'peaking';
      return filter;
    });
    let previous: AudioNode = this.bus;
    for (const filter of this.filter) {
      previous.connect(filter);
      previous = filter;
    }
    previous.connect(this.pan);
    this.pan.connect(this.analyser);
    this.analyser.connect(this.dry).connect(this.mix);
    this.analyser.connect(this.room).connect(this.wet).connect(this.mix);
    this.mix.connect(compressor).connect(this.output).connect(this.context.destination);
    this.sweep.frequency.value = .119;
    this.sweep.connect(this.rotation).connect(this.pan.pan);
    this.sweep.start();
    this.update(settings);
  }

  unlock() { return this.context.resume(); }

  initPitch() {
    this.pitchLoad ??= (async () => {
      try {
        if (!this.context.audioWorklet) return false;
        await this.context.audioWorklet.addModule('/workers/pitch.js');
        const node = new AudioWorkletNode(this.context, 'seraphon-granular-pitch', { outputChannelCount: [2] });
        node.port.postMessage(this.semitones);
        const lastFilter = this.filter.at(-1) || this.bus;
        lastFilter.disconnect(this.pan);
        lastFilter.connect(node).connect(this.pan);
        this.pitch = node;
        return true;
      } catch { return false; }
    })();
    return this.pitchLoad;
  }

  deck(element: HTMLAudioElement) {
    const gain = this.context.createGain();
    gain.gain.value = 0;
    this.context.createMediaElementSource(element).connect(gain).connect(this.bus);
    return gain;
  }

  private aim(param: AudioParam, value: number, smoothing = .04) {
    param.setTargetAtTime(value, this.context.currentTime, smoothing);
  }

  update(settings: AudioSettings) {
    settings.eq.forEach(({frequency, gain, q}, index) => {
      this.aim(this.filter[index].frequency, frequency);
      this.aim(this.filter[index].gain, gain);
      this.aim(this.filter[index].Q, q);
    });
    if (settings.pitch !== this.semitones) {
      this.semitones = settings.pitch;
      this.pitch?.port.postMessage(this.semitones);
    }
    if (!this.roomReady && settings.reverb) {
      this.room.buffer = generateRoom(this.context);
      this.roomReady = true;
    }
    this.aim(this.pan.pan, settings.spatial ? 0 : settings.pan);
    this.aim(this.rotation.gain, settings.spatial ? .87 : 0);
    this.aim(this.dry.gain, settings.reverb ? 1 - settings.reverbMix * .44 : 1);
    this.aim(this.wet.gain, settings.reverb ? settings.reverbMix * .83 : 0);
    for (const kind of ambiences) {
      const volume = settings.ambient[kind] || 0;
      let layer = this.ambience.get(kind);
      if (volume && !layer) {
        const source = this.context.createBufferSource();
        const gain = this.context.createGain();
        gain.gain.value = 0;
        source.buffer = ambienceBuffer(this.context, kind);
        source.loop = true;
        source.connect(gain).connect(this.mix);
        source.start();
        layer = { source, gain };
        this.ambience.set(kind, layer);
      }
      if (layer) this.aim(layer.gain.gain, volume * .63);
    }
  }

  volume(value: number) { this.aim(this.output.gain, value, .025); }
  read() { return this.meter.read(); }
  reset() { this.meter.reset(); }
}
