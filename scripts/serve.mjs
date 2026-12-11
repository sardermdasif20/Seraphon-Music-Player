import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import web from './web.cjs';

const root = fileURLToPath(new URL('../out/', import.meta.url));
const host = process.env.SERAPHON_HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const handler = await web.createWebHandler(root).catch(() => {
  console.error('Web export is missing. Run npm run build first.');
  process.exit(1);
});

createServer(handler).listen(port, host, () => console.log('Seraphon is ready at http://' + host + ':' + port));
