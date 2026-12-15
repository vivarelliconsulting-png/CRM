// CRM server for the office network: one Node process serves the built app, the data API (core.ts) and the documents.
// Only Node built-ins: node:sqlite for data, the filesystem for documents and daily copies.
import http from 'node:http';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { dateKey } from '../src/logic.ts';
import { createApi, type Backups, type Db, type Files } from './core.ts';
import type { Mailer } from './mail.ts';
import { fetchTeamleader } from './teamleader.ts';

export { ROW_COLLECTIONS, WHOLE_COLLECTIONS, hashPassword, verifyPassword } from './core.ts';

export interface ServerOptions {
  dataDir: string;
  staticDir?: string; // built app (dist); omitted in tests
  mailer?: Mailer; // tests give a fake mailbox
}

/** node:sqlite is synchronous, but the API awaits between statements: a queue keeps each transaction to itself. */
function sqliteDb(db: DatabaseSync): Db {
  const direct: Db = {
    all: async <T,>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[])) as T[],
    get: async <T,>(sql: string, params: unknown[] = []) => db.prepare(sql).get(...(params as never[])) as T | undefined,
    run: async (sql: string, params: unknown[] = []) => void db.prepare(sql).run(...(params as never[])),
    tx: fn => fn(direct), // already inside a transaction
  };
  let queue: Promise<unknown> = Promise.resolve();
  const exclusive = <T,>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => {});
    return next;
  };
  return {
    all: (sql, params) => exclusive(() => direct.all(sql, params)),
    get: (sql, params) => exclusive(() => direct.get(sql, params)),
    run: (sql, params) => exclusive(() => direct.run(sql, params)),
    tx: fn =>
      exclusive(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const r = await fn(direct);
          db.exec('COMMIT');
          return r;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      }),
  };
}

function folderFiles(dir: string): Files {
  return {
    put: async (id, body) => fs.writeFileSync(path.join(dir, id), body),
    get: async id => (fs.existsSync(path.join(dir, id)) ? fs.readFileSync(path.join(dir, id)) : null),
    delete: async id => fs.rmSync(path.join(dir, id), { force: true }),
  };
}

function folderBackups(dir: string): Backups {
  return {
    list: async () => fs.readdirSync(dir).filter(n => n.endsWith('.json')).map(name => ({ name, size: fs.statSync(path.join(dir, name)).size })),
    get: async name => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name)) : null),
    put: async (name, body) => fs.writeFileSync(path.join(dir, name), body),
    delete: async name => fs.rmSync(path.join(dir, name), { force: true }),
  };
}

/** The key that encrypts mailbox passwords: made once, kept beside the database file rather than inside it. */
function mailKeyIn(dataDir: string) {
  const file = path.join(dataDir, 'mail.key');
  if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

export function createCrmServer({ dataDir, staticDir, mailer }: ServerOptions) {
  const filesDir = path.join(dataDir, 'files');
  const backupsDir = path.join(dataDir, 'backups');
  fs.mkdirSync(filesDir, { recursive: true });
  fs.mkdirSync(path.join(backupsDir, 'json'), { recursive: true });

  const sqlite = new DatabaseSync(path.join(dataDir, 'crm.sqlite'));
  sqlite.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS records (collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT, seq INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, by TEXT, PRIMARY KEY (collection, id));
    CREATE INDEX IF NOT EXISTS records_seq ON records (seq);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT NOT NULL, employee_id TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, type TEXT NOT NULL, size INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (at BIGINT NOT NULL, username TEXT NOT NULL, action TEXT NOT NULL, collection TEXT NOT NULL, record_id TEXT NOT NULL, label TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS audit_at ON audit (at);
  `);
  const userColumns = (sqlite.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map(c => c.name);
  if (!userColumns.includes('role')) sqlite.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'completo'");
  if (!userColumns.includes('access')) sqlite.exec("ALTER TABLE users ADD COLUMN access TEXT NOT NULL DEFAULT '[]'");

  /** Daily copy: the database (last 14 days) and any document not copied yet (documents never change). */
  function dailyCopy() {
    sqlite.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
    const target = path.join(backupsDir, `crm-${dateKey(new Date())}.sqlite`);
    if (!fs.existsSync(target)) sqlite.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    const copies = fs.readdirSync(backupsDir).filter(n => /^crm-\d{4}-\d{2}-\d{2}\.sqlite$/.test(n)).sort();
    for (const old of copies.slice(0, -14)) fs.rmSync(path.join(backupsDir, old), { force: true });
    const filesCopy = path.join(backupsDir, 'files');
    fs.mkdirSync(filesCopy, { recursive: true });
    for (const name of fs.readdirSync(filesDir)) {
      if (!fs.existsSync(path.join(filesCopy, name))) fs.copyFileSync(path.join(filesDir, name), path.join(filesCopy, name));
    }
  }

  const api = createApi({
    db: sqliteDb(sqlite),
    files: folderFiles(filesDir),
    backups: folderBackups(path.join(backupsDir, 'json')),
    maxFile: 25 * 1024 * 1024,
    maxRestore: 600 * 1024 * 1024,
    beforeRestore: dailyCopy, // keep today's state before replacing it
    mailKey: mailKeyIn(dataDir),
    mailer,
    teamleader: what => fetchTeamleader(Number(process.env.TEAMLEADER_CDP_PORT) || 9333, what),
    bandi: process.env.BANDI_URL && process.env.BANDI_KEY ? { url: process.env.BANDI_URL, key: process.env.BANDI_KEY } : undefined,
  });

  const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2',
  };
  function serveStatic(res: http.ServerResponse, url: URL) {
    const root = path.resolve(staticDir ?? '');
    let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!staticDir || (!file.startsWith(root + path.sep) && file !== root)) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: 'Non trovato.' }));
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html'); // single-page app
    res.writeHead(200, {
      'Content-Type': path.basename(file) === 'manifest.json' ? 'application/manifest+json' : (MIME[path.extname(file)] ?? 'application/octet-stream'),
      'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'"
    );
    try {
      const url = new URL(req.url ?? '/', 'http://local');
      if (!url.pathname.startsWith('/api/')) return serveStatic(res, url);
      // Node request → web Request for the API, and its Response back.
      const method = req.method ?? 'GET';
      const request = new Request(new URL(req.url ?? '/', `http://${req.headers.host ?? 'local'}`), {
        method,
        headers: Object.entries(req.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v.join(', ') : v] as [string, string]])),
        body: method === 'GET' || method === 'HEAD' ? undefined : (Readable.toWeb(req) as ReadableStream),
        duplex: 'half',
      } as RequestInit);
      const remote = req.socket.remoteAddress ?? '';
      const response = await api(request, { ip: remote, loopback: ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote) });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body as never).pipe(res);
      else res.end();
    } catch (e) {
      console.error(e);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Errore del server.' }));
    }
  });

  const runDaily = async () => {
    try {
      dailyCopy();
      await api.daily();
    } catch (e) {
      console.error('Copia giornaliera non riuscita:', e);
    }
  };
  const daily = setInterval(runDaily, 6 * 3_600_000);
  // Grant alerts go out on their day from 8:00: checked every 15 minutes.
  const alerts = setInterval(() => void api.sendAlerts().catch(e => console.error('Invio avvisi bandi non riuscito:', e)), 15 * 60_000);
  server.on('close', () => {
    clearInterval(daily);
    clearInterval(alerts);
    sqlite.close();
  });
  return { server, dailyCopy: runDaily, sendAlerts: api.sendAlerts };
}
