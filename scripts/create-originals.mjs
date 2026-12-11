// Deterministic, original instrumental tracks. Set FFMPEG_BINARY or put ffmpeg on PATH.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const TAU = Math.PI * 2;
const hz = note => 440 * 2 ** ((note - 69) / 12);
const sampleRate = 24000;
const out = 'public/music';
const working = '.cache/synth';
await mkdir(out, { recursive: true });
await mkdir(working, { recursive: true });

const records = [
  ['event-horizon', 76, 101, 48, 0, [.04, .0, .17], [0, -4, -7, -2]],
  ['velvet-circuit',108,107,45,1,[.16,.065,.09],[0,-4,-7,-2]],
  ['halflight',84,92,50,2,[.084,.039,.13],[0,3,-2,5]],
  ['hollow-saints',66,102,43,3,[.035,.015,.21],[0,-2,-7,-4]],
  ['blue-static',124,93,48,4,[.18,.058,.076],[0,3,-4,-2]],
  ['vesper-tide',72,100,53,5,[.0,.0,.19],[0,-2,-5,2]],
];
const patterns = [[0,7,12,15,19,24,19,15],[0,12,3,7,12,19,7,15],[12,7,15,19,14,12,7,10],[0,7,10,15,12,7,17,19],[0,7,12,15,12,19,24,15],[0,12,19,15,22,24,19,15]];
for (const [id, bpm, duration, key, style, levels, sequence] of records) {
  const [drum, hat, pad] = levels;
  const sampleCount = duration * sampleRate;
  const data = Buffer.alloc(44 + sampleCount * 4);
  data.write('RIFF', 0); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16,16); data.writeUInt16LE(1,20); data.writeUInt16LE(2,22);
  data.writeUInt32LE(sampleRate,24); data.writeUInt32LE(sampleRate*4,28);
  data.writeUInt16LE(4,32); data.writeUInt16LE(16,34); data.write('data',36); data.writeUInt32LE(data.length-44,40);
  let random = 97331 + style * 905;
  let previousNoise = 0;
  let p0 = 0, p1 = 0, p2 = 0, p3 = 0, arpPhase = 0;
  const beat = 60 / bpm;
  const phrases = sequence.map((interval, i) => {
    const root = key + interval;
    return {
      pitches: [root, root+7, root+12+(i===1 && style===2 ? 4 : 3), root+19].map(hz),
      arp: patterns[style].map(step => hz(root + step + 12)),
    };
  });
  const echo = new Float32Array(Math.round(sampleRate * beat * .75));
  for (let sample = 0; sample < sampleCount; sample++) {
    const t = sample / sampleRate;
    const beatIndex = Math.floor(t / beat);
    const beatPart = t - beatIndex * beat;
    const chordBeats = style === 0 || style === 3 || style === 5 ? 8 : 4;
    const chord = phrases[Math.floor(beatIndex / chordBeats) % phrases.length];
    const shift = (beatIndex % chordBeats + beatPart / beat) / chordBeats;
    const swell = Math.min(1, shift * 7) * Math.min(1, (1 - shift) * 7);
    const split = style === 0 || style === 3 || style === 5 ? 1 : 2;
    const step = Math.floor(t / beat * split);
    const stepPart = (t / beat * split - step) * beat / split;
    p0 += chord.pitches[0] * TAU / sampleRate; p1 += chord.pitches[1] * TAU / sampleRate;
    p2 += chord.pitches[2] * TAU / sampleRate; p3 += chord.pitches[3] * TAU / sampleRate;
    arpPhase += chord.arp[step % 8] * TAU / sampleRate;
    const arp = (Math.sin(arpPhase) + .19 * Math.sin(arpPhase * 2)) * Math.exp(-stepPart * (style===2 ? 7 : 4)) *
      Math.min(1, stepPart * 110) * (.056 + .023 * Math.sin(t * .11));
    const echoIndex = sample % echo.length;
    const reflected = echo[echoIndex];
    echo[echoIndex] = arp + reflected * .43;
    const drift = .42 * Math.sin(t * .93) + .17 * Math.sin(t * .28);
    const bed = swell * pad * (.43 * Math.sin(p0) + .24 * Math.sin(p1 + drift) +
      .19 * Math.sin(p2 - drift) + .12 * Math.sin(p3 + drift * 1.7));
    const gated = Math.sin(p0 * .5) * swell * (style === 1 || style === 4 ? .12 * (.44 + .56 * Math.exp(-stepPart * 7)) : .036);
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const white = random / 2147483648 - 1;
    const air = white - previousNoise;
    previousNoise = white;
    const drumBeat = drum * Math.sin(TAU * (49 * beatPart + 2.8 * (1 - Math.exp(-beatPart * 32)))) * Math.exp(-beatPart * 14);
    const percussion = hat * (air * Math.exp(-Math.abs(beatPart - beat * .5) * 105) + (beatIndex % 2 ? white * Math.exp(-beatPart * 19) : 0));
    const layer = bed + gated + drumBeat + percussion + white * .002;
    const envelope = Math.min(1, t / 1.8, (duration - t) / 4.8) * 1.34;
    const pan = Math.sin(t * .26) * .31;
    const stereo = [layer + arp * (1 + pan) + reflected * .47, layer + arp * (1 - pan) + reflected * .69];
    for (let channel = 0; channel < 2; channel++) {
      data.writeInt16LE(Math.round(Math.tanh(stereo[channel] * envelope) * 32700), 44 + sample * 4 + channel * 2);
    }
  }
  const wave = join(working, id + '.wav');
  await writeFile(wave, data);
  const result = spawnSync(process.env.FFMPEG_BINARY || 'ffmpeg',
    ['-hide_banner','-loglevel','error','-y','-i',wave,'-codec:a','libmp3lame','-b:a','72k', join(out, id + '.mp3')], { stdio: 'inherit' });
  if (result.status !== 0) throw result.error || new Error('FFmpeg failed for ' + id);
  await rm(wave);
  console.log(id + ' · ' + duration + 's');
}
