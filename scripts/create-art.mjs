// Source photography is listed in ART-CREDITS.md. Run from the project root.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const inputs = '.cache/art/';
const output = 'public/art/';
await mkdir(output, { recursive: true });
const photos = [
  ['city', 'midnight-drive', '#611d8d', '#391f71', 0.86],
  ['peaks', 'soft-focus', '#a6677e', '#bc7766', 0.79],
  ['forest', 'hollow-realms', '#335456', '#548681', 0.67],
  ['stars', 'cosmic-drift', '#375b92', '#425eb8', 0.85],
  ['tokyo', 'velvet-circuit', '#762b94', '#6f268d', 0.79],
  ['forest', 'hollow-saints', '#293435', '#38534e', 0.54],
  ['peaks', 'halflight', '#b87089', '#d4a687', 0.74],
  ['nebula', 'blue-static', '#294ecc', '#8e49d9', 0.78],
  ['waves', 'vesper-tide', '#33587c', '#933978', 0.78],
];
const toRGB = value => value.slice(1).match(/../g).map(channel => parseInt(channel, 16));
const pixel = (a, b, ratio) => a + (b - a) * ratio;
const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const hash = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
};
const noise = (x, y) => {
  const bx = Math.floor(x), by = Math.floor(y);
  const dx = x - bx, dy = y - by;
  const a = dx * dx * (3 - 2 * dx), b = dy * dy * (3 - 2 * dy);
  return pixel(pixel(hash(bx, by), hash(bx + 1, by), a), pixel(hash(bx, by + 1), hash(bx + 1, by + 1), a), b);
};
const fbm = (x, y) => [1, 2, 4, 8, 16].reduce((sum, f) => sum + noise(x * f, y * f) / f / 1.938, 0);

await Promise.all(photos.map(async ([source, name, shadow, highlight, original]) => {
  const size = 670;
  const photo = await sharp(inputs + source + '.jpg').rotate().resize(size, size, { fit: 'cover', position: 'attention' }).toColourspace('srgb').removeAlpha().raw().toBuffer();
  const dark = toRGB(shadow);
  const light = toRGB(highlight);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = (y * size + x) * 3;
      const level = (photo[p] * .2126 + photo[p + 1] * .7152 + photo[p + 2] * .0722) / 255;
      const vignette = 1 - .29 * Math.hypot((x / size - .5) * 1.1, (y / size - .5) * 1.12);
      for (let c = 0; c < 3; c++) {
        const tone = dark[c] * .26 + light[c] * level * .98 + 122 * level ** 1.42;
        photo[p + c] = clamp((pixel(tone, photo[p + c], original) * vignette + (hash(x, y) - .5) * 4) / 255) * 255;
      }
    }
  }
  await sharp(photo, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 88 }).toFile(output + name + '.webp');
}));

const moonSize = 680;
const moon = await sharp(inputs + 'moon.jpg').trim({ threshold: 22 }).resize(moonSize, moonSize, {fit:'cover'}).greyscale().raw().toBuffer();

async function orbitalArt(name, width, height, cx, cy, radius, hero) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 3;
      const dx = (x - cx) / radius, dy = (y - cy) / radius;
      const dist = Math.hypot(dx, dy);
      const grain = hash(x, y);
      const mist = fbm(x / 300 + 18, y / 206 + 7);
      const cloud = Math.max(0, mist - .41) * 2.3 * Math.exp(-((dy * .76 + dx * .22) ** 2 + (dx * .3) ** 2));
      const halo = Math.exp(-Math.abs(dist - 1) * 2.5) * Math.max(0, -dy * .54 + dx * .65 + .44);
      const star = grain > .99835 ? 70 + 123 * hash(y, x) : 0;
      const fade = hero ? clamp((x / width + .17) ** 1.2) : .93;
      let color = [
        8 + (cloud * 63 + halo * 25 + star * .75) * fade,
        7 + (cloud * 35 + halo * 13 + star * .68) * fade,
        22 + (cloud * 119 + halo * 51 + star * .94) * fade,
      ];
      if (dist < 1) {
        const z = Math.sqrt(Math.max(0, 1 - dist * dist));
        const light = clamp(dx * .67 - dy * .66 - z * .36 + .12);
        const sx = Math.floor(clamp((dx + 1) / 2) * (moonSize - 1));
        const sy = Math.floor(clamp((dy + 1) / 2) * (moonSize - 1));
        const terrain = moon[sy * moonSize + sx] / 255;
        const detail = .49 + terrain * .69 + noise(x / 40, y / 40) * .17;
        const lit = light ** 2.07 * detail;
        const rim = halo * Math.exp(-Math.abs(dist - 1) * 29) * 108;
        const sphere = [
          7 + lit * 187 + rim + terrain * 9, 6 + lit * 139 + rim * .78 + terrain * 6,
          18 + lit * 249 + rim * 1.1 + terrain * 18,
        ];
        color = color.map((channel, i) => pixel(channel, sphere[i], clamp((1 - dist) * radius)));
      }
      const tilt = -.40, xx = dx * Math.cos(tilt) + dy * Math.sin(tilt), yy = -dx * Math.sin(tilt) + dy * Math.cos(tilt);
      const ring = Math.hypot(xx / 1.69, yy / .40);
      const visible = (dist >= 1 || yy >= 0) ? 1 : 0;
      const trails = (Math.exp(-Math.abs(ring - 1) * 305) * .62 + Math.exp(-Math.abs(ring - 1.075) * 250) * .19 + Math.exp(-Math.abs(ring - 1) * 35) * .26) * visible;
      const band = .19 + .71 * clamp((xx + 1.82) / 2.5);
      const glitter = grain > .995 ? Math.exp(-Math.abs(ring - 1) * 12) * 43 : 0;
      for (let c = 0; c < 3; c++) {
        pixels[p+c] = clamp((color[c] + trails * band * [159, 96, 229][c] + glitter + (grain - .5) * 7) / 255) * 255;
      }
    }
  }
  await sharp(pixels, { raw: { width, height, channels: 3 } }).webp({ quality: 91 }).toFile(output + name + '.webp');
}

await orbitalArt('afterglow', 1540, 660, 1105, 330, 259, true);
await orbitalArt('event-horizon', 750, 750, 369, 370, 248, false);
