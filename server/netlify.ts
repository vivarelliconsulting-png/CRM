// The CRM API on Netlify: data in Netlify Database (Postgres), documents in Netlify Blobs.
import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { createApi, type Backups, type Db, type Files } from './core.ts';

type Querier = { query(text: string, params?: unknown[]): Promise<{ rows: any[] }> };
type Pool = Querier & { connect(): Promise<Querier & { release(): void }> };

// Same tables as the office SQLite (app.ts). Created here, idempotently, so a fresh site works on its first request.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS records (collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT, seq BIGINT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, "by" TEXT, PRIMARY KEY (collection, id));
  CREATE INDEX IF NOT EXISTS records_seq ON records (seq);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL, pass TEXT NOT NULL, employee_id TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, role TEXT NOT NULL DEFAULT 'completo', access TEXT NOT NULL DEFAULT '[]', created_at BIGINT NOT NULL);
  ALTER TABLE users ADD COLUMN IF NOT EXISTS access TEXT NOT NULL DEFAULT '[]';
  CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users (lower(username));
  CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires BIGINT NOT NULL);
  CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, type TEXT NOT NULL, size BIGINT NOT NULL);
  CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at BIGINT NOT NULL);
  CREATE INDEX IF NOT EXISTS login_failures_ip ON login_failures (ip, at);
  CREATE TABLE IF NOT EXISTS audit (at BIGINT NOT NULL, username TEXT NOT NULL, action TEXT NOT NULL, collection TEXT NOT NULL, record_id TEXT NOT NULL, label TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS audit_at ON audit (at);
`;
const WRITER_LOCK = 4242; // one writer at a time, so "seq" values commit in order and the change feed never skips one

/** The core's "?" placeholders become Postgres "$1, $2…". None of our SQL has a literal "?". */
const toPg = (sql: string) => {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
};

export function postgresDb(pool: Pool): Db {
  const on = (q: Querier): Db => {
    const db: Db = {
      all: async (sql, params = []) => (await q.query(toPg(sql), params)).rows,
      get: async (sql, params = []) => (await q.query(toPg(sql), params)).rows[0],
      run: async (sql, params = []) => void (await q.query(toPg(sql), params)),
      tx: fn => fn(db), // already inside a transaction
    };
    return db;
  };
  const transaction = async <T,>(fn: (db: Db) => Promise<T>): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [WRITER_LOCK]);
      const r = await fn(on(client));
      await client.query('COMMIT');
      return r;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  };
  // Schema once per function instance, under the lock so two cold starts do not create it at the same time.
  let ready: Promise<unknown> | null = null;
  const schema = () => (ready ??= transaction(async d => d.run(SCHEMA)).catch(e => ((ready = null), Promise.reject(e))));
  const base = on(pool);
  return {
    all: async (sql, params) => (await schema(), base.all(sql, params)),
    get: async (sql, params) => (await schema(), base.get(sql, params)),
    run: async (sql, params) => (await schema(), base.run(sql, params)),
    tx: async fn => (await schema(), transaction(fn)),
  };
}

function blobFiles(): Files {
  const store = getStore({ name: 'crm-files', consistency: 'strong' }); // read-after-write: a document opens right after upload
  return {
    put: async (id, body) => void (await store.set(id, body.slice().buffer as ArrayBuffer)),
    get: async id => {
      const b = await store.get(id, { type: 'arrayBuffer' });
      return b ? new Uint8Array(b) : null;
    },
    delete: id => store.delete(id),
  };
}

function blobBackups(): Backups {
  const store = getStore({ name: 'crm-backups', consistency: 'strong' });
  return {
    list: async () => {
      const { blobs } = await store.list();
      return Promise.all(blobs.map(async b => ({ name: b.key, size: Number((await store.getMetadata(b.key))?.metadata.size ?? 0) })));
    },
    get: async name => {
      const b = await store.get(name, { type: 'arrayBuffer' });
      return b ? new Uint8Array(b) : null;
    },
    put: async (name, body) => void (await store.set(name, body.slice().buffer as ArrayBuffer, { metadata: { size: body.length } })),
    delete: name => store.delete(name),
  };
}

export function netlifyApi() {
  return createApi({
    db: postgresDb(getDatabase().pool as unknown as Pool),
    files: blobFiles(),
    backups: blobBackups(),
    // Netlify Functions take at most 6 MB per request; binary uploads travel base64-encoded (about +33%).
    maxFile: 4 * 1024 * 1024,
    maxRestore: 5.5 * 1024 * 1024,
    setupKey: process.env.CRM_SETUP_KEY || undefined,
    mailKey: process.env.CRM_MAIL_KEY || undefined,
    bandi: process.env.BANDI_URL && process.env.BANDI_KEY ? { url: process.env.BANDI_URL, key: process.env.BANDI_KEY } : undefined,
  });
}
