import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

async function files(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => {
    const path = prefix + '/' + entry.name;
    if (entry.isDirectory()) return files(join(directory, entry.name), path);
    return entry.name.endsWith('.map') ? [] : [path];
  }))).flat();
}

const version = (await readFile('.next/BUILD_ID', 'utf8')).trim();
const paths = ['/', '/mark.svg', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
for (const dir of ['_next/static','art','music','workers','textures']) paths.push(...await files('out/' + dir, '/' + dir));
const code = await readFile('scripts/service-worker.js', 'utf8');
await writeFile('out/service-worker.js', 'const version = ' + JSON.stringify(version) + ';\nconst assets = ' + JSON.stringify(paths) + ';\n' + code);
console.log('Offline web export prepared for ' + paths.length + ' assets.');
