import { copyFile, readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = dirname(fileURLToPath(import.meta.url));
const root = resolve(desktop, '..');
const cache = join(root, '.cache');
const release = join(cache, 'pc-release');
const installerName = 'Seraphon-PC-Setup.exe';

const icon = join(desktop, 'build', 'icon.ico');

if (process.platform !== 'win32') throw new Error('Build this Windows installer on Windows.');
await readFile(join(root, 'out', 'index.html')).catch(() => {
  throw new Error('Build Seraphon’s web export before packaging the desktop app.');
});

process.env.ELECTRON_CACHE ??= join(cache, 'electron');
process.env.ELECTRON_BUILDER_CACHE ??= join(cache, 'electron-builder');
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';

const { default: builder } = await import('electron-builder');
const artifacts = await builder.build({
  projectDir: desktop,
  targets: builder.Platform.WINDOWS.createTarget('nsis', builder.Arch.x64),
  publish: 'never',
  config: {
    appId: 'app.seraphon.player',
    productName: 'Seraphon',
    executableName: 'Seraphon',
    artifactName: installerName,
    directories: { output: release },
    electronDownload: { cache: join(cache, 'electron') },
    asar: true,
    npmRebuild: false,
    files: [
      'main.cjs',
      { from: join(root, 'out'), to: 'out' },
      { from: join(root, 'scripts'), to: 'scripts', filter: ['web.cjs', 'public-metadata.cjs'] },
    ],
    extraResources: [
      { from: join(desktop, 'THIRD-PARTY-NOTICES.txt'), to: 'THIRD-PARTY-NOTICES.txt' },
      { from: join(root, 'ART-CREDITS.md'), to: 'ART-CREDITS.md' },
      { from: icon, to: 'icon.ico' },
    ],
    win: { icon, signExecutable: false },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      installerIcon: icon,
      uninstallerIcon: icon,
      shortcutName: 'Seraphon',
    },
  },
});
const installer = artifacts.find(file => extname(file).toLowerCase() === '.exe');
if (!installer) throw new Error('The Windows build produced no installer.');
const destination = join(root, installerName);
await copyFile(installer, destination);
console.log('Windows x64 installer ready at ' + destination);
