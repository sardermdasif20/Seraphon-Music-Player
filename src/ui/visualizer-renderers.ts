import { idleFrame, type AudioFrame } from '@/core/audio-graph';
import type { NewVisualizerStyle } from '@/core/visualizer-registry';

type PaintInput = {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  color: string;
  time: number;
  delta: number;
  frame: AudioFrame;
  binHz: number;
  artwork?: HTMLImageElement;
  stereo?: Float32Array;
  compact: boolean;
  progress: number;
};

type Signals = { bands: Float32Array; bass: number; voice: number; presence: number; highs: number; beat: number };
type DrawInput = PaintInput & Signals;
type Motion = { needles: Float32Array; travel: number; angle: number; gridX: Float32Array; gridY: Float32Array };
type Painter = (input: DrawInput, motion: Motion) => void;

const fullTurn = 2 * Math.PI;
const bandCount = 24;
const boundaries = Array.from({ length: bandCount + 1 }, (_, index) => 20 * (16000 / 20) ** (index / bandCount));
const columns = 23;
const rows = 13;

function clamp(value: number) { return Math.min(1, Math.max(0, value)); }
function seed(index: number) { const wave = Math.sin(index * 127.1 + 7.8) * 43758.5453; return wave - Math.floor(wave); }

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath(); ctx.arc(x, y, Math.max(.1, radius), 0, fullTurn); ctx.fill();
}

function halo({ ctx, width: w, height: h, color, time, bass, voice, beat, bands }: DrawInput) {
  const x = w / 2, y = h / 2;
  const unit = Math.min(w, h) * .405;
  const haloLight = ctx.createRadialGradient(x, y, 0, x, y, unit * 1.5);
  haloLight.addColorStop(0, '#f1bc6329');
  haloLight.addColorStop(.52, color + '1e');
  haloLight.addColorStop(1, '#07071000');
  ctx.fillStyle = haloLight;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  for (let ring = 0; ring < 8; ring++) {
    const energy = bands[1 + ring];
    const radius = unit * (.16 + .106 * ring) * (1 + .12 * bass + .05 * beat);
    const tilt = time * (.11 + .012 * ring) * (ring % 2 ? 1 : -1) + .24 * ring;
    const flatten = .72 + .25 * Math.sin(ring * .9 + time * .23) ** 2;
    ctx.lineWidth = Math.max(.8, unit * .008);
    ctx.strokeStyle = ring % 2 ? color : '#eaba73';
    ctx.globalAlpha = .22 + .38 * energy;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius, radius * flatten, tilt, 0, fullTurn);
    ctx.stroke();

    const arc = time * (-.28 - .013 * ring) + ring * .8;
    ctx.strokeStyle = ring % 3 ? '#f8c88d' : '#e8f8ff';
    ctx.lineWidth = Math.max(1, unit * (.01 + .007 * voice));
    ctx.globalAlpha = .72 + .28 * beat;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius, radius * flatten, tilt, arc, arc + .52 + voice * .65);
    ctx.stroke();
    const bx = Math.cos(arc) * radius, by = Math.sin(arc) * radius * flatten;
    ctx.fillStyle = '#fff2cc';
    disc(ctx, bx * Math.cos(tilt) - by * Math.sin(tilt), bx * Math.sin(tilt) + by * Math.cos(tilt), Math.max(1.3, unit * .0135));
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fce7bd';
  const star = unit * (.04 + .036 * voice);
  ctx.beginPath();
  ctx.moveTo(0, -star * 1.65); ctx.lineTo(star * .24, -star * .24);
  ctx.lineTo(star, 0); ctx.lineTo(star * .24, star * .24); ctx.lineTo(0, star * 1.65);
  ctx.lineTo(-star * .24, star * .24); ctx.lineTo(-star, 0); ctx.lineTo(-star * .24, -star * .24);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function aqua({ ctx, width: w, height: h, color, time, voice, presence, highs, beat, compact }: DrawInput) {
  const light = ctx.createLinearGradient(0, 0, w * .27, h);
  light.addColorStop(0, '#15466e');
  light.addColorStop(.44, '#146b7c');
  light.addColorStop(.76, '#09334d');
  light.addColorStop(1, '#091b3d');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);

  const surface = ctx.createRadialGradient(w * .38, h * .21, 0, w * .38, h * .21, Math.max(w, h) * .77);
  surface.addColorStop(0, '#a3fff267');
  surface.addColorStop(.32, '#34dcd924');
  surface.addColorStop(1, '#00d2d100');
  ctx.fillStyle = surface; ctx.fillRect(0, 0, w, h);

  const unit = Math.min(w, h);
  ctx.save();
  ctx.lineCap = 'round';
  for (let index = 0; index < (compact ? 4 : 9); index++) {
    const phase = (time * (.39 + seed(index + 42) * .19) + seed(index + 3)) % 1;
    const x = w * (.09 + seed(index + 63) * .82), y = h * (.17 + seed(index + 92) * .68);
    const radius = unit * (.05 + phase * (.29 + .11 * presence + .07 * beat));
    const strength = (1 - phase) * (.5 + .46 * voice + .22 * highs);
    for (let edge = 0; edge < 3; edge++) {
      const size = radius + edge * Math.max(2, unit * .019);
      ctx.beginPath();
      ctx.ellipse(x, y, size, size * .43, -.14, .15, fullTurn - .08);
      ctx.lineWidth = Math.max(.8, unit * (edge === 0 ? .006 : .003));
      ctx.globalAlpha = strength * (edge === 0 ? .88 : .28);
      ctx.strokeStyle = edge === 0 ? '#c7fff4' : edge === 1 ? '#61e3df' : color;
      ctx.stroke();
    }
    ctx.globalAlpha = strength;
    ctx.fillStyle = '#dcfff9';
    disc(ctx, x - radius * .51, y - radius * .36, Math.max(1, unit * .007 * (1 + beat)));
  }
  ctx.restore();
}

const glassColors = ['#743dba', '#aa386d', '#d9773d', '#e9ab53', '#32878c', '#3368b4', '#553aae', '#94295d', '#c6753d', '#d1a034', '#398e7d', '#34539a'];

function rose({ ctx, width: w, height: h, time, bands, beat }: DrawInput) {
  const x = w / 2, y = h / 2, radius = Math.min(w, h) * .435;
  const ambience = ctx.createRadialGradient(x, y, radius * .17, x, y, radius * 1.6);
  ambience.addColorStop(0, '#462144');
  ambience.addColorStop(.68, '#181225');
  ambience.addColorStop(1, '#0c0a15');
  ctx.fillStyle = ambience; ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  const sectors = glassColors.length;
  const slice = fullTurn / sectors;

  for (let ring = 0; ring < 3; ring++) {
    const inner = radius * (.14 + ring * .238);
    const outer = radius * (.37 + ring * .229);
    for (let tile = 0; tile < sectors; tile++) {
      const theta = tile * slice + (ring % 2 ? slice / 2 : 0) + time * .012;
      const energy = bands[ring * 8 + (tile % 4) * 2 + (tile % 2)];
      ctx.save();
      ctx.rotate(theta);
      ctx.beginPath();
      ctx.moveTo(inner, 0);
      ctx.quadraticCurveTo(inner * 1.35, -outer * .24, outer * .86, -outer * .22);
      ctx.lineTo(outer, 0);
      ctx.lineTo(outer * .86, outer * .22);
      ctx.quadraticCurveTo(inner * 1.35, outer * .24, inner, 0);
      ctx.closePath();
      ctx.fillStyle = glassColors[(tile + ring * 3) % sectors];
      ctx.globalAlpha = .57 + .34 * energy + .08 * beat;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(1, radius * .017);
      ctx.strokeStyle = '#17101d';
      ctx.stroke();
      ctx.strokeStyle = '#fbedbb78';
      ctx.lineWidth = Math.max(.5, radius * .0065);
      ctx.beginPath();
      ctx.moveTo(inner * 1.1, 0); ctx.lineTo(outer * .94, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
  for (const rim of [.146, .993, 1.035]) {
    ctx.strokeStyle = rim > 1 ? '#9a746479' : '#e7bb8991';
    ctx.lineWidth = Math.max(.8, radius * (rim > 1 ? .02 : .012));
    ctx.beginPath();
    ctx.arc(0, 0, radius * rim, 0, fullTurn);
    ctx.stroke();
  }
  ctx.fillStyle = '#efad61';
  disc(ctx, 0, 0, radius * (.096 + beat * .013));
  ctx.fillStyle = '#fff0c1';
  disc(ctx, 0, 0, radius * .033);
  ctx.restore();
}

const glyphs = Array.from('01∴×0アカ1クサコ7ナミ二3十ネフヲロ9');
const cell = 19;
let matrixGlyphs: HTMLCanvasElement | undefined;

function matrixAtlas() {
  if (matrixGlyphs) return matrixGlyphs;
  const image = document.createElement('canvas');
  image.width = cell * glyphs.length; image.height = cell * 3;
  const ctx = image.getContext('2d');
  if (!ctx) return image;
  ctx.font = '600 14px monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ['#237d70', '#52f2bc', '#e3fcda'].forEach((color, row) => {
    ctx.fillStyle = color;
    glyphs.forEach((glyph, index) => ctx.fillText(glyph, cell * (index + .5), cell * (row + .55)));
  });
  matrixGlyphs = image;
  return image;
}

function matrix({ ctx, width: w, height: h, delta, bass, beat, compact }: DrawInput, motion: Motion) {
  motion.travel += delta * (1 + 1.9 * bass + 1.25 * beat);
  const atlas = matrixAtlas();
  const background = ctx.createLinearGradient(0, 0, w, h);
  background.addColorStop(0, '#071513');
  background.addColorStop(.65, '#03100f');
  background.addColorStop(1, '#061c1e');
  ctx.fillStyle = background; ctx.fillRect(0, 0, w, h);
  const count = Math.max(7, Math.min(44, Math.floor(w / (compact ? 17 : 24))));
  const step = w / count, size = Math.min(step, compact ? 13 : 20);
  const travel = h + size * 10;
  ctx.save();
  for (let column = 0; column < count; column++) {
    const x = step * (column + .5) - size / 2, speed = 61 + 58 * seed(column * 9);
    const head = (motion.travel * speed + seed(column + 55) * travel) % travel;
    const count = compact ? 5 : 9;
    for (let tail = 0; tail < count; tail++) {
      const y = head - tail * size;
      if (y > h || y < -size) continue;
      const glyph = (column * 11 + Math.floor(head / size) + tail * 3) % glyphs.length;
      const row = tail === 0 ? 2 : tail < 4 ? 1 : 0;
      ctx.globalAlpha = .95 - tail * .075;
      ctx.drawImage(atlas, glyph * cell, row * cell, cell, cell, x, y, size, size);
    }
  }
  ctx.globalAlpha = .09 + beat * .14;
  ctx.fillStyle = '#79ffbd';
  ctx.fillRect(0, (motion.travel * 29) % h, w, Math.max(1, h * .012));
  ctx.restore();
}

const meterStart = -.94, meterSweep = 1.88;
function meterAngle(level: number) { return meterStart + meterSweep * clamp((level + 20) / 23); }

function vu({ ctx, width: w, height: h, delta, stereo, compact, frame }: DrawInput, motion: Motion) {
  ctx.fillStyle = '#171412'; ctx.fillRect(0, 0, w, h);
  const horizontal = compact || w >= h * 1.28;
  const width = horizontal ? w / 2 : w;
  const height = horizontal ? h : h / 2;
  const size = Math.min(width * .91 / 320, height * .88 / 194);
  for (let channel = 0; channel < 2; channel++) {
    const sample = stereo?.[channel] ?? 0;
    const value = 20 * Math.log10(Math.max(sample, .00001)) + 18;
    const goal = clamp((value + 20) / 23);
    const current = motion.needles[channel];
    const decay = goal > current ? .12 : .37;
    motion.needles[channel] = frame === idleFrame ? 0 : current + (goal - current) * (1 - Math.exp(-delta / decay));

    ctx.save();
    ctx.translate(width * (horizontal ? channel + .5 : .5), height * (horizontal ? .5 : channel + .5));
    ctx.scale(size, size);
    ctx.translate(-160, -97);
    ctx.fillStyle = '#583c2b'; ctx.fillRect(0, 0, 320, 194);
    const paper = ctx.createLinearGradient(12, 10, 300, 183);
    paper.addColorStop(0, '#f9dc9c'); paper.addColorStop(.45, '#ffebb3'); paper.addColorStop(1, '#ba824b');
    ctx.fillStyle = paper; ctx.fillRect(7, 7, 306, 180);
    ctx.strokeStyle = '#623a27'; ctx.lineWidth = 1.5; ctx.strokeRect(10, 10, 300, 174);

    const cx = 160, cy = 164, radius = 121;
    ctx.lineWidth = 1.65;
    ctx.strokeStyle = '#553324';
    ctx.beginPath(); ctx.arc(cx, cy, radius, meterStart - Math.PI / 2, meterStart + meterSweep - Math.PI / 2); ctx.stroke();
    ctx.strokeStyle = '#b74825'; ctx.lineWidth = 3.3;
    ctx.beginPath(); ctx.arc(cx, cy, radius + 3, meterAngle(0) - Math.PI / 2, meterAngle(3) - Math.PI / 2); ctx.stroke();

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 10px monospace';
    for (const tick of [-20, -15, -10, -7, -5, -3, 0, 3]) {
      const angle = meterAngle(tick);
      const sx = Math.sin(angle), sy = -Math.cos(angle);
      ctx.strokeStyle = tick >= 0 ? '#a13219' : '#503622'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(cx + sx * radius, cy + sy * radius); ctx.lineTo(cx + sx * (radius - 8), cy + sy * (radius - 8)); ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(tick === 3 ? '+3' : String(tick), cx + sx * (radius + 14), cy + sy * (radius + 14));
    }
    ctx.fillStyle = '#643f27'; ctx.font = '700 18px serif'; ctx.fillText('VU', cx, 100);
    ctx.font = '600 10px monospace'; ctx.fillText(channel ? 'RIGHT' : 'LEFT', cx, 126);

    const needle = meterStart + motion.needles[channel] * meterSweep;
    ctx.strokeStyle = '#5f291e'; ctx.lineWidth = 2.45;
    ctx.beginPath(); ctx.moveTo(cx - Math.sin(needle) * 9, cy + Math.cos(needle) * 9);
    ctx.lineTo(cx + Math.sin(needle) * 113, cy - Math.cos(needle) * 113); ctx.stroke();
    ctx.fillStyle = '#5c3725'; disc(ctx, cx, cy, 6);
    ctx.fillStyle = '#f6d57a'; disc(ctx, cx, cy, 2.4);
    ctx.fillStyle = goal > .96 ? '#d73b2c' : '#7b513b';
    disc(ctx, 295, 169, 4);
    ctx.restore();
  }
}

function terrain({ ctx, width: w, height: h, color, time, bands, bass, beat }: DrawInput, motion: Motion) {
  const horizon = h * .43;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#151029'); sky.addColorStop(.45, '#2e173f'); sky.addColorStop(.55, '#100d22'); sky.addColorStop(1, '#080d20');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, w, horizon + 1); ctx.clip();
  const sun = ctx.createLinearGradient(0, horizon * .24, 0, horizon);
  sun.addColorStop(0, '#ffd292'); sun.addColorStop(1, '#c5588f');
  ctx.fillStyle = sun;
  disc(ctx, w * .51, horizon * .81, Math.min(w, h) * .135);
  ctx.fillStyle = '#392041';
  for (let bar = 0; bar < 4; bar++) ctx.fillRect(w * .27, horizon * (.72 + .083 * bar), w * .48, 1 + h * .003 * bar);
  ctx.restore();

  const phase = time * (1.15 + bass * .25) % 1;
  ctx.lineWidth = Math.max(.75, Math.min(w, h) * .0022);
  for (let row = 0; row < rows; row++) {
    const depth = row + 1.1 - phase * .73, perspective = 1 / (depth * .29 + .66);
    for (let col = 0; col < columns; col++) {
      const mid = (col / (columns - 1) - .5) * 2;
      const band = bands[Math.min(20, Math.floor(Math.abs(mid) * 18))];
      const ridge = Math.pow(Math.abs(mid), 1.65) * (.09 + band * .35 + .072 * Math.sin(col * 1.9 + row * .54 + time * 1.12));
      const index = row * columns + col;
      motion.gridX[index] = w / 2 + mid * w * .89 * perspective;
      motion.gridY[index] = horizon + h * (.63 - ridge) * perspective;
    }
  }
  ctx.strokeStyle = color;
  ctx.save();
  for (let row = 0; row < rows; row++) {
    ctx.globalAlpha = .74 - .043 * row + .1 * beat;
    ctx.beginPath();
    for (let col = 0; col < columns; col++) {
      const index = row * columns + col;
      if (col === 0) ctx.moveTo(motion.gridX[index], motion.gridY[index]); else ctx.lineTo(motion.gridX[index], motion.gridY[index]);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = '#b876ef';
  ctx.globalAlpha = .37 + .16 * beat;
  ctx.beginPath();
  for (let col = 0; col < columns; col++) {
    for (let row = 0; row < rows; row++) {
      const index = row * columns + col;
      if (row === 0) ctx.moveTo(motion.gridX[index], motion.gridY[index]); else ctx.lineTo(motion.gridX[index], motion.gridY[index]);
    }
  }
  ctx.stroke();
  ctx.restore();
}

const ribbons = ['#385fec', '#794ade', '#40e1cd', '#fa8da8', '#a9f7ce'];

function silk({ ctx, width: w, height: h, color, time, bass, voice, highs, compact }: DrawInput) {
  const center = h * .53;
  const back = ctx.createLinearGradient(0, 0, w, h);
  back.addColorStop(0, '#0e122c'); back.addColorStop(.54, color + '1f'); back.addColorStop(1, '#111828');
  ctx.fillStyle = back; ctx.fillRect(0, 0, w, h);
  for (let layer = 0; layer < (compact ? 3 : 5); layer++) {
    const offset = layer * .65, shift = time * (.52 + layer * .04) + offset;
    const sway = h * (.115 + .11 * bass + .037 * layer);
    const first = center + Math.sin(shift) * sway;
    const middle = center + Math.sin(shift + 1.55) * sway * 1.53;
    const end = center + Math.cos(shift + .7) * sway;
    const thickness = h * (.055 + .036 * voice + .017 * layer);
    const ink = ctx.createLinearGradient(0, center - sway, w, center + sway);
    ink.addColorStop(0, ribbons[layer] + '04');
    ink.addColorStop(.29, ribbons[layer] + 'ac');
    ink.addColorStop(.54, (layer % 2 ? color : ribbons[layer]) + 'b8');
    ink.addColorStop(1, ribbons[layer] + '09');
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.moveTo(-w * .03, first);
    ctx.bezierCurveTo(w * .18, first - sway, w * .32, middle + sway, w * .53, middle);
    ctx.bezierCurveTo(w * .74, middle - sway, w * .85, end + sway * .44, w * 1.02, end);
    ctx.bezierCurveTo(w * .85, end + thickness, w * .74, middle - sway + thickness * 1.5, w * .53, middle + thickness);
    ctx.bezierCurveTo(w * .34, middle + sway + thickness, w * .15, first - sway + thickness, -w * .03, first);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = layer === 4 ? '#d2fbe96d' : ribbons[layer] + '53';
    ctx.lineWidth = .8 + highs;
    ctx.beginPath(); ctx.moveTo(-w * .03, first);
    ctx.bezierCurveTo(w * .18, first - sway, w * .32, middle + sway, w * .53, middle);
    ctx.bezierCurveTo(w * .74, middle - sway, w * .85, end + sway * .44, w * 1.02, end); ctx.stroke();
  }
}

function vinyl({ ctx, width: w, height: h, color, delta, progress, beat, bass, artwork, compact }: DrawInput, motion: Motion) {
  motion.angle = (motion.angle + delta * fullTurn * (100 / 3) / 60) % fullTurn;
  const size = Math.min(w * .66, h * .89), radius = size / 2;
  const cx = w * (compact ? .45 : .435), cy = h / 2;
  const back = ctx.createLinearGradient(0, 0, w, h);
  back.addColorStop(0, '#332b3a'); back.addColorStop(.5, '#1d1923'); back.addColorStop(1, '#151019');
  ctx.fillStyle = back; ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(motion.angle);
  const sheen = ctx.createLinearGradient(-radius, -radius, radius, radius);
  sheen.addColorStop(0, '#181828'); sheen.addColorStop(.32, '#2a2638');
  sheen.addColorStop(.44, '#0e0d17'); sheen.addColorStop(.7, '#141522'); sheen.addColorStop(1, '#373442');
  ctx.fillStyle = sheen; disc(ctx, 0, 0, radius);
  ctx.strokeStyle = '#8e7f9180'; ctx.lineWidth = Math.max(.7, radius * .01);
  ctx.beginPath(); ctx.arc(0, 0, radius * .98, 0, fullTurn); ctx.stroke();
  for (let groove = 0; groove < 17; groove++) {
    const ring = radius * (.46 + groove * .029);
    ctx.strokeStyle = groove % 4 === 0 ? color + '63' : '#74687c54';
    ctx.lineWidth = Math.max(.55, radius * .005);
    ctx.beginPath(); ctx.arc(0, 0, ring, 0, fullTurn); ctx.stroke();
    if (groove % 3 === 0) {
      ctx.strokeStyle = '#e9c5dc8f'; ctx.lineWidth = 1 + beat * 1.15;
      const stripe = motion.angle * -.47 + groove * .046;
      ctx.beginPath(); ctx.arc(0, 0, ring, stripe, stripe + .24 + bass * .22); ctx.stroke();
    }
  }

  const label = radius * .393;
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, label, 0, fullTurn); ctx.clip();
  ctx.fillStyle = color; ctx.fillRect(-label, -label, label * 2, label * 2);
  if (artwork?.naturalWidth) {
    const fit = label * 2 / Math.min(artwork.naturalWidth, artwork.naturalHeight);
    const dw = artwork.naturalWidth * fit, dh = artwork.naturalHeight * fit;
    ctx.drawImage(artwork, -dw / 2, -dh / 2, dw, dh);
  } else {
    ctx.strokeStyle = '#fff2ecaa'; ctx.lineWidth = Math.max(1, radius * .016);
    ctx.beginPath(); ctx.arc(0, 0, label * .62, 0, fullTurn); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#b7a2ab'; disc(ctx, 0, 0, radius * .054);
  ctx.fillStyle = '#231826'; disc(ctx, 0, 0, radius * .025);
  ctx.restore();

  const px = cx + radius * 1.27, py = cy - radius * .74;
  const tipX = cx + radius * (.69 - .25 * progress), tipY = cy + radius * (.41 + .15 * progress - .021 * beat);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = '#0e0d17'; ctx.lineWidth = Math.max(3, radius * .09);
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - radius * .025, cy + radius * .21); ctx.lineTo(tipX, tipY); ctx.stroke();
  ctx.strokeStyle = '#d9bba3'; ctx.lineWidth = Math.max(1.5, radius * .052);
  ctx.stroke();
  ctx.fillStyle = '#73616a'; disc(ctx, px, py, radius * .15);
  ctx.fillStyle = '#d8bbac'; disc(ctx, px, py, radius * .104);
  ctx.fillStyle = '#372d3a'; disc(ctx, px, py, radius * .06);
  ctx.fillStyle = '#fae1cc'; disc(ctx, tipX, tipY, radius * .038);
}

const painters: Record<NewVisualizerStyle, Painter> = {
  'Seraphic Halo Rings': halo,
  'Frutiger Aqua Ripples': aqua,
  'Gothic Cathedral Rose Window': rose,
  'Cyberpunk Matrix Rain + Beat Pulse': matrix,
  'Dual Analog VU Meters': vu,
  '3D Perspective Terrain Grid': terrain,
  'Silk Aurora Ribbons': silk,
  'Vinyl Groove & Tonearm': vinyl,
};

function bandStrength(spectrum: Uint8Array, low: number, high: number, binHz: number) {
  const from = Math.max(1, Math.min(spectrum.length - 1, Math.floor(low / binHz)));
  const to = Math.min(spectrum.length, Math.max(from + 1, Math.ceil(high / binHz)));
  let sum = 0;
  for (let bin = from; bin < to; bin++) sum += spectrum[bin] * spectrum[bin];
  return Math.sqrt(sum / (to - from)) / 255;
}

export function createVisualizerPainter(mode: NewVisualizerStyle) {
  const bands = new Float32Array(bandCount);
  const target = new Float32Array(bandCount);
  const motion = { needles: new Float32Array(2), travel: 0, angle: 0, gridX: new Float32Array(columns * rows), gridY: new Float32Array(columns * rows) };
  const paint = painters[mode];
  let sample: AudioFrame['metrics'] | undefined;

  return (input: PaintInput) => {
    const { frame, ctx, delta, width, height, binHz } = input;
    if (sample !== frame.metrics) {
      sample = frame.metrics;
      for (let index = 0; index < bandCount; index++)
        target[index] = frame === idleFrame ? .075 + .14 * seed(index + 22) : bandStrength(frame.spectrum, boundaries[index], boundaries[index + 1], binHz);
    }
    const weight = delta > 0 ? 1 - Math.exp(-delta * 17) : 1;
    for (let index = 0; index < bandCount; index++) bands[index] += (target[index] - bands[index]) * weight;
    const bass = (bands[1] + bands[3] + bands[5]) / 3;
    const voice = (bands[9] + bands[12] + bands[14]) / 3;
    const presence = (bands[15] + bands[18]) / 2;
    const highs = (bands[19] + bands[22]) / 2;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    paint({ ...input, bands, bass, voice, presence, highs, beat: clamp(frame.metrics.pulse) }, motion);
    ctx.restore();
  };
}
