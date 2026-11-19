// Starts the CRM for the office network:  npm start  (after  npm run build)
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCrmServer } from './app.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT ?? 3100);
const dataDir = path.resolve(process.env.CRM_DATA ?? path.join(root, 'data'));

const { server, dailyCopy } = createCrmServer({ dataDir, staticDir: path.join(root, 'dist') });
dailyCopy();
server.listen(port, '0.0.0.0', () => {
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal)
    .map(i => `http://${i!.address}:${port}`);
  console.log(`CRM avviato. Dati in: ${dataDir}`);
  console.log(`Su questo computer: http://localhost:${port}`);
  if (lan.length) console.log(`Dagli altri computer dell'ufficio: ${lan.join('  oppure  ')}`);
});
