const { createReadStream } = require('node:fs');
const { stat } = require('node:fs/promises');
const { extname, isAbsolute, relative, resolve } = require('node:path');
const metadata = require('./public-metadata.cjs');

const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon',
};

function send(response, status, body = '', contentType = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' });
  response.end(body);
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || !match[1] && !match[2]) return null;
  const end = Math.min(size - 1, match[1] && match[2] ? Number(match[2]) : size - 1);
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  return start <= end ? { start, end } : null;
}

async function createWebHandler(root) {
  await stat(resolve(root, 'index.html'));
  return async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (request.method !== 'GET' && request.method !== 'HEAD') return send(response, 405);
      if (request.method === 'GET' && ['/api/deezer', '/api/radio', '/api/itunes'].includes(url.pathname)) {
        const result = await metadata[url.pathname.slice(5)](url.searchParams);
        return send(response, result.status, JSON.stringify(result.data), 'application/json; charset=utf-8');
      }
      const path = decodeURIComponent(url.pathname);
      if (path.includes('\\') || /[\x00-\x1f]/.test(path)) return send(response, 400);
      let file = resolve(root, '.' + path);
      const subpath = relative(root, file);
      if (isAbsolute(subpath) || subpath === '..' || /^\.\.[\\/]/.test(subpath)) return send(response, 403);
      let info = await stat(file).catch(() => null);
      if (info?.isDirectory()) {
        file = resolve(file, 'index.html');
        info = await stat(file).catch(() => null);
      }
      if (!info?.isFile()) return send(response, 404, 'Page unavailable.');
      const type = contentTypes[extname(file)] || 'application/octet-stream';
      const audio = type.startsWith('audio/');
      const headers = {
        'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
        'Cache-Control': path.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      };
      if (audio) headers['Accept-Ranges'] = 'bytes';
      const range = audio && request.headers.range ? byteRange(request.headers.range, info.size) : undefined;
      if (range === null) {
        response.writeHead(416, { 'Content-Range': 'bytes */' + info.size });
        return response.end();
      }
      if (range) headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + info.size;
      headers['Content-Length'] = range ? range.end - range.start + 1 : info.size;
      response.writeHead(range ? 206 : 200, headers);
      if (request.method === 'HEAD') return response.end();
      const stream = createReadStream(file, range);
      response.on('close', () => stream.destroy());
      stream.on('error', () => response.destroy());
      stream.pipe(response);
    } catch {
      if (!response.headersSent) send(response, 400, 'Request unavailable.');
      else response.destroy();
    }
  };
}

module.exports = { createWebHandler };
