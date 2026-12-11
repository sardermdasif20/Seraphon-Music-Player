const { app, BrowserWindow, Menu, dialog, session, shell } = require('electron');
const { randomBytes } = require('node:crypto');
const { createServer } = require('node:http');
const { join, resolve } = require('node:path');

const host = '127.0.0.1';
const port = 46733;
const origin = 'http://' + host + ':' + port;
const header = 'X-Seraphon-Desktop';
const token = randomBytes(32).toString('base64url');
const hidden = process.argv.includes('--seraphon-hidden');
let server;
let window;

function isAppUrl(value) {
  try { return new URL(value).origin === origin; }
  catch { return false; }
}

function openExternal(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) {
      void shell.openExternal(url.href).catch(() => {});
    }
  } catch { /* Ignore invalid external links. */ }
}

function showWindow() {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  if (!hidden) window.show();
  window.focus();
}

function openWindow(icon) {
  window = new BrowserWindow({
    title: 'Seraphon', width: 1440, height: 920, minWidth: 540, minHeight: 560,
    backgroundColor: '#0d1018', icon, show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  });
  window.webContents.on('will-redirect', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  window.once('closed', () => { window = undefined; });
  window.once('ready-to-show', showWindow);
  return window.loadURL(origin);
}

async function launch() {
  const root = app.isPackaged ? app.getAppPath() : resolve(__dirname, '..');
  const { createWebHandler } = require(join(root, 'scripts', 'web.cjs'));
  const web = await createWebHandler(join(root, 'out'));
  const icon = app.isPackaged ? join(process.resourcesPath, 'icon.ico') : join(__dirname, 'build', 'icon.ico');
  server = createServer((request, response) => {
    if (request.headers.host !== new URL(origin).host || request.headers[header.toLowerCase()] !== token) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Open Seraphon from the desktop app.');
      return;
    }
    void web(request, response);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => { server.removeListener('error', reject); resolve(); });
  });

  const desktopSession = session.defaultSession;
  desktopSession.webRequest.onBeforeSendHeaders({ urls: ['http://127.0.0.1/*'] }, (details, callback) => {
    const requestHeaders = isAppUrl(details.url) ? { ...details.requestHeaders, [header]: token } : details.requestHeaders;
    callback({ requestHeaders });
  });
  const permissions = new Set(['geolocation', 'clipboard-sanitized-write', 'picture-in-picture']);
  desktopSession.setPermissionCheckHandler((_contents, permission, requestingOrigin) =>
    permissions.has(permission) && isAppUrl(requestingOrigin));
  desktopSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(permissions.has(permission) && isAppUrl(details.requestingUrl));
  });
  app.setAppUserModelId('app.seraphon.player');
  Menu.setApplicationMenu(null);
  await openWindow(icon);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    server?.close();
    server?.closeAllConnections();
  });
  app.whenReady().then(launch).catch(error => {
    if (hidden) console.error(error);
    else dialog.showErrorBox('Seraphon could not start', error.message);
    app.quit();
  });
}
