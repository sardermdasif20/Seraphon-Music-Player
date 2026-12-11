const { setTimeout: delay } = require('node:timers/promises');

const radioHosts = ['de1', 'nl1', 'at1', 'de2', 'fi1', 'all'].map(name => name + '.api.radio-browser.info');
const radioAgent = 'SeraphonApp/1.0';
const deezerPath = /^(?:search(?:\/(?:artist|album))?|track\/\d{1,20}|album\/\d{1,20}|artist\/\d{1,20}(?:\/(?:top|albums))?)$/;

async function upstream(url, timeout, userAgent, signal) {
  const deadline = AbortSignal.timeout(timeout);
  const response = await fetch(url, {
    redirect: 'error', signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
    headers: { Accept: 'application/json', ...(userAgent && { 'User-Agent': userAgent }) },
  });
  if (!response.ok) throw new Error('Upstream HTTP ' + response.status);
  return response.json();
}

function numberParam(params, name, low, high, base) {
  const value = parseInt(params.get(name) || '', 10);
  return Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : base;
}

async function deezer(params) {
  const path = params.get('path') || '';
  if (!deezerPath.test(path)) return { status: 400, data: { error: 'Unknown Deezer endpoint.' } };
  const target = new URL('https://api.deezer.com/' + path);
  if (path.startsWith('search')) {
    const q = params.get('q')?.trim().slice(0, 250);
    if (!q) return { status: 400, data: { error: 'A search query is required.' } };
    target.searchParams.set('q', q);
  }
  if (path.startsWith('search') || path.endsWith('/top') || path.endsWith('/albums')) {
    target.searchParams.set('limit', String(numberParam(params, 'limit', 1, 30, 14)));
    target.searchParams.set('index', String(numberParam(params, 'index', 0, 2000, 0)));
  }
  try { return { status: 200, data: await upstream(target, 4500) }; }
  catch { return { status: 502, data: { error: 'Deezer is temporarily unavailable.' } }; }
}

async function radio(params) {
  const action = params.get('action');
  if (action !== 'countries' && action !== 'stations') return { status: 400, data: { error: 'Unknown radio request.' } };
  let endpoint = '/json/countries';
  let country = '';
  const query = new URLSearchParams();
  if (action === 'stations') {
    country = params.get('countrycode')?.trim().toUpperCase() || '';
    if (country === 'ALL') country = '';
    if (country && !/^[A-Z]{2}$/.test(country)) return { status: 400, data: { error: 'Country must be an ISO alpha-2 code.' } };
    for (const [key, size] of [['name', 120], ['tag', 40]]) {
      const value = params.get(key)?.trim().slice(0, size);
      if (value) query.set(key, value);
    }
    const exact = country && !query.has('name') && !query.has('tag');
    endpoint = exact ? '/json/stations/bycountrycodeexact/' + country : '/json/stations/search';
    if (country && !exact) query.set('countrycode', country);
    query.set('limit', String(numberParam(params, 'limit', 1, 60, 40)));
    query.set('offset', String(numberParam(params, 'offset', 0, 4000, 0)));
    query.set('hidebroken', 'true');
    query.set('order', 'clickcount');
    query.set('reverse', 'true');
  } else {
    query.set('limit', '500');
  }

  const controller = new AbortController();
  const { signal } = controller;
  let validEmpty = false;
  try {
    const data = await Promise.any(radioHosts.map(async (host, index) => {
      if (index) await delay(270 * index, undefined, { signal });
      const result = await upstream('https://' + host + endpoint + '?' + query, 2200, radioAgent, signal);
      if (!Array.isArray(result)) throw new Error('Invalid radio response.');
      const rows = country ? result.filter(row => String(row?.countrycode || '').trim().toUpperCase() === country) : result;
      if (rows.length) return rows;
      validEmpty = true;
      throw new Error('No matching entries from this mirror.');
    }));
    return { status: 200, data };
  } catch {
    return validEmpty ? { status: 200, data: [] } : { status: 502, data: { error: 'Radio Browser is temporarily unavailable.' } };
  } finally {
    controller.abort();
  }
}

async function itunes(params) {
  const term = params.get('term')?.trim().slice(0, 250);
  if (!term) return { status: 400, data: { error: 'A search term is required.' } };
  const entity = params.get('entity') === 'album' ? 'album' : 'song';
  const target = 'https://itunes.apple.com/search?' + new URLSearchParams({ term, media: 'music', entity, limit: 1 });
  try { return { status: 200, data: await upstream(target, 3300) }; }
  catch { return { status: 502, data: { error: 'iTunes is temporarily unavailable.' } }; }
}

module.exports = { deezer, radio, itunes };
