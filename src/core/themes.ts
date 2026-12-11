import type { CSSProperties } from 'react';

export const styles = ['Spectrum Bars', 'Circular Nebula', 'Frutiger Liquid', 'Gothic Candle', 'Retro Oscilloscope', 'Album Art Kaleidoscope'] as const;
export type VisualizerStyle = (typeof styles)[number];
export const categories = [
  'Frutiger Aero & Y2K Web', 'Dark Fantasy & Gothic', 'Medieval & Bardcore',
  'Modern & Minimalist', 'Cyberpunk & Synthwave', 'Retro Hardware & Winamp Skins',
  'Nature, Cozy & Lo-Fi', 'Art Movements & Abstract',
] as const;

export const fonts = ['Instrument Sans Variable', 'Inter Variable', 'Cormorant Garamond', 'IBM Plex Mono', 'Playfair Display', 'Nunito', 'Barlow Condensed'] as const;
export const materials = ['matte', 'aqua', 'glass', 'parchment', 'metallic', 'velvet', 'wood'] as const;
export const scenes = ['aurora', 'filigree', 'manuscript', 'none', 'grid', 'scanlines', 'drizzle', 'geo', 'stars', 'grain', 'halo', 'sunset'] as const;
type Category = (typeof categories)[number] | 'Custom';
export type Theme = {
  id: string;
  name: string;
  category: Category;
  background: string;
  surface: string;
  accent: string;
  tint: string;
  display: (typeof fonts)[number];
  body: (typeof fonts)[number];
  material: (typeof materials)[number];
  scene: (typeof scenes)[number];
  visualizer: VisualizerStyle;
  radius: number;
  border: 'solid' | 'double' | 'dashed';
  depth: number;
};

type ThemeEntry = [
  name: string, background: string, surface: string, accent: string, tint: string,
  radius?: number, scene?: Theme['scene'], material?: Theme['material'], display?: Theme['display'],
];
type Group = { category: Category; display: Theme['display']; body: Theme['body']; radius: number; material: Theme['material']; scene: Theme['scene']; style: number; border: Theme['border']; depth: number; entries: ThemeEntry[] };

const groups: Group[] = [
  { category: categories[0], display: 'Nunito', body: 'Nunito', radius: 20, material: 'aqua', scene: 'aurora', style: 2, border: 'solid', depth: 22, entries: [
    ['Windows Vista Aero', '#092738', '#133e51', '#9cefff', '#83efab'],
    ['Windows 7 Aero', '#12377b', '#1e5298', '#a7efff', '#adfc79'],
    ['Wii Menu', '#edf7fc', '#ffffff', '#11718d', '#b3ddeb', 23, 'halo', 'glass'],
    ['Early 2000s MP3 Player', '#271046', '#452967', '#ffa8de', '#e1beff', 12, 'stars', 'metallic', 'IBM Plex Mono'],
    ['Eco-Futurism', '#103d37', '#1a5950', '#bdff83', '#7be7fd'],
    ['Xbox 360 Blades', '#27291e', '#444b30', '#d3fc76', '#95c15d', 9, 'grid'],
    ['Aqua Dashboard', '#05445c', '#106683', '#a9fbf3', '#b3dcff'],
    ['Hydro Sunset', '#321931', '#653551', '#ffc8a1', '#be8cff', 28, 'sunset'],
    ['Crystal Reef', '#082d3c', '#144355', '#7fe9e1', '#c592ff'],
    ['Bubblegum Portal', '#fff0fa', '#ffe4f6', '#a11973', '#e286d3', 30, 'halo'],
    ['Silicon Lagoon', '#07323c', '#14576b', '#7ae4ff', '#86b4e7', 14, 'grid'],
    ['Spring Desktop', '#f0f9db', '#fbffea', '#2f6712', '#91cb52'],
    ['Blue Hour OS', '#131d5b', '#283285', '#b2bfff', '#7cfcf9', 11, 'stars'],
    ['Dreamcast Aqua', '#fff8ee', '#ffffff', '#bb4123', '#e4ad8b', 30, 'geo', 'glass'],
    ['Holographic Tide', '#1b1643', '#312b59', '#b9fee5', '#f6a3ff', 24, 'halo'],
  ] },
  { category: categories[1], display: 'Cormorant Garamond', body: 'Inter Variable', radius: 8, material: 'velvet', scene: 'filigree', style: 3, border: 'double', depth: 20, entries: [
    ['Eldritch Void', '#100c18', '#20152d', '#bea3fc', '#6b38b0', 4, 'stars'],
    ['Vampiric Cathedral', '#19080e', '#2b0e1b', '#ffa4b3', '#92364a'],
    ['Ashen Soul', '#1b1816', '#2f2823', '#eec297', '#87513a', 3, 'grain'],
    ['Cursed Grimoire', '#181123', '#2d1e35', '#e8bd78', '#604366', 4, 'manuscript'],
    ['Abyssal Throne', '#061b21', '#122a31', '#8bdbd8', '#295f6e'],
    ['Fallen Seraph', '#17111e', '#291c30', '#debafa', '#a68cdf', 9, 'halo'],
    ['Black Reliquary', '#11110f', '#24221a', '#e1c48c', '#71633e', 3],
    ['Scarlet Vespers', '#1d0e0a', '#391b12', '#ffbc9b', '#d25352', 12, 'sunset'],
    ['Spectral Cloister', '#171b27', '#262e3f', '#c6d5fa', '#6d7a9c'],
    ['Night of Thorns', '#160f18', '#2e1b2d', '#f6add2', '#733665', 4],
    ['Bone Chapel', '#231e17', '#352e22', '#f3ebd3', '#a99670', 2, 'grain', 'matte'],
    ['Amethyst Crypt', '#170c28', '#2b1748', '#e2c0f9', '#a066da', 6, 'stars'],
    ['Sable Grimoire', '#171b11', '#262e1e', '#dad899', '#65733c', 10, 'manuscript'],
    ['Gloam Citadel', '#111a19', '#263632', '#c1deca', '#58776c', 7, 'drizzle'],
    ['Veil of Cinders', '#210d12', '#33191d', '#ffd494', '#bb5835', 7, 'grain'],
  ] },
  { category: categories[2], display: 'Cormorant Garamond', body: 'Nunito', radius: 10, material: 'parchment', scene: 'manuscript', style: 3, border: 'double', depth: 11, entries: [
    ['Royal Court', '#f3e4c3', '#f9efd9', '#802944', '#bb8465'],
    ["Alchemist's Study", '#203127', '#304235', '#e7c688', '#8c9357', 6, 'manuscript', 'wood'],
    ['Tavern Hearth', '#302018', '#45291c', '#ffba74', '#a95535', 8, 'grain', 'wood'],
    ['Celtic Mist', '#24342f', '#384d43', '#d7efac', '#8caf92', 14, 'drizzle', 'matte'],
    ['Monastery Scriptorium', '#eee0c2', '#fbedd1', '#715020', '#a58d61', 4],
    ['Illuminated Margins', '#f5eaca', '#fcf6dd', '#2c4f8f', '#c99b47', 3, 'filigree'],
    ['Fox & Fiddle', '#34201a', '#523225', '#ffc587', '#b67355', 13, 'grain', 'wood'],
    ['Hunter’s Ledger', '#dfd6b3', '#ede2c6', '#4c602e', '#aa975c'],
    ['Winter Court', '#dae5e4', '#eaf0ee', '#395a74', '#9baec3', 8, 'filigree'],
    ['Pilgrim’s Map', '#e8cfab', '#f4e0c0', '#744821', '#966548', 5, 'geo'],
    ['Harvest Revel', '#f0ddc1', '#fff0d4', '#994426', '#ce9c57', 16, 'sunset'],
    ['Saffron Psalter', '#39251d', '#503627', '#ffe0a0', '#a8711d', 5, 'filigree', 'wood'],
  ] },
  { category: categories[3], display: 'Instrument Sans Variable', body: 'Inter Variable', radius: 13, material: 'matte', scene: 'none', style: 0, border: 'solid', depth: 9, entries: [
    ['Seraphon Obsidian', '#101018', '#181721', '#c9a8ff', '#895be7', 13],
    ['Apple Music Glass', '#18151d', '#26232d', '#ffadc1', '#9e5c77', 22, 'halo', 'glass'],
    ['Swiss Typographic', '#f3f1ee', '#fffefa', '#b42129', '#d9988a', 2, 'geo'],
    ['OLED Pure Black', '#000000', '#111111', '#dddded', '#7464a1', 12],
    ['Nordic Frost', '#e3edf2', '#f6fcff', '#2c637f', '#9ebed2', 17, 'aurora', 'glass'],
    ['Warm Paper', '#f1e8dd', '#faf3e9', '#805642', '#cf9e79', 10, 'grain'],
    ['Material You Dynamic', '#191823', '#29273a', '#e2baff', '#9e91c4', 26, 'halo'],
    ['Gallery White', '#f0f1f2', '#ffffff', '#4f5365', '#b2b7c6', 8],
    ['Blueprint', '#111c2c', '#1c2d45', '#abdbfe', '#4778aa', 4, 'grid', 'matte', 'IBM Plex Mono'],
    ['Porcelain', '#eef1e6', '#fefff6', '#4c652b', '#b5c390', 20, 'halo'],
    ['Charcoal Studio', '#141717', '#232727', '#a7e5cd', '#548a80', 7],
    ['Ink on Linen', '#f5f1ea', '#fffef7', '#53445f', '#bdaccc', 4, 'grain', 'matte', 'Playfair Display'],
    ['Copper Room', '#211815', '#352723', '#ffba93', '#9e674e', 16, 'grain', 'metallic'],
    ['Quiet Lilac', '#ebe8f7', '#faf6ff', '#65469a', '#bba8d9', 18, 'halo', 'glass'],
    ['Graphite', '#1a1c22', '#262a34', '#c4d6f4', '#7886ad', 10, 'scanlines'],
  ] },
  { category: categories[4], display: 'Barlow Condensed', body: 'IBM Plex Mono', radius: 6, material: 'glass', scene: 'grid', style: 4, border: 'solid', depth: 22, entries: [
    ['Outrun 1984', '#1e0c30', '#341741', '#ff92d9', '#ff884f', 4, 'sunset'],
    ['Neo-Tokyo Rain', '#131426', '#202743', '#63e5f4', '#f442a0', 10, 'drizzle'],
    ['Matrix Terminal', '#031409', '#0a2412', '#a0fa9e', '#138c4a', 2, 'scanlines', 'matte', 'IBM Plex Mono'],
    ['Vaporwave Mall', '#321a4e', '#4d2b63', '#ffd2f8', '#86ffee', 13, 'geo'],
    ['Neuromancer Grid', '#101127', '#1e2146', '#90aaff', '#665bfc', 3],
    ['Acid Circuit', '#1c1c0b', '#292b10', '#e4ff6f', '#b6b43a', 2, 'scanlines'],
    ['Laser Chamber', '#220a27', '#351332', '#ff80f3', '#a837dd', 4, 'halo'],
    ['Infrared FM', '#240d16', '#3a1020', '#ffaa9e', '#f95464', 4],
    ['Chrome Dusk', '#172139', '#273752', '#c9daff', '#567fb7', 20, 'sunset', 'metallic'],
    ['Data Reef', '#073333', '#124449', '#95ffe1', '#42a0c0', 9, 'aurora'],
    ['Midnight Arcade', '#19102c', '#271845', '#bfa9ff', '#e64ed9', 3, 'scanlines'],
    ['Ultraviolet District', '#181022', '#331947', '#e2a5ff', '#783cef', 7],
    ['Cassette Future', '#222033', '#38334e', '#ffd4ab', '#d287bf', 13, 'geo'],
    ['Solar Flare Terminal', '#28150b', '#422314', '#ffd187', '#ff6835', 5, 'halo'],
    ['Glass Mainframe', '#101d26', '#1d303d', '#baf3ff', '#48b0d2', 16, 'scanlines'],
  ] },
  { category: categories[5], display: 'IBM Plex Mono', body: 'Inter Variable', radius: 4, material: 'metallic', scene: 'scanlines', style: 4, border: 'solid', depth: 16, entries: [
    ['Classic Winamp 2.9', '#18212a', '#303940', '#c7f376', '#547637', 2],
    ['Walkman Cassette', '#3b2223', '#55343a', '#ffca9a', '#cf584f', 7, 'grain'],
    ['iPod Classic Click-Wheel', '#e1e5e7', '#f5f5f2', '#315d8c', '#88a5c5', 18, 'halo'],
    ['Teenage Engineering OP-1', '#e9ece7', '#f7f6f2', '#a04422', '#ec934e', 5, 'geo', 'matte'],
    ['GameBoy DMG', '#c6ca9c', '#d3d6a9', '#365226', '#708c57', 12, 'scanlines'],
    ['Amber CRT', '#20180e', '#362819', '#ffca7e', '#bc7953', 2],
    ['Reel-to-Reel', '#2c2018', '#473024', '#ffd6b1', '#ac7849', 7, 'grain', 'wood'],
    ['DAT Studio', '#23282e', '#363e47', '#7ef1d7', '#51778c', 5],
    ['MiniDisc Neon', '#2a2439', '#47375e', '#d9c5ff', '#f58eb5', 11, 'geo'],
    ['Desk Receiver', '#2b302c', '#3a433c', '#ebeda6', '#959866', 7, 'grid'],
    ['Pacific VFD', '#102327', '#132f35', '#85ead3', '#379192', 6],
    ['Broadcast Console', '#252c48', '#374469', '#b1d6ff', '#786bfa', 5, 'grid'],
  ] },
  { category: categories[6], display: 'Playfair Display', body: 'Nunito', radius: 16, material: 'matte', scene: 'drizzle', style: 1, border: 'solid', depth: 13, entries: [
    ['Rainy Window', '#1b2835', '#2a3a4a', '#a8d7fb', '#5a7c97', 17, 'drizzle', 'glass'],
    ['Kyoto Zen Garden', '#e4eadb', '#f4f5e6', '#4a6238', '#a5b68e', 12, 'grain'],
    ['Midnight Campfire', '#251a1a', '#392a26', '#ffbd96', '#bb6448', 15, 'stars', 'wood'],
    ['Deep Ocean Trench', '#061622', '#102737', '#a5e8e8', '#24708b', 18, 'aurora', 'glass'],
    ['Botanical Greenhouse', '#e1ecdb', '#f3faea', '#416743', '#9cb98d', 15, 'geo'],
    ['Snowy Cabin', '#e9edf2', '#fafcfe', '#506787', '#aab9d0', 18, 'stars'],
    ['Desert Bloom', '#f1ddcc', '#fdf0e5', '#854a3b', '#cb937b', 21, 'sunset'],
    ['Cloud Forest', '#1e3331', '#2b4844', '#b6eadc', '#629d93', 13],
    ['Morning Matcha', '#e8efd2', '#f5f9e8', '#576925', '#b0bb66', 24, 'grain'],
    ['Blue Ridge', '#1f2b40', '#2b3951', '#c9d9ff', '#7b92bd', 13, 'aurora'],
    ['Lavender Field', '#eee5f4', '#fcf6fe', '#785088', '#ba91ce', 20, 'halo'],
    ['Peach Diner', '#f7e1d4', '#fff1e8', '#914b36', '#d29c81', 27, 'sunset'],
    ['Quiet Estuary', '#20332c', '#30483c', '#d3ecc2', '#86b292', 15, 'grain'],
    ['Under the Willow', '#292d1e', '#3b4028', '#dbe7a0', '#939850', 15, 'drizzle'],
    ['Tea & Thunder', '#302322', '#433231', '#f3c8ac', '#9d7769', 16, 'drizzle'],
  ] },
  { category: categories[7], display: 'Playfair Display', body: 'Instrument Sans Variable', radius: 10, material: 'matte', scene: 'geo', style: 5, border: 'solid', depth: 17, entries: [
    ['Bauhaus', '#e9e4d6', '#fff9e9', '#ad3332', '#e3ad37', 2, 'geo', 'matte', 'Barlow Condensed'],
    ['Art Deco', '#161b1b', '#262b28', '#eed394', '#80642f', 4, 'filigree', 'metallic'],
    ['Brutalist Concrete', '#cac9c5', '#dfddd5', '#353b4c', '#9a9691', 0, 'grain', 'matte', 'Barlow Condensed'],
    ['Ukiyo-e Woodblock', '#eee0ca', '#f8edd8', '#395679', '#c68071', 5, 'drizzle', 'parchment'],
    ['Surrealist Dream', '#171b3e', '#2a2c5e', '#fbdbac', '#ba90ed', 25, 'stars', 'glass'],
    ['Celestial Baroque', '#20152d', '#382342', '#f8d99d', '#a787ca', 13, 'filigree', 'velvet', 'Cormorant Garamond'],
    ['Color Field', '#efe4e2', '#fff5ee', '#853a58', '#d59280', 7, 'sunset'],
    ['Impressionist Light', '#e2edeb', '#f7fff6', '#3f6960', '#b2bd90', 22, 'aurora'],
    ['Constructivist Poster', '#281b1b', '#402723', '#ffc3ac', '#dd564d', 0, 'geo', 'parchment', 'Barlow Condensed'],
    ['Memphis Milano', '#efe6f5', '#fff6fd', '#6b3ca0', '#f292a8', 21, 'geo', 'aqua'],
    ['Op Art', '#15151a', '#28282d', '#f0f0f2', '#7e7a9e', 3, 'scanlines', 'matte', 'IBM Plex Mono'],
    ['Kintsugi', '#211e23', '#323039', '#efd398', '#a4815b', 6, 'filigree', 'metallic'],
  ] },
];

export function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export const themes: Theme[] = groups.flatMap(group => group.entries.map(entry => {
  const [name, background, surface, accent, tint, radius = group.radius, scene = group.scene, material = group.material, display = group.display] = entry;
  return {
    id: slug(name), name, category: group.category, background, surface, accent, tint,
    radius, scene, material, display, body: group.body, visualizer: styles[group.style],
    border: group.border, depth: group.depth,
  };
}));
export const defaultTheme = themes.find(theme => theme.id === 'seraphon-obsidian')!;

export function rgb(hex: string) {
  return hex.slice(1).match(/../g)!.map(value => parseInt(value, 16)) as [number, number, number];
}

export function hex(color: number[]) {
  return '#' + color.map(value => Math.min(255, Math.max(0, Math.round(value))).toString(16).padStart(2, '0')).join('');
}

export function blend(a: string, b: string, weight: number) {
  const end = rgb(b);
  return hex(rgb(a).map((n, index) => n + (end[index] - n) * weight));
}

export function luminance(color: string) {
  const [r, g, b] = rgb(color).map(value => {
    const v = value / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  return r * .2126 + g * .7152 + b * .0722;
}

export function contrast(a: string, b: string) {
  const list = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (list[0] + .05) / (list[1] + .05);
}

function foreground(bg: string) {
  return contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#000000';
}

function legible(color: string, end: string, surfaces: string[], accentSurface?: (value: string) => string) {
  for (let step = 0; step <= 25; step++) {
    const candidate = blend(color, end, step / 25);
    const backgrounds = accentSurface ? [...surfaces, accentSurface(candidate)] : surfaces;
    if (backgrounds.every(bg => contrast(candidate, bg) >= 4.55)) return candidate;
  }
  return end;
}

export function palette(theme: Theme, coverAccent?: string) {
  const end = foreground(theme.background);
  const dark = end === '#ffffff';
  const opposite = dark ? '#000000' : '#ffffff';
  // Bring custom midtones and surfaces into the same contrast range.
  let bg = theme.background;
  for (let n = 0; contrast(bg, end) < 7 && n < 12; n++) bg = blend(bg, opposite, .16);
  let surface = theme.surface;
  for (let n = 0; contrast(surface, end) < 7 && n < 16; n++) surface = blend(surface, bg, .27);
  if (contrast(surface, end) < 6.85) surface = bg;
  const raised = blend(surface, end, dark ? .055 : .035);
  const themedOverlay = blend(bg, theme.tint, .18);
  const surfaces = [bg, surface, raised, themedOverlay];
  const text = legible(dark ? '#f5efff' : '#1a1825', end, surfaces);
  const muted = legible(dark ? '#a49eb3' : '#595265', end, surfaces);
  const desiredAccent = coverAccent ? blend(theme.accent, coverAccent, .38) : theme.accent;
  const accent = legible(desiredAccent, end, surfaces, color => blend(surface, color, .13));
  const soft = blend(surface, accent, .13);
  const onAccent = foreground(accent);
  return { bg, surface, raised, soft, accent, text, muted, onAccent, dark };
}

export function themeTokens(theme: Theme, coverAccent?: string): CSSProperties {
  const {bg, surface, raised, soft, accent, text, muted, onAccent, dark} = palette(theme, coverAccent);
  return {
    colorScheme: dark ? 'dark' : 'light',
    '--bg-primary': bg,
    '--surface-glass': surface,
    '--surface-raised': raised,
    '--soft-accent': soft,
    '--surface-deep': blend(bg, dark ? '#000000' : '#ffffff', .18),
    '--accent-glow': accent,
    '--on-accent': onAccent,
    '--tint': theme.tint,
    '--text-primary': text,
    '--text-muted': muted,
    '--border-color': blend(surface, text, dark ? .12 : .19),
    '--border-style': theme.border,
    '--font-display': '"' + theme.display + '", ' + (theme.display === 'Cormorant Garamond' || theme.display === 'Playfair Display' ? 'Georgia, serif' : 'sans-serif'),
    '--font-body': '"' + theme.body + '", sans-serif',
    '--radius-ui': theme.radius + 'px',
    '--shadow-depth': '0 12px ' + theme.depth + 'px #' + (dark ? '00000042' : '20113120'),
  } as CSSProperties;
}

export function parseTheme(value: unknown): Theme {
  if (!value || typeof value !== 'object') throw new Error('Choose a Seraphon theme JSON file.');
  const item = value as Partial<Theme>;
  if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 64) throw new Error('Use a theme name between 1 and 64 characters.');
  for (const key of ['background', 'surface', 'accent', 'tint'] as const) {
    if (typeof item[key] !== 'string' || !/^#[a-f0-9]{6}$/i.test(item[key])) throw new Error('Use six-digit hex colors for all palette entries.');
  }
  if (!fonts.includes(item.display!) || !fonts.includes(item.body!) || !materials.includes(item.material!) ||
      !scenes.includes(item.scene!) || !styles.includes(item.visualizer!) || !['solid','dashed','double'].includes(item.border!)) {
    throw new Error('One or more theme options are unsupported.');
  }
  if (typeof item.radius !== 'number' || item.radius < 0 || item.radius > 32 ||
      typeof item.depth !== 'number' || item.depth < 0 || item.depth > 32) throw new Error('Radius and shadow depth must be between 0 and 32.');
  return {
    id: 'custom-' + slug(item.name) + '-' + crypto.randomUUID().slice(0, 8), category: 'Custom', name: item.name.trim(),
    background: item.background!, surface: item.surface!, accent: item.accent!, tint: item.tint!, display: item.display!,
    body: item.body!, material: item.material!, scene: item.scene!, visualizer: item.visualizer!,
    radius: item.radius, depth: item.depth, border: item.border!,
  };
}
