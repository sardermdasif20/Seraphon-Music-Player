const blockedCreatorsByDefault = Object.freeze(['Tejuh Bai', 'Bakul Welut']);

function normalizedName(value) {
  return value.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** @param {string} value */
function creatorKey(value) {
  return normalizedName(value).replaceAll(' ', '');
}

/** @param {...unknown} values */
function creatorNames(...values) {
  const found = new Set();
  for (const item of values.flat()) {
    if (typeof item !== 'string') continue;
    const name = item.trim().slice(0, 160);
    if (name && creatorKey(name)) found.add(name);
  }
  return [...found].slice(0, 24);
}

function possibleNames(name) {
  const normalized = normalizedName(name);
  const withoutQualifier = normalized.replace(/(?:\s+(?:official|topic|channel|music|tv|vevo|records?|id|\d{1,5}))+$/u, '');
  const key = creatorKey(normalized);
  const handle = key.replace(/(?:official|topic|channel|music|tv|vevo|\d{1,5})$/u, '');
  return [key, creatorKey(withoutQualifier), handle];
}

/** @param {readonly string[]} names @param {readonly string[]} [additional] */
function hasBlockedCreator(names, additional = []) {
  const blocked = new Set([...blockedCreatorsByDefault, ...additional].map(creatorKey).filter(Boolean));
  return names.some(name => possibleNames(name).some(key => blocked.has(key)));
}

/** @param {{ artist?: string, uploader?: string, creatorNames?: string[], original?: boolean }} track
 *  @param {readonly string[]} [additional] */
function isBlockedTrack(track, additional = []) {
  return !track.original && hasBlockedCreator(creatorNames(track.artist, track.uploader, track.creatorNames), additional);
}

/** @param {unknown} value */
function creatorHandle(value) {
  if (typeof value !== 'string') return undefined;
  const match = /(?:^|\/)(@[^/?#]+)(?:[/?#]|$)/u.exec(value);
  try { return match ? decodeURIComponent(match[1]) : undefined; } catch { return undefined; }
}

/** @param {unknown} url @param {string} [base] */
function normalizeArtwork(url, base) {
  if (typeof url !== 'string' || !url.trim()) return undefined;
  const value = url.trim();
  try {
    const remote = new URL(value.replace(/^\/\//, 'https://'), base);
    return ['http:', 'https:'].includes(remote.protocol) && !remote.username && !remote.password ? remote.href : undefined;
  } catch { return undefined; }
}

module.exports = { normalizeArtwork, blockedCreatorsByDefault, creatorHandle, creatorKey, creatorNames, hasBlockedCreator, isBlockedTrack };
