// The CRM API, independent of where it runs: it takes a web Request and returns a Response.
// Storage comes from outside: SQLite + a folder in the office (app.ts), Postgres + Netlify Blobs on Netlify (netlify/functions/api.ts).
import { scryptSync, randomBytes, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { parseBackup, migrateDeals, migrateTasks, refreshStageColors, dateKey, type Backup, type Stage } from '../src/logic.ts';
import { campaignHtml, validEmail } from '../src/crm.ts';
import { GCAL_RE, icsEvents } from '../src/gcal.ts';
import { imapMailer, seal, unseal, type Folder, type MailAccount, type Mailer } from './mail.ts';

export const ROW_COLLECTIONS = ['deals', 'clients', 'companies', 'leads', 'timeline', 'invoices', 'tasks', 'employees', 'activities', 'projects', 'products', 'docs', 'feed', 'kb', 'messages', 'campaigns', 'stock', 'resources', 'bookings', 'flows', 'templates', 'trash', 'alerts', 'folders', 'doccats', 'bandoAlerts'];
/** Stored as one record (id "all") because order or shape matters as a whole. */
export const WHOLE_COLLECTIONS = ['stages', 'pipelines', 'rules', 'settings', 'fields', 'lists'];
/** Shared configuration: only administrators may change it. */
const ADMIN_ONLY = new Set([...WHOLE_COLLECTIONS, 'campaigns']);
/** What a "propri" user may write; employees only their own card. */
const PROPRI_WRITES = new Set(['deals', 'leads', 'clients', 'companies', 'activities', 'timeline', 'invoices', 'docs', 'tasks', 'projects', 'feed', 'messages', 'bookings', 'alerts', 'trash', 'folders', 'doccats', 'kb', 'employees', 'bandoAlerts']);
/** The fields the pages cannot do without, with their empty value: a record without them would break the app for everyone. */
const REQUIRED: Record<string, Record<string, '' | []>> = {
  deals: { title: '', items: [] }, leads: { title: '' }, clients: { name: '' }, companies: { name: '' }, employees: { name: '' },
  activities: { due: '' }, tasks: { title: '', due: '' }, projects: { name: '', deadline: '' }, products: { name: '' }, docs: { name: '' },
  invoices: { date: '', dueDate: '', items: [], payments: [] }, feed: { text: '' }, timeline: { text: '' },
};
const fits = (value: unknown, empty: '' | []) => (Array.isArray(empty) ? Array.isArray(value) && value.every(x => x && typeof x === 'object') : typeof value === 'string');
/** The required fields a record lacks (or has with the wrong type). */
const lacking = (collection: string, d: Record<string, unknown>) => Object.entries(REQUIRED[collection] ?? {}).filter(([k, empty]) => !fits(d[k], empty));
/** Where the author of a record is written: nobody signs for someone else, or rewrites what was signed. */
const AUTHOR: Record<string, string> = { feed: 'actorId', timeline: 'by' };
/** The only fields of an issued invoice that may still change (dealId only to be emptied, status only to 'annullata'). */
const ISSUED_EDITABLE = new Set(['payments', 'notes', 'dealId', 'status']);

type Role = 'admin' | 'completo' | 'propri' | 'lettura' | 'esterno';
const ROLES: Role[] = ['admin', 'completo', 'propri', 'lettura', 'esterno'];
/** What an administrator may grant to an "esterno" user, as "collection:id". */
const GRANTABLE = new Set(['deals', 'projects', 'companies', 'clients', 'folders']);
const COLLECTIONS = new Set([...ROW_COLLECTIONS, ...WHOLE_COLLECTIONS]);

const SESSION_DAYS = 30;
const MAX_JSON = 2 * 1024 * 1024;
export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const COOKIE = 'crm_session';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---- Storage the API needs --------------------------------------------------

/** SQL with "?" placeholders, written to run unchanged on SQLite and Postgres. */
export interface Db {
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<void>;
  /** One writer at a time: the change feed relies on writes committing in "seq" order. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
}

export interface Files {
  put(id: string, body: Uint8Array): Promise<void>;
  get(id: string): Promise<Uint8Array | null>;
  delete(id: string): Promise<void>;
}

/** Full backups kept by the server (same JSON as "Scarica backup"): daily, before each restore, and made by hand. */
export interface Backups {
  list(): Promise<{ name: string; size: number }[]>;
  get(name: string): Promise<Uint8Array | null>;
  put(name: string, body: Uint8Array): Promise<void>;
  delete(name: string): Promise<void>;
}
export const BACKUP_NAME_RE = /^(giornaliero|prima-del-ripristino|manuale)-[\d-]{10,19}\.json$/;
/** How many copies of each kind are kept: older ones are deleted. */
const KEEP: Record<string, number> = { giornaliero: 14, 'prima-del-ripristino': 5, manuale: 10 };
const LOG_DAYS = 365;
/** Not written to the log: they are logs themselves, or private (chat). */
const UNLOGGED = new Set(['feed', 'timeline', 'messages', 'alerts']);
/** A readable name for a record in the log. */
const labelOf = (d: Record<string, unknown> | null) =>
  String([d?.title, d?.name, d?.number, d?.subject].find(v => typeof v === 'string' && v.trim()) ?? '').slice(0, 120);

export interface ApiOptions {
  db: Db;
  files: Files;
  backups: Backups;
  maxFile: number; // upload limit per document
  maxRestore: number;
  setupKey?: string; // where there is no "server computer" (Netlify), the first administrator needs this code
  beforeRestore?: () => Promise<void> | void; // e.g. keep today's copy of the data before it is replaced
  mailKey?: string; // encrypts the mailbox passwords; kept outside the database
  mailer?: Mailer; // tests give a fake mailbox
  bandi?: { url: string; key: string }; // BandiMatch, for the grants that fit each company
  teamleader?: (what: 'projects' | 'quotes') => Promise<unknown>; // reads Teamleader Focus (office server only: needs Chrome on that computer)
}
export interface ClientInfo {
  ip: string;
  loopback: boolean; // the request comes from the server computer itself
}

// ---- Passwords and sessions -----------------------------------------------

const SCRYPT_P = 5; // with Node's N=16384, r=8: OWASP's minimum, in 16 MB of memory

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${scryptSync(password, salt, 32, { p: SCRYPT_P }).toString('base64')}$${SCRYPT_P}`;
}

/** Passwords saved before SCRYPT_P have no fourth part: they are hashed again at the next login. */
const outdated = (stored: string) => stored.split('$')[3] !== String(SCRYPT_P);
/** Checked when the username does not exist, so the answer takes as long as for one that does. */
const NO_PASSWORD = `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}$${SCRYPT_P}`;

export function verifyPassword(password: string, stored: string): boolean {
  const [, salt, hash, p = '1'] = stored.split('$');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = scryptSync(password, Buffer.from(salt, 'base64'), expected.length, { p: Number(p) });
  return timingSafeEqual(actual, expected);
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const SECURITY_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' };

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...headers } });

/** Reads a request body, refusing it as soon as it passes the limit. */
async function readBody(req: Request, limit: number): Promise<Uint8Array> {
  if (Number(req.headers.get('content-length') ?? 0) > limit) throw new HttpError(413, 'Richiesta troppo grande.');
  if (!req.body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new HttpError(413, 'Richiesta troppo grande.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
async function readJson(req: Request, limit = MAX_JSON) {
  try {
    return JSON.parse(new TextDecoder().decode(await readBody(req, limit)));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, 'JSON non valido.');
  }
}

export const validPassword = (p: unknown): p is string => typeof p === 'string' && p.length >= 12 && p.length <= 200;
export const validUsername = (u: unknown): u is string => typeof u === 'string' && /^[\w.@-]{3,40}$/.test(u);

export function createApi({ db, files, backups, maxFile, maxRestore, setupKey, beforeRestore, mailKey, mailer = imapMailer, bandi, teamleader }: ApiOptions) {
  /** One line of the activity log. */
  const audit = (who: string, action: string, collection = '', recordId = '', label = '', d: Db = db) =>
    d.run('INSERT INTO audit (at, username, action, collection, record_id, label) VALUES (?, ?, ?, ?, ?, ?)', [Date.now(), who.slice(0, 64), action, collection, recordId, label.slice(0, 200)]);
  const getMeta = async (key: string, fallback: string, d: Db = db) => (await d.get<{ value: string }>('SELECT value FROM meta WHERE key = ?', [key]))?.value ?? fallback;
  const setMeta = (key: string, value: string, d: Db = db) => d.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]);
  /** Adds one to a counter and returns the new value, in a single statement so two requests never get the same number. */
  const bump = async (key: string, d: Db = db) =>
    Number((await d.get<{ value: string }>("INSERT INTO meta (key, value) VALUES (?, '1') ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(meta.value AS INTEGER) + 1 AS TEXT) RETURNING value", [key]))!.value);
  let epochReady: Promise<void> | null = null;
  const ensureEpoch = () =>
    (epochReady ??= db.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING', ['epoch', randomUUID()]).catch(e => ((epochReady = null), Promise.reject(e))));

  // Writes go through a transaction (Db.tx), so "seq" values commit in order.
  const writeRecord = async (d: Db, collection: string, id: string, data: unknown, by: string) =>
    d.run('INSERT INTO records (collection, id, data, seq, deleted, "by") VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT (collection, id) DO UPDATE SET data = excluded.data, seq = excluded.seq, deleted = 0, "by" = excluded."by"', [
      collection, id, JSON.stringify(data), await bump('seq', d), by,
    ]);
  const deleteRecord = async (d: Db, collection: string, id: string, by: string) => {
    const exists = await d.get('SELECT 1 AS x FROM records WHERE collection = ? AND id = ? AND deleted = 0', [collection, id]);
    if (exists) await d.run('UPDATE records SET data = NULL, deleted = 1, seq = ?, "by" = ? WHERE collection = ? AND id = ?', [await bump('seq', d), by, collection, id]);
  };

  // ---- Login throttling, per 15 minutes: 10 attempts per address, 50 per username; kept in the database (Netlify runs many instances) ----
  const attempts = async (key: string) =>
    Number((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM login_failures WHERE ip = ? AND at > ?', [key, Date.now() - 15 * 60_000]))?.n ?? 0);
  /** Counts the attempt before the password is checked, so requests sent all together cannot slip past the limit. */
  const throttle = async (limits: [key: string, max: number][]) => {
    const refuse = () => new HttpError(429, 'Troppi tentativi sbagliati. Riprova fra 15 minuti.');
    for (const [key, max] of limits) if ((await attempts(key)) >= max) throw refuse();
    await db.run('DELETE FROM login_failures WHERE at < ?', [Date.now() - 15 * 60_000]);
    for (const [key] of limits) await db.run('INSERT INTO login_failures (ip, at) VALUES (?, ?)', [key, Date.now()]);
    for (const [key, max] of limits) if ((await attempts(key)) > max) throw refuse();
  };

  type User = { id: string; username: string; employee_id: string; admin: number; role: string; access: string };
  const tokenOf = (req: Request) => /(?:^|;\s*)crm_session=([A-Za-z0-9_-]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
  const userOf = async (req: Request): Promise<User | null> => {
    const token = tokenOf(req);
    if (!token) return null;
    const row = await db.get<User & { expires: number }>(
      'SELECT u.id, u.username, u.employee_id, u.admin, u.role, u.access, s.expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
      [sha256(token)],
    );
    if (!row || Number(row.expires) < Date.now()) return null;
    return row;
  };
  const sessionCookie = (req: Request, value: string, maxAge: number) =>
    `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;
  const startSession = async (req: Request, userId: string) => {
    const token = randomBytes(32).toString('base64url');
    await db.run('DELETE FROM sessions WHERE expires < ?', [Date.now()]);
    await db.run('INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)', [sha256(token), userId, Date.now() + SESSION_DAYS * 86_400_000]);
    return sessionCookie(req, token, SESSION_DAYS * 86_400);
  };
  const roleOf = (u: User): Role => (Number(u.admin) ? 'admin' : ROLES.includes(u.role as Role) ? (u.role as Role) : 'completo');
  const accessOf = (u: User): string[] => {
    try {
      const a = JSON.parse(u.access);
      return Array.isArray(a) ? a.filter(x => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  const publicUser = (u: User) => ({ id: u.id, username: u.username, employeeId: u.employee_id, admin: Boolean(Number(u.admin)), role: roleOf(u), access: accessOf(u) });
  /** Grants sent by an administrator; undefined when not sent. */
  const accessIn = (v: unknown): string[] | undefined => {
    if (v === undefined) return undefined;
    const ok = (g: unknown) => typeof g === 'string' && GRANTABLE.has(g.slice(0, g.indexOf(':'))) && ID_RE.test(g.slice(g.indexOf(':') + 1));
    if (!Array.isArray(v) || v.length > 500 || !v.every(ok)) throw new HttpError(400, 'Accessi non validi.');
    return [...new Set(v as string[])];
  };

  // ---- What a "propri" user may see: their own deals and leads, and what hangs off them ----
  type Rec = { id: string; ownerId?: string; dealId?: string; ownerType?: string; [k: string]: unknown };
  const ownership = async () => {
    const owner = new Map<string, string>(); // "deals:id" / "leads:id" → ownerId
    const rows = await db.all<{ collection: string; id: string; data: string }>("SELECT collection, id, data FROM records WHERE deleted = 0 AND collection IN ('deals', 'leads')");
    for (const r of rows) owner.set(`${r.collection}:${r.id}`, (JSON.parse(r.data) as Rec).ownerId ?? '');
    return owner;
  };
  /** The deals and leads a record belongs to, if any. */
  const parentsOf = (collection: string, d: Rec): string[] => {
    if (collection === 'activities' || collection === 'invoices') return [...(d.leadId ? [`leads:${d.leadId}`] : []), ...(d.dealId ? [`deals:${d.dealId}`] : [])];
    if ((collection === 'timeline' || collection === 'docs') && (d.ownerType === 'deal' || d.ownerType === 'lead')) return [`${d.ownerType}s:${d.ownerId}`];
    if (collection === 'feed') {
      const link = d.link as { type?: unknown; id?: unknown } | undefined;
      return link?.type === 'deal' ? [`deals:${link.id}`] : [];
    }
    return [];
  };
  const visibleTo = (emp: string, owner: Map<string, string>) => (collection: string, d: Rec) => {
    if (collection === 'deals' || collection === 'leads') return d.ownerId === emp;
    return parentsOf(collection, d).every(p => owner.get(p) === emp); // left over from a deleted deal: not theirs either
  };

  // ---- What an "esterno" user may see: only what was granted, what hangs off it, and the names it needs ----
  const OWNER_COLLECTION: Record<string, string> = { deal: 'deals', project: 'projects', company: 'companies', client: 'clients' };
  /** The record as an "esterno" user may see it, or null. Built from the whole data set, since links point both ways. */
  const externalView = (u: User, all: Record<string, unknown[]>) => {
    const granted = new Set(accessOf(u));
    const seen = new Set(granted);
    const has = (c: string, id: unknown) => seen.has(`${c}:${id}`);
    const add = (c: string, id: unknown) => typeof id === 'string' && id && seen.add(`${c}:${id}`);
    const rows = (c: string) => (all[c] ?? []) as Rec[];
    for (let n = -1; n !== seen.size; ) {
      n = seen.size;
      for (const f of rows('folders')) if (has('folders', f.parentId)) add('folders', f.id);
    }
    for (const d of rows('deals')) if (granted.has(`deals:${d.id}`)) add('clients', d.clientId), add('companies', d.companyId);
    for (const p of rows('projects')) if (granted.has(`projects:${p.id}`)) add('clients', p.clientId);
    for (const t of rows('tasks')) if (granted.has(`projects:${t.projectId}`)) add('tasks', t.id);
    for (const c of ['activities', 'invoices']) for (const x of rows(c)) if (granted.has(`deals:${x.dealId}`)) add(c, x.id);
    for (const l of rows('leads')) if (granted.has(`deals:${l.convertedDealId}`)) add('leads', l.id);
    // History and documents of granted records only, not of a contact shown just for its name.
    const owned = (d: Rec) => (d.ownerType === 'task' ? has('tasks', d.ownerId) : granted.has(`${OWNER_COLLECTION[d.ownerType ?? '']}:${d.ownerId}`));
    for (const c of ['timeline', 'docs']) for (const x of rows(c)) if (owned(x) || (c === 'docs' && has('folders', x.folderId))) add(c, x.id);
    const people = new Set<unknown>();
    for (const [c, list] of Object.entries(all)) for (const x of list as Rec[]) if (has(c, x.id)) people.add(x.ownerId).add(x.assigneeId).add(x.by);
    return (c: string, d: Rec): Rec | null => {
      if (WHOLE_COLLECTIONS.includes(c) || c === 'doccats') return d; // configuration the pages need to render
      if (c === 'employees') return d.id === u.employee_id ? d : people.has(d.id) ? { id: d.id, name: d.name } : null;
      return has(c, d.id) ? d : null;
    };
  };

  /** Chat messages: the general channel ("tutti") for everyone, direct messages only for sender and recipient. */
  const messageVisible = (emp: string, d: Rec) => d.to === 'tutti' || d.from === emp || d.to === emp;

  // ---- Brevo (email campaigns): the key stays on the server ----
  const brevo = async (key: string, pathname: string, body?: unknown) => {
    const base = process.env.BREVO_API ?? 'https://api.brevo.com/v3'; // tests point this at a fake
    let r: Response;
    try {
      r = await fetch(base + pathname, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'api-key': key, accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new HttpError(400, 'Brevo non raggiungibile: controlla la connessione a internet del server.');
    }
    const text = await r.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      /* empty or not JSON */
    }
    if (!r.ok) throw new HttpError(400, `Brevo: ${parsed.message ?? `errore ${r.status}`}`);
    return parsed;
  };

  // ---- Data snapshot used by load, backup and restore ----
  const allRecords = async () => {
    const rows = await db.all<{ collection: string; id: string; data: string }>('SELECT collection, id, data FROM records WHERE deleted = 0 ORDER BY seq');
    const out: Record<string, unknown[]> = Object.fromEntries([...COLLECTIONS].map(c => [c, []]));
    for (const r of rows) out[r.collection]?.push(JSON.parse(r.data));
    return out;
  };

  /** A backup's content as rows ready to be written: old shapes converted, missing required fields filled in. */
  function convertBackup(backup: Backup) {
    const raw = (key: string) => (backup.data[`affari.${key}`] ? JSON.parse(backup.data[`affari.${key}`]) : undefined);
    // Old browser backups use the earlier data shapes: convert once here, so clients never have to.
    const md = migrateDeals(raw('deals') ?? [], raw('clients') ?? []);
    const mt = migrateTasks(raw('tasks') ?? [], raw('employees') ?? []);
    const rows: Record<string, unknown[]> = {
      deals: md.deals, clients: md.clients, tasks: mt.tasks, employees: mt.employees,
      activities: raw('activities') ?? [], projects: raw('projects') ?? [], products: raw('products') ?? [],
      docs: raw('docs') ?? [], feed: raw('feed') ?? [], kb: raw('kb') ?? [], messages: raw('messages') ?? [], campaigns: raw('campaigns') ?? [],
      stock: raw('stock') ?? [], resources: raw('resources') ?? [], bookings: raw('bookings') ?? [], flows: raw('flows') ?? [], templates: raw('templates') ?? [], trash: raw('trash') ?? [], alerts: raw('alerts') ?? [], bandoAlerts: raw('bandoAlerts') ?? [], folders: raw('folders') ?? [], doccats: raw('doccats') ?? [],
      companies: raw('companies') ?? [], leads: raw('leads') ?? [], timeline: raw('timeline') ?? [], invoices: raw('invoices') ?? [],
    };
    const settings = raw('settings');
    if (settings) delete settings.meId; // who you are now comes from the login
    const whole: Record<string, unknown> = { stages: raw('stages') && refreshStageColors(raw('stages') as Stage[]), pipelines: raw('pipelines'), rules: raw('rules'), settings, fields: raw('fields'), lists: raw('lists') };
    for (const [c, list] of Object.entries(rows)) {
      rows[c] = (list as { id?: unknown }[])
        .filter(item => item && typeof item.id === 'string' && ID_RE.test(item.id))
        .map(item => ({ ...item, ...Object.fromEntries(lacking(c, item)) }));
    }
    return { rows: rows as Record<string, { id: string }[]>, whole, fileList: backup.files.filter(f => ID_RE.test(f.id)) };
  }

  async function restore({ rows, whole, fileList }: ReturnType<typeof convertBackup>, by: string, user: User) {
    // The person restoring keeps a matching employee: the one with the same name in the backup (moving to a new server), or their current one.
    const myEmployee = (await db.get<{ data: string }>("SELECT data FROM records WHERE collection = 'employees' AND id = ? AND deleted = 0", [user.employee_id]))?.data;
    const me = myEmployee ? (JSON.parse(myEmployee) as { id: string; name: string }) : null;
    const employees = rows.employees as { id: string; name: string }[];
    const sameName = me && employees.find(e => e.name.trim().toLowerCase() === me.name.trim().toLowerCase());
    if (me && !sameName && !employees.some(e => e.id === me.id)) employees.push(me);

    // Documents first in, last out: stopped at any point, every record still finds its document.
    for (const f of fileList) await files.put(f.id, Buffer.from(f.data, 'base64'));
    const replaced = await db.tx(async d => {
      const old = await d.all<{ id: string }>('SELECT id FROM files');
      await d.run('DELETE FROM records');
      await d.run('DELETE FROM files');
      for (const [c, list] of Object.entries(rows)) for (const item of list) await writeRecord(d, c, item.id, item, by);
      for (const [c, value] of Object.entries(whole)) if (value !== undefined) await writeRecord(d, c, 'all', { id: 'all', value }, by);
      for (const f of fileList) await d.run('INSERT INTO files (id, type, size) VALUES (?, ?, ?)', [f.id, f.type, Buffer.byteLength(f.data, 'base64')]);
      if (sameName) await d.run('UPDATE users SET employee_id = ? WHERE id = ?', [sameName.id, user.id]);
      await setMeta('epoch', randomUUID(), d); // every open browser reloads on its next poll
      return old;
    });
    const kept = new Set(fileList.map(f => f.id));
    await Promise.all(replaced.filter(f => !kept.has(f.id)).map(f => files.delete(f.id)));
  }

  /** The backup as a stream: documents are added one at a time instead of all held in memory. */
  async function backupStream(): Promise<ReadableStream<Uint8Array>> {
    const recs = await allRecords();
    const data: Record<string, string> = {};
    for (const c of ROW_COLLECTIONS) data[`affari.${c}`] = JSON.stringify(recs[c]);
    for (const c of WHOLE_COLLECTIONS) {
      const v = (recs[c][0] as { value?: unknown } | undefined)?.value;
      if (v !== undefined) data[`affari.${c}`] = JSON.stringify(v);
    }
    const list = await db.all<{ id: string; type: string }>('SELECT id, type FROM files');
    const enc = new TextEncoder();
    let i = 0;
    let first = true;
    return new ReadableStream({
      start(c) {
        c.enqueue(enc.encode(`{"app":"crm-affari","version":1,"createdAt":${Date.now()},"data":${JSON.stringify(data)},"files":[`));
      },
      async pull(c) {
        while (i < list.length) {
          const f = list[i++];
          const body = await files.get(f.id);
          if (!body) continue; // a document whose upload never completed
          c.enqueue(enc.encode(`${first ? '' : ','}${JSON.stringify({ id: f.id, type: f.type, data: Buffer.from(body).toString('base64') })}`));
          first = false;
          return;
        }
        c.enqueue(enc.encode(']}'));
        c.close();
      },
    });
  }

  // ---- Copies kept on the server ----
  const pad = (n: number) => String(n).padStart(2, '0');
  /** "2026-11-09-14-30-05" from a copy's name, so the kinds sort together by time. */
  const stamp = (name: string) => /(\d{4}-[\d-]+)\.json$/.exec(name)?.[1] ?? '';
  async function snapshot(kind: 'giornaliero' | 'prima-del-ripristino' | 'manuale'): Promise<string> {
    const n = new Date();
    const name = kind === 'giornaliero' ? `${kind}-${dateKey(n)}.json` : `${kind}-${dateKey(n)}-${pad(n.getHours())}-${pad(n.getMinutes())}-${pad(n.getSeconds())}.json`;
    // shortcut: the whole backup is held in memory once; fine up to a few hundred MB, stream it into storage if documents grow past that.
    await backups.put(name, new Uint8Array(await new Response(await backupStream()).arrayBuffer()));
    const same = (await backups.list()).map(b => b.name).filter(b => b.startsWith(`${kind}-`) && BACKUP_NAME_RE.test(b)).sort((a, b) => stamp(a).localeCompare(stamp(b)));
    for (const old of same.slice(0, -KEEP[kind])) await backups.delete(old);
    return name;
  }
  /** Every restore first keeps a copy of what it replaces, and is written to the log. */
  async function restoreSafely(backup: Backup, by: string, user: User, from: string) {
    let content: ReturnType<typeof convertBackup>;
    try {
      content = convertBackup(backup);
    } catch {
      throw new HttpError(400, 'Il contenuto del backup è danneggiato.');
    }
    await beforeRestore?.();
    const kept = await snapshot('prima-del-ripristino');
    await restore(content, by, user);
    await audit(user.username, 'ripristino', '', '', `${from}; stato precedente salvato in ${kept}`);
  }
  /** Run once a day: today's copy (if not made yet), and log lines older than a year removed. */
  async function daily() {
    if (!(await backups.list()).some(b => b.name === `giornaliero-${dateKey(new Date())}.json`)) await snapshot('giornaliero');
    await db.run('DELETE FROM audit WHERE at < ?', [Date.now() - LOG_DAYS * 86_400_000]);
  }

  // ---- Comunicazioni: each person's mailbox, and grant alerts sent on a chosen day ----
  const sealKey = () => {
    if (!mailKey) throw new HttpError(400, 'Manca la chiave che cifra le password della posta: imposta CRM_MAIL_KEY tra le variabili del server.');
    return mailKey;
  };
  const mailboxOf = async (userId: string): Promise<MailAccount | null> => {
    const sealed = await getMeta(`mail:${userId}`, '');
    return sealed ? (JSON.parse(unseal(sealKey(), sealed)) as MailAccount) : null;
  };
  /** What the mailbox said, as an answer the page can show. */
  const viaMail = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      throw e instanceof HttpError ? e : new HttpError(400, `Posta: ${(e as Error).message}`);
    }
  };
  const MAX_ATTACH = 20 * 1024 * 1024;
  /** CRM documents to attach, only those the sender may see. */
  const attachments = async (u: User, ids: unknown) => {
    if (ids === undefined) return [];
    if (!Array.isArray(ids) || ids.length > 20 || !ids.every(x => typeof x === 'string' && ID_RE.test(x))) throw new HttpError(400, 'Allegati non validi.');
    const visible = roleOf(u) === 'propri' ? visibleTo(u.employee_id, await ownership()) : null;
    const out: { name: string; type: string; content: Uint8Array }[] = [];
    let total = 0;
    for (const id of ids as string[]) {
      const rec = await db.get<{ data: string }>("SELECT data FROM records WHERE collection = 'docs' AND id = ? AND deleted = 0", [id]);
      const doc = rec ? (JSON.parse(rec.data) as Rec) : null;
      const meta = await db.get<{ type: string }>('SELECT type FROM files WHERE id = ?', [id]);
      const content = doc && meta && (!visible || visible('docs', doc)) ? await files.get(id) : null;
      if (!doc || !meta || !content) throw new HttpError(404, 'Un documento da allegare non esiste più.');
      total += content.length;
      if (total > MAX_ATTACH) throw new HttpError(400, 'Allegati troppo grandi: al massimo 20 MB in tutto.');
      out.push({ name: String(doc.name || id), type: meta.type, content });
    }
    return out;
  };
  const emails = (v: unknown, max: number) => {
    const list = Array.isArray(v) ? v.map(x => (typeof x === 'string' ? x.trim() : x)) : [];
    if (list.length > max || !list.every(validEmail)) throw new HttpError(400, `Indirizzi email non validi (al massimo ${max}).`);
    return list as string[];
  };
  const ROME = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const fill = (t: string, c: Rec) => t.replaceAll('{azienda}', String(c.name ?? ''));

  /** Grant alerts whose day has come (from 8:00 Rome time), one email per company; stops in time and continues on the next run. */
  async function sendAlerts(now = new Date(), budgetMs = 20_000) {
    const parts = Object.fromEntries(ROME.formatToParts(now).map(x => [x.type, x.value]));
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const stop = Date.now() + budgetMs;
    const rows = await db.all<{ id: string; data: string }>("SELECT id, data FROM records WHERE collection = 'bandoAlerts' AND deleted = 0");
    for (const row of rows) {
      let alert = JSON.parse(row.data) as Rec;
      const day = String(alert.sendOn ?? '');
      if (alert.status !== 'programmato' || !day || day > today || (day === today && Number(parts.hour) < 8)) continue;
      const save = async (patch: Partial<Rec>) => {
        alert = { ...alert, ...patch };
        await db.tx(d => writeRecord(d, 'bandoAlerts', row.id, alert, ''));
      };
      const sender = await db.get<User>('SELECT id, username, employee_id, admin, role, access FROM users WHERE id = ?', [String(alert.userId ?? '')]);
      let account: MailAccount | null = null;
      let docs: Awaited<ReturnType<typeof attachments>> = [];
      try {
        if (!sender || roleOf(sender) === 'esterno') throw new Error("l'utente che l'ha programmato non esiste più");
        account = await mailboxOf(sender.id);
        if (!account) throw new Error('la casella email di chi l\'ha programmato non è collegata');
        docs = await attachments(sender, alert.docIds);
      } catch (e) {
        await save({ status: 'errore', error: (e as Error).message, sentAt: Date.now() });
        continue;
      }
      const results = (Array.isArray(alert.results) ? alert.results : []) as { companyId: string; to: string; ok: boolean; error?: string }[];
      const done = new Set(results.map(r => r.companyId));
      for (const companyId of (alert.companyIds as string[] | undefined) ?? []) {
        if (done.has(companyId)) continue;
        if (Date.now() > stop) break;
        const rec = await db.get<{ data: string }>("SELECT data FROM records WHERE collection = 'companies' AND id = ? AND deleted = 0", [companyId]);
        const c = rec ? (JSON.parse(rec.data) as Rec) : null;
        const to = String(c?.email || c?.pec || '').trim();
        if (!c || !validEmail(to)) results.push({ companyId, to, ok: false, error: c ? "l'azienda non ha email né PEC" : "l'azienda non esiste più" });
        else {
          try {
            await mailer.send(account, { to: [to], cc: [], subject: fill(String(alert.subject ?? ''), c), text: fill(String(alert.body ?? ''), c), files: docs });
            results.push({ companyId, to, ok: true });
          } catch (e) {
            results.push({ companyId, to, ok: false, error: (e as Error).message });
          }
        }
        done.add(companyId);
        await save({ results }); // kept after each email: a stopped run never sends one twice
      }
      const finished = ((alert.companyIds as string[] | undefined) ?? []).every(id => done.has(id));
      if (finished) {
        await save({ status: results.some(r => r.ok) || !results.length ? 'inviato' : 'errore', sentAt: Date.now() });
        await audit(sender.username, 'avviso bando inviato', 'bandoAlerts', row.id, `${labelOf(alert)}: ${results.filter(r => r.ok).length}/${results.length}`);
      }
    }
  }

  // ---- Routes ----
  async function api(req: Request, info: ClientInfo): Promise<Response> {
    await ensureEpoch();
    const url = new URL(req.url);
    const method = req.method;
    const p = url.pathname;
    // CSRF: browsers cannot add this header to cross-site form posts, and the cookie is SameSite=Strict.
    if (method !== 'GET' && req.headers.get('x-requested-with') !== 'crm') throw new HttpError(403, 'Richiesta non consentita.');
    const ip = info.ip;
    const clientId = (req.headers.get('x-client-id') ?? '').slice(0, 64);

    if (p === '/api/setup' && method === 'GET') {
      const count = Number((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users'))!.n);
      // "local": this browser may create the first administrator; "key": it must type the installation code to do so.
      return json(200, info.loopback ? { needed: count === 0, local: true } : { needed: count === 0, local: Boolean(setupKey), key: Boolean(setupKey) });
    }
    if (p === '/api/setup' && method === 'POST') {
      const { username, password, name, key } = await readJson(req);
      // The first administrator: from the server computer itself, or (online) with the installation code.
      if (!info.loopback && !(setupKey && typeof key === 'string' && key.length === setupKey.length && timingSafeEqual(Buffer.from(key), Buffer.from(setupKey)))) {
        throw new HttpError(403, setupKey ? 'Codice di installazione sbagliato.' : 'Il primo accesso si crea dal computer che fa da server.');
      }
      if (!validUsername(username) || !validPassword(password) || typeof name !== 'string' || !name.trim()) {
        throw new HttpError(400, 'Nome utente (3-40 caratteri), nome e password (almeno 12 caratteri) sono obbligatori.');
      }
      const userId = await db.tx(async d => {
        if (Number((await d.get<{ n: number }>('SELECT COUNT(*) AS n FROM users'))!.n) > 0) throw new HttpError(409, 'Il primo accesso è già stato creato.');
        const employeeId = randomUUID().replace(/-/g, '').slice(0, 16);
        await writeRecord(d, 'employees', employeeId, { id: employeeId, name: name.trim(), role: 'Amministratore', email: '', phone: '', createdAt: Date.now() }, clientId);
        const id = randomUUID();
        await d.run("INSERT INTO users (id, username, pass, employee_id, admin, role, created_at) VALUES (?, ?, ?, ?, 1, 'admin', ?)", [id, username, hashPassword(password), employeeId, Date.now()]);
        return id;
      });
      return json(200, { ok: true }, { 'Set-Cookie': await startSession(req, userId) });
    }
    if (p === '/api/login' && method === 'POST') {
      const { username, password } = await readJson(req);
      const account = `utente:${String(username).toLowerCase().slice(0, 40)}`;
      await throttle([[ip, 10], [account, 50]]);
      const u = typeof username === 'string' ? await db.get<{ id: string; pass: string }>('SELECT id, pass FROM users WHERE lower(username) = lower(?)', [username]) : undefined;
      const correct = verifyPassword(typeof password === 'string' ? password : '', u?.pass ?? NO_PASSWORD);
      if (!u || typeof password !== 'string' || !correct) {
        await audit(typeof username === 'string' ? username : '', 'accesso fallito', '', '', `da ${ip}`);
        throw new HttpError(401, 'Nome utente o password sbagliati.');
      }
      await db.run('DELETE FROM login_failures WHERE ip IN (?, ?)', [ip, account]);
      if (outdated(u.pass)) await db.run('UPDATE users SET pass = ? WHERE id = ? AND pass = ?', [hashPassword(password), u.id, u.pass]);
      await audit(username, 'accesso', '', '', `da ${ip}`);
      return json(200, { ok: true }, { 'Set-Cookie': await startSession(req, u.id) });
    }

    const user = await userOf(req);
    if (!user) throw new HttpError(401, 'Accesso richiesto.');

    if (p === '/api/logout' && method === 'POST') {
      const token = tokenOf(req);
      if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
      return json(200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }
    if (p === '/api/me' && method === 'GET') return json(200, { ...publicUser(user), maxFile });
    if (p === '/api/me/password' && method === 'POST') {
      const { current, password } = await readJson(req);
      const row = (await db.get<{ pass: string }>('SELECT pass FROM users WHERE id = ?', [user.id]))!;
      if (typeof current !== 'string' || !verifyPassword(current, row.pass)) throw new HttpError(400, 'La password attuale non è corretta.');
      if (!validPassword(password)) throw new HttpError(400, 'La nuova password deve avere almeno 12 caratteri.');
      await db.run('UPDATE users SET pass = ? WHERE id = ?', [hashPassword(password), user.id]);
      await db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [user.id, sha256(tokenOf(req)!)]); // the other devices must log in again
      await audit(user.username, 'password cambiata');
      return json(200, { ok: true });
    }

    // Each person's own Google Calendar: the secret address stays on the server, never sent back to the browser.
    const icsOf = async (address: string) => {
      let r: Response;
      try {
        r = await fetch(address, { signal: AbortSignal.timeout(10_000) });
      } catch {
        throw new HttpError(400, 'Google Calendar non raggiungibile: riprova fra poco.');
      }
      const body = await r.text();
      if (!r.ok || !body.startsWith('BEGIN:VCALENDAR')) throw new HttpError(400, "Google non ha dato il calendario: controlla l'indirizzo segreto iCal (forse è stato reimpostato).");
      return body;
    };
    if (p === '/api/me/gcal' && method === 'PUT') {
      const { address } = await readJson(req);
      if (typeof address !== 'string' || !GCAL_RE.test(address.trim())) throw new HttpError(400, "Serve l'«Indirizzo segreto in formato iCal» di Google Calendar (inizia con https://calendar.google.com/calendar/ical/).");
      await icsOf(address.trim());
      await setMeta(`gcal:${user.id}`, address.trim());
      return json(200, { ok: true });
    }
    if (p === '/api/me/gcal' && method === 'DELETE') {
      await db.run('DELETE FROM meta WHERE key = ?', [`gcal:${user.id}`]);
      return json(200, { ok: true });
    }
    if (p === '/api/me/gcal/events' && method === 'GET') {
      const address = await getMeta(`gcal:${user.id}`, '');
      if (!address) return json(200, { connected: false, events: [] });
      const from = url.searchParams.get('from') ?? '', to = url.searchParams.get('to') ?? '';
      const span = (Date.parse(to) - Date.parse(from)) / 86_400_000;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || !(span >= 0 && span <= 62)) throw new HttpError(400, 'Periodo non valido.');
      return json(200, { connected: true, events: icsEvents(await icsOf(address), from, to) });
    }

    if (p.startsWith('/api/mail/') || p.startsWith('/api/bandi/')) {
      if (roleOf(user) === 'esterno') throw new HttpError(403, 'Il tuo accesso non comprende le comunicazioni.');
      if (p === '/api/mail/account' && method === 'GET') {
        const a = await mailboxOf(user.id);
        return json(200, { account: a && { ...a, pass: undefined } });
      }
      if (p === '/api/mail/account' && method === 'PUT') {
        const b = await readJson(req);
        const before = await mailboxOf(user.id);
        const host = (v: unknown) => typeof v === 'string' && /^(?=.*[a-z])[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v.trim()) && v.length <= 120;
        // Only mail ports: the server must not become a way to reach other services.
        if (!validEmail(b.email) || !host(b.imapHost) || !host(b.smtpHost) || ![993, 143].includes(b.imapPort) || ![465, 587].includes(b.smtpPort)) {
          throw new HttpError(400, 'Servono email, server IMAP (porta 993 o 143) e server SMTP (porta 465 o 587).');
        }
        const pass = typeof b.pass === 'string' && b.pass ? b.pass : before?.pass;
        if (!pass || pass.length > 300) throw new HttpError(400, 'Serve la password della casella (con Gmail, una «password per le app»).');
        const account: MailAccount = {
          email: b.email.trim(), name: typeof b.name === 'string' ? b.name.trim().slice(0, 80) : '', imapHost: b.imapHost.trim(), imapPort: b.imapPort,
          smtpHost: b.smtpHost.trim(), smtpPort: b.smtpPort, user: typeof b.user === 'string' && b.user.trim() ? b.user.trim().slice(0, 200) : b.email.trim(), pass,
        };
        await viaMail(() => mailer.verify(account));
        await setMeta(`mail:${user.id}`, seal(sealKey(), JSON.stringify(account)));
        await audit(user.username, 'casella email collegata', '', '', account.email);
        return json(200, { ok: true });
      }
      if (p === '/api/mail/account' && method === 'DELETE') {
        await db.run('DELETE FROM meta WHERE key = ?', [`mail:${user.id}`]);
        return json(200, { ok: true });
      }
      if (p === '/api/bandi/matches' && method === 'GET') {
        if (!bandi) throw new HttpError(400, 'BandiMatch non è collegato: imposta BANDI_URL e BANDI_KEY tra le variabili del server.');
        // Companies are known to BandiMatch by partita IVA or codice fiscale.
        const byId = new Map<string, string[]>();
        for (const c of (await allRecords()).companies as Rec[]) {
          for (const raw of [c.vat, c.taxCode]) {
            const key = String(raw ?? '').replace(/^IT/i, '').replace(/[\s.-]/g, '').toUpperCase();
            if (/^[A-Z0-9]{11,16}$/.test(key)) byId.set(key, [...(byId.get(key) ?? []), c.id]);
          }
        }
        const ids = [...byId.keys()].slice(0, 500);
        let r: Response;
        try {
          r = await fetch(`${bandi.url.replace(/\/$/, '')}/api/integrations/crm/matches`, {
            method: 'POST', headers: { Authorization: `Bearer ${bandi.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }), signal: AbortSignal.timeout(25_000),
          });
        } catch {
          throw new HttpError(400, 'BandiMatch non risponde: riprova fra poco.');
        }
        if (!r.ok) throw new HttpError(400, r.status === 401 ? 'BandiMatch ha rifiutato la chiave: controlla BANDI_KEY.' : `BandiMatch: errore ${r.status}.`);
        const { results = [] } = (await r.json()) as { results?: { ids: string[]; matches: unknown[] }[] };
        return json(200, { results: results.flatMap(x => [...new Set(x.ids.flatMap(id => byId.get(id) ?? []))].map(companyId => ({ companyId, matches: x.matches }))) });
      }
      const account = await mailboxOf(user.id);
      if (!account) throw new HttpError(404, 'Collega prima la tua casella email.');
      const box = /^\/api\/mail\/(inbox|sent)(?:\/(\d{1,10})(?:\/files\/(\d{1,3}))?)?$/.exec(p);
      if (box && method === 'GET') {
        const folder = box[1] as Folder;
        if (!box[2]) return json(200, { messages: await viaMail(() => mailer.list(account, folder, 50)) });
        if (!box[3]) {
          const m = await viaMail(() => mailer.read(account, folder, Number(box[2])));
          if (!m) throw new HttpError(404, 'Email non trovata: forse è stata spostata o eliminata.');
          return json(200, m);
        }
        const f = await viaMail(() => mailer.file(account, folder, Number(box[2]), Number(box[3])));
        if (!f) throw new HttpError(404, 'Allegato non trovato.');
        // Attachments come from strangers: always downloaded, never opened as a page of this site.
        return new Response(f.content as Uint8Array<ArrayBuffer>, {
          headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'no-store' },
        });
      }
      if (p === '/api/mail/send' && method === 'POST') {
        const b = await readJson(req);
        const to = emails(b.to, 50), cc = emails(b.cc ?? [], 50);
        if (!to.length) throw new HttpError(400, 'Manca il destinatario.');
        if (typeof b.subject !== 'string' || typeof b.text !== 'string' || b.subject.length > 300 || b.text.length > 200_000) throw new HttpError(400, 'Oggetto o testo non validi.');
        const inReplyTo = typeof b.inReplyTo === 'string' && /^<[^<>\s]{1,300}>$/.test(b.inReplyTo) ? b.inReplyTo : undefined;
        const docs = await attachments(user, b.docIds);
        await viaMail(() => mailer.send(account, { to, cc, subject: b.subject, text: b.text, inReplyTo, files: docs }));
        await audit(user.username, 'email inviata', '', '', `${b.subject.slice(0, 80)} → ${to.join(', ').slice(0, 100)}`);
        return json(200, { ok: true });
      }
    }

    if (p === '/api/data' && method === 'GET') {
      const collections = await allRecords();
      if (roleOf(user) === 'esterno') {
        const view = externalView(user, collections);
        for (const c of Object.keys(collections)) collections[c] = (collections[c] as Rec[]).map(d => view(c, d)).filter(Boolean);
      }
      if (roleOf(user) === 'propri') {
        const visible = visibleTo(user.employee_id, await ownership());
        for (const c of Object.keys(collections)) collections[c] = (collections[c] as Rec[]).filter(d => visible(c, d));
      }
      collections.messages = (collections.messages as Rec[]).filter(d => messageVisible(user.employee_id, d));
      return json(200, { seq: Number(await getMeta('seq', '0')), epoch: await getMeta('epoch', ''), collections });
    }
    if (p === '/api/changes' && method === 'GET') {
      const since = Number(url.searchParams.get('since') ?? 0) || 0;
      const external = roleOf(user) === 'esterno';
      const now = Number(await getMeta('seq', '0'));
      // Grants changed since this client last asked, while no record did: everything is sent again, once.
      const resend = external && since < Number(await getMeta(`access-seq:${user.id}`, '0'));
      const rows = await db.all<{ collection: string; id: string; data: string | null; deleted: number; seq: number; by: string }>(
        `SELECT collection, id, data, deleted, seq, "by" FROM records WHERE seq > ? ORDER BY seq${resend ? '' : ' LIMIT 5000'}`,
        [resend ? 0 : since],
      );
      // For "propri", a record they may not see arrives as a removal: a deal reassigned to a colleague disappears.
      const visible = roleOf(user) === 'propri' ? visibleTo(user.employee_id, await ownership()) : null;
      const view = external ? externalView(user, await allRecords()) : null;
      return json(200, {
        seq: Math.max(rows.length ? Number(rows[rows.length - 1].seq) : Math.max(since, 0), resend ? now : 0),
        epoch: await getMeta('epoch', ''),
        changes: rows.map(r => {
          let data = Number(r.deleted) ? null : (JSON.parse(r.data!) as Rec);
          if (data && view) data = view(r.collection, data);
          const hidden = data && ((visible && !visible(r.collection, data)) || (r.collection === 'messages' && !messageVisible(user.employee_id, data)));
          return { collection: r.collection, id: r.id, data: hidden ? null : data, by: r.by };
        }),
      });
    }
    if (p === '/api/sync' && method === 'POST') {
      if (roleOf(user) === 'esterno') throw new HttpError(403, 'Il tuo accesso è in sola lettura.');
      const { collection, upserts = [], deletes = [] } = await readJson(req);
      if (!COLLECTIONS.has(collection)) throw new HttpError(400, 'Raccolta sconosciuta.');
      if (!Array.isArray(upserts) || !Array.isArray(deletes)) throw new HttpError(400, 'Formato non valido.');
      for (const u of upserts) if (!u || typeof u !== 'object' || Array.isArray(u) || typeof u.id !== 'string' || !ID_RE.test(u.id)) throw new HttpError(400, 'Record non valido.');
      for (const d of deletes) if (typeof d !== 'string' || !ID_RE.test(d)) throw new HttpError(400, 'Identificativo non valido.');
      for (const u of upserts) {
        const missing = lacking(collection, u).map(([k]) => k);
        if (missing.length) throw new HttpError(400, `Record incompleto: mancano ${missing.join(', ')}.`);
      }
      const role = roleOf(user);
      const current = async (id: string) => {
        const r = await db.get<{ data: string }>('SELECT data FROM records WHERE collection = ? AND id = ? AND deleted = 0', [collection, id]);
        return r ? (JSON.parse(r.data) as Rec) : null;
      };
      if (collection === 'messages') {
        // Everyone may chat, read-only users too, but only as themselves and only with their own messages.
        const own = async (id: string) => {
          const r = await current(id);
          return !r || r.from === user.employee_id;
        };
        for (const u of upserts as Rec[]) {
          if (u.from !== user.employee_id || !(await own(u.id)) || typeof u.text !== 'string' || typeof u.to !== 'string') throw new HttpError(403, 'Puoi scrivere solo messaggi tuoi.');
        }
        for (const id of deletes as string[]) if (!(await own(id))) throw new HttpError(403, 'Puoi eliminare solo i tuoi messaggi.');
      } else if (role === 'lettura') throw new HttpError(403, 'Il tuo accesso è in sola lettura.');
      const author = AUTHOR[collection];
      if (author) {
        for (const u of upserts as Rec[]) {
          const before = await current(u.id);
          if (before ? JSON.stringify(before) !== JSON.stringify(u) : u[author] !== user.employee_id) throw new HttpError(403, 'Puoi scrivere solo a nome tuo.');
        }
      }
      if (collection === 'bandoAlerts') {
        // Each alert goes out from its author's mailbox: nobody schedules one for someone else, and only the server marks it sent.
        for (const u of upserts as Rec[]) {
          const before = await current(u.id);
          const same = (k: string) => JSON.stringify(u[k] ?? null) === JSON.stringify(before?.[k] ?? null);
          if (u.userId !== user.id || u.ownerId !== user.employee_id || (before && (before.userId !== user.id || before.status !== 'programmato')) || u.status !== 'programmato' || !same('results')) {
            throw new HttpError(403, 'Puoi programmare e cambiare solo i tuoi avvisi non ancora inviati.');
          }
        }
        for (const id of deletes as string[]) {
          const before = await current(id);
          if (before && before.userId !== user.id && role !== 'admin') throw new HttpError(403, 'Puoi eliminare solo i tuoi avvisi.');
        }
      }
      if (ADMIN_ONLY.has(collection) && role !== 'admin') throw new HttpError(403, 'Solo un amministratore può cambiare pipeline, regole, campi, elenchi e impostazioni.');
      if (role === 'propri') {
        const owner = await ownership();
        const emp = user.employee_id;
        if (!PROPRI_WRITES.has(collection)) throw new HttpError(403, 'Il tuo accesso non permette di modificare questa sezione.');
        const contact = collection === 'clients' || collection === 'companies';
        // A record may be written only if it stays theirs and, when it hangs off a deal or lead, that one is theirs (or not saved yet).
        const mine = (d: Rec) => {
          if (collection === 'deals' || collection === 'leads') return d.ownerId === emp;
          if (collection === 'employees') return d.id === emp;
          if (collection === 'invoices' && !d.dealId) return false;
          if (collection === 'feed') return true;
          return parentsOf(collection, d).every(p => !owner.has(p) || owner.get(p) === emp);
        };
        for (const u of upserts as Rec[]) {
          const before = await current(u.id);
          // Deleting one's own deal leaves its invoices in place, without the link.
          const unlinked = collection === 'invoices' && before?.dealId && !u.dealId;
          if ((!unlinked && !mine(u)) || (before && !mine(before))) throw new HttpError(403, 'Puoi modificare solo gli affari e i lead di cui sei responsabile, e ciò che è collegato a loro.');
          if (contact && before && before.ownerId !== emp && (u.ownerId ?? '') !== (before.ownerId ?? '')) throw new HttpError(403, "Non puoi cambiare il responsabile di un contatto o di un'azienda non tua.");
        }
        for (const id of deletes as string[]) {
          const before = await current(id);
          if (before && contact && before.ownerId !== emp) throw new HttpError(403, 'Puoi eliminare solo i contatti e le aziende di cui sei responsabile.');
          if (before && collection === 'employees') throw new HttpError(403, 'Il tuo accesso non permette di eliminare dipendenti.');
          if (before && !mine(before)) throw new HttpError(403, 'Puoi eliminare solo gli affari e i lead di cui sei responsabile.');
        }
      }
      const log = !UNLOGGED.has(collection);
      await db.tx(async d => {
        const before = async (id: string) => (await d.get<{ data: string }>('SELECT data FROM records WHERE collection = ? AND id = ? AND deleted = 0', [collection, id]))?.data;
        for (const u of upserts as Rec[]) {
          const old = log ? await before(u.id) : undefined;
          if (collection === 'invoices' && old) {
            const o = JSON.parse(old) as Rec;
            const changed = [...new Set([...Object.keys(o), ...Object.keys(u)])].filter(k => JSON.stringify(o[k]) !== JSON.stringify(u[k]));
            const allowed = (k: string) => ISSUED_EDITABLE.has(k) && (k !== 'dealId' || !u.dealId) && (k !== 'status' || u.status === 'annullata');
            if (o.status !== 'bozza' && !changed.every(allowed)) throw new HttpError(403, "Una fattura emessa non si modifica: annullala e creane un'altra.");
          }
          await writeRecord(d, collection, u.id, u, clientId);
          if (log && old !== JSON.stringify(u)) await audit(user.username, old ? 'modifica' : 'crea', collection, u.id, labelOf(u), d);
        }
        for (const x of deletes) {
          const old = log ? await before(x) : undefined;
          if (collection === 'invoices' && old && JSON.parse(old).status !== 'bozza') throw new HttpError(403, 'Una fattura emessa non si elimina: puoi solo annullarla.');
          await deleteRecord(d, collection, x, clientId);
          if (old) await audit(user.username, 'elimina', collection, x, labelOf(JSON.parse(old)), d);
        }
      });
      return json(200, { seq: Number(await getMeta('seq', '0')) });
    }
    if ((p === '/api/quote-number' || p === '/api/invoice-number') && method === 'POST') {
      // Numbers come from the server so two people never issue the same one.
      if (roleOf(user) === 'lettura' || roleOf(user) === 'esterno') throw new HttpError(403, 'Il tuo accesso è in sola lettura.');
      const kind = p === '/api/quote-number' ? 'quote' : 'invoice';
      const year = new Date().getFullYear();
      const n = await bump(`${kind}-${year}`);
      // Quotes "2026-001", invoices "1/2026" as usual in Italy.
      return json(200, { number: kind === 'quote' ? `${year}-${String(n).padStart(3, '0')}` : `${n}/${year}` });
    }

    const fileMatch = /^\/api\/files\/([A-Za-z0-9_-]{1,64})$/.exec(p);
    if (fileMatch) {
      const id = fileMatch[1];
      if ((method === 'PUT' || method === 'DELETE') && (roleOf(user) === 'lettura' || roleOf(user) === 'esterno')) throw new HttpError(403, 'Il tuo accesso è in sola lettura.');
      // A file and its "docs" record share the id: "propri" users reach only the files of documents they may see.
      const doc = await db.get<{ data: string }>("SELECT data FROM records WHERE collection = 'docs' AND id = ? AND deleted = 0", [id]);
      const docData = doc ? (JSON.parse(doc.data) as Rec) : null;
      if (roleOf(user) === 'propri' && (docData ? !visibleTo(user.employee_id, await ownership())('docs', docData) : method !== 'PUT')) throw new HttpError(404, 'File non trovato.');
      if (roleOf(user) === 'esterno' && !(docData && externalView(user, await allRecords())('docs', docData))) throw new HttpError(404, 'File non trovato.');
      if (method === 'PUT') {
        // Documents never change: a new version is a new document.
        if (await db.get('SELECT 1 AS x FROM files WHERE id = ?', [id])) throw new HttpError(409, 'Esiste già un documento con questo identificativo.');
        const body = await readBody(req, maxFile);
        const type = (req.headers.get('content-type') ?? 'application/octet-stream').slice(0, 120);
        await files.put(id, body);
        await db.run('INSERT INTO files (id, type, size) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET type = excluded.type, size = excluded.size', [id, type, body.length]);
        return json(200, { ok: true });
      }
      if (method === 'DELETE') {
        await files.delete(id);
        await db.run('DELETE FROM files WHERE id = ?', [id]);
        await audit(user.username, 'file eliminato', 'docs', id, labelOf(docData));
        return json(200, { ok: true });
      }
      if (method === 'GET') {
        const meta = await db.get<{ type: string }>('SELECT type FROM files WHERE id = ?', [id]);
        const body = meta && (await files.get(id));
        if (!meta || !body) throw new HttpError(404, 'File non trovato.');
        // Files uploaded by colleagues must not run as pages of this site: active types download, the rest is sandboxed.
        const active = /html|svg|xml|javascript/i.test(meta.type);
        const name = (url.searchParams.get('name') ?? id).replace(/[\r\n"]/g, '');
        return new Response(body as Uint8Array<ArrayBuffer>, {
          headers: {
            ...SECURITY_HEADERS,
            'Content-Type': active ? 'application/octet-stream' : meta.type,
            'Content-Disposition': `${active || url.searchParams.has('download') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`,
            'Content-Security-Policy': 'sandbox',
            'Cache-Control': 'private, max-age=0',
          },
        });
      }
    }

    // ---- Administration ----
    if (p.startsWith('/api/admin/') && !Number(user.admin)) throw new HttpError(403, 'Serve un account amministratore.');
    if (p === '/api/admin/users' && method === 'GET') {
      return json(200, (await db.all<User>('SELECT id, username, employee_id, admin, role, access FROM users ORDER BY username')).map(publicUser));
    }
    if (p === '/api/admin/users' && method === 'POST') {
      const body = await readJson(req);
      const { username, password, employeeId } = body;
      const role: Role = ROLES.includes(body.role) ? body.role : body.admin ? 'admin' : 'completo';
      const access = accessIn(body.access) ?? [];
      if (!validUsername(username) || !validPassword(password) || typeof employeeId !== 'string' || !ID_RE.test(employeeId)) {
        throw new HttpError(400, 'Nome utente (3-40 caratteri, senza spazi), dipendente e password (almeno 12 caratteri) sono obbligatori.');
      }
      if (await db.get('SELECT 1 AS x FROM users WHERE lower(username) = lower(?)', [username])) throw new HttpError(409, 'Esiste già un utente con questo nome.');
      try {
        await db.run('INSERT INTO users (id, username, pass, employee_id, admin, role, access, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
          randomUUID(), username, hashPassword(password), employeeId, role === 'admin' ? 1 : 0, role, JSON.stringify(access), Date.now(),
        ]);
      } catch {
        throw new HttpError(409, 'Esiste già un utente con questo nome.');
      }
      await audit(user.username, 'utente creato', 'users', '', `${username} (${role}${access.length ? `, ${access.length} accessi` : ''})`);
      return json(200, { ok: true });
    }
    // Checked again inside the transaction: two administrators removing each other at once must not leave none.
    const stillAdmin = async (d: Db) => {
      if (!Number((await d.get<{ admin: number }>('SELECT admin FROM users WHERE id = ?', [user.id]))?.admin)) throw new HttpError(403, 'Serve un account amministratore.');
    };
    const userMatch = /^\/api\/admin\/users\/([\w-]{1,64})$/.exec(p);
    if (userMatch && method === 'PATCH') {
      const body = await readJson(req);
      const { password } = body;
      const role: Role | undefined = ROLES.includes(body.role) ? body.role : body.admin === undefined ? undefined : body.admin ? 'admin' : 'completo';
      const access = accessIn(body.access);
      if (password !== undefined && !validPassword(password)) throw new HttpError(400, 'La password deve avere almeno 12 caratteri.');
      if (userMatch[1] === user.id && role !== undefined && role !== 'admin') throw new HttpError(400, 'Non puoi togliere a te stesso i permessi di amministratore.');
      const pass = password === undefined ? null : hashPassword(password);
      await db.tx(async d => {
        await stillAdmin(d);
        if (pass) {
          await d.run('UPDATE users SET pass = ? WHERE id = ?', [pass, userMatch[1]]);
          await d.run('DELETE FROM sessions WHERE user_id = ?', [userMatch[1]]); // a reset logs that person out everywhere
        }
        if (role !== undefined) await d.run('UPDATE users SET admin = ?, role = ? WHERE id = ?', [role === 'admin' ? 1 : 0, role, userMatch[1]]);
        if (access !== undefined) await d.run('UPDATE users SET access = ? WHERE id = ?', [JSON.stringify(access), userMatch[1]]);
        // What an "esterno" user sees changed while no record did: their change feed sends everything again.
        if (role !== undefined || access !== undefined) await setMeta(`access-seq:${userMatch[1]}`, String(await bump('seq', d)), d);
        const who = (await d.get<{ username: string }>('SELECT username FROM users WHERE id = ?', [userMatch[1]]))?.username ?? userMatch[1];
        await audit(user.username, 'utente modificato', 'users', '', [who, pass && 'nuova password', role, access && `accessi: ${access.length}`].filter(Boolean).join(', '), d);
      });
      return json(200, { ok: true });
    }
    if (userMatch && method === 'DELETE') {
      if (userMatch[1] === user.id) throw new HttpError(400, 'Non puoi eliminare il tuo account.');
      await db.tx(async d => {
        await stillAdmin(d);
        const who = (await d.get<{ username: string }>('SELECT username FROM users WHERE id = ?', [userMatch[1]]))?.username ?? userMatch[1];
        await d.run('DELETE FROM sessions WHERE user_id = ?', [userMatch[1]]);
        await d.run('DELETE FROM users WHERE id = ?', [userMatch[1]]);
        await d.run('DELETE FROM meta WHERE key = ?', [`gcal:${userMatch[1]}`]);
        await d.run('DELETE FROM meta WHERE key = ?', [`mail:${userMatch[1]}`]);
        await audit(user.username, 'utente eliminato', 'users', '', who, d);
      });
      return json(200, { ok: true });
    }
    if (p === '/api/admin/marketing' && method === 'GET') {
      const key = await getMeta('brevo-key', '');
      if (!key) return json(200, { configured: false, senders: [] });
      const { senders = [] } = await brevo(key, '/senders');
      return json(200, { configured: true, senders: senders.filter((x: any) => x.active).map((x: any) => ({ name: x.name, email: x.email })) });
    }
    if (p === '/api/admin/marketing/key' && method === 'POST') {
      const { key } = await readJson(req);
      if (typeof key !== 'string' || key.length > 200) throw new HttpError(400, 'Chiave non valida.');
      if (key.trim()) await brevo(key.trim(), '/account'); // refuse a wrong key now, not at the first campaign
      await setMeta('brevo-key', key.trim());
      return json(200, { ok: true });
    }
    if (p === '/api/admin/marketing/send' && method === 'POST') {
      const key = await getMeta('brevo-key', '');
      if (!key) throw new HttpError(400, 'Collega prima Brevo con la chiave API.');
      const { name, subject, text, sender, recipients } = await readJson(req);
      const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max;
      if (!str(name, 200) || !str(subject, 200) || !str(text, 50_000) || !str(sender?.name, 100) || !validEmail(sender?.email)) {
        throw new HttpError(400, 'Nome, oggetto, testo e mittente sono obbligatori.');
      }
      const emails = [...new Set((Array.isArray(recipients) ? recipients : []).filter(validEmail).map((e: string) => e.toLowerCase()))];
      if (!emails.length || emails.length > 5000) throw new HttpError(400, 'Servono da 1 a 5000 destinatari con un indirizzo email valido.');
      // A new Brevo list per campaign: Brevo then skips anyone who unsubscribed and keeps the statistics.
      const folders = (await brevo(key, '/contacts/folders?limit=1&offset=0')).folders ?? [];
      const folderId = folders[0]?.id ?? (await brevo(key, '/contacts/folders', { name: 'CRM' })).id;
      const list = await brevo(key, '/contacts/lists', { name: `${name.trim()} (${dateKey(new Date())})`, folderId });
      for (let i = 0; i < emails.length; i += 10) {
        await Promise.all(emails.slice(i, i + 10).map(email => brevo(key, '/contacts', { email, listIds: [list.id], updateEnabled: true })));
      }
      const campaign = await brevo(key, '/emailCampaigns', {
        name: name.trim(), subject: subject.trim(), sender: { name: sender.name.trim(), email: sender.email.trim() },
        htmlContent: campaignHtml(text), recipients: { listIds: [list.id] },
      });
      await brevo(key, `/emailCampaigns/${campaign.id}/sendNow`, {});
      const id = randomUUID().replace(/-/g, '').slice(0, 16);
      // 'server', not this tab's id, or this tab would skip it as its own echo
      await db.tx(d => writeRecord(d, 'campaigns', id, { id, name: name.trim(), subject: subject.trim(), sentAt: Date.now(), by: user.employee_id, recipients: emails.length, brevoId: campaign.id }, 'server'));
      return json(200, { ok: true, recipients: emails.length });
    }
    if (p === '/api/admin/backup' && method === 'GET') {
      await audit(user.username, 'backup scaricato');
      return new Response(await backupStream(), {
        headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="crm-backup-${dateKey(new Date())}.json"`, 'Cache-Control': 'no-store' },
      });
    }
    if (p === '/api/admin/restore' && method === 'POST') {
      let backup: Backup;
      try {
        backup = parseBackup(new TextDecoder().decode(await readBody(req, maxRestore)));
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(400, (e as Error).message);
      }
      await restoreSafely(backup, clientId, user, 'da un file caricato');
      return json(200, { ok: true });
    }
    if (p === '/api/admin/log' && method === 'GET') {
      const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
      const q = `%${(url.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 100)}%`;
      const rows = await db.all<{ at: number; username: string; action: string; collection: string; record_id: string; label: string }>(
        `SELECT at, username, action, collection, record_id, label FROM audit WHERE at < ?
         AND (lower(username) LIKE ? OR lower(action) LIKE ? OR lower(collection) LIKE ? OR lower(label) LIKE ?) ORDER BY at DESC LIMIT 200`,
        [before, q, q, q, q],
      );
      return json(200, rows.map(r => ({ at: Number(r.at), user: r.username, action: r.action, collection: r.collection, id: r.record_id, label: r.label })));
    }
    if (p === '/api/admin/teamleader' && method === 'POST') {
      if (!teamleader) throw new HttpError(400, 'Su questa versione del CRM Teamleader si importa da file: scegli «Carica file».');
      const { what } = await readJson(req);
      try {
        return json(200, await teamleader(what === 'quotes' ? 'quotes' : 'projects'));
      } catch (e) {
        throw new HttpError(400, (e as Error).message);
      }
    }
    if (p === '/api/admin/backups' && method === 'GET') {
      return json(200, (await backups.list()).filter(b => BACKUP_NAME_RE.test(b.name)).sort((a, b) => stamp(b.name).localeCompare(stamp(a.name))));
    }
    if (p === '/api/admin/backups' && method === 'POST') {
      const name = await snapshot('manuale');
      await audit(user.username, 'copia creata', '', '', name);
      return json(200, { name });
    }
    const copyMatch = /^\/api\/admin\/backups\/([\w.-]{1,80})(\/restore)?$/.exec(p);
    if (copyMatch && BACKUP_NAME_RE.test(copyMatch[1])) {
      const name = copyMatch[1];
      if (!copyMatch[2] && method === 'GET') {
        const body = await backups.get(name);
        if (!body) throw new HttpError(404, 'Copia non trovata.');
        await audit(user.username, 'backup scaricato', '', '', name);
        return new Response(body as Uint8Array<ArrayBuffer>, {
          headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="crm-${name}"`, 'Cache-Control': 'no-store' },
        });
      }
      if (copyMatch[2] && method === 'POST') {
        const body = await backups.get(name);
        if (!body) throw new HttpError(404, 'Copia non trovata.');
        await restoreSafely(parseBackup(new TextDecoder().decode(body)), clientId, user, `dalla copia ${name}`);
        return json(200, { ok: true });
      }
    }
    throw new HttpError(404, 'Indirizzo sconosciuto.');
  }

  /** The API entry point: any error becomes a JSON answer with an Italian message. */
  const handler = async (req: Request, info: ClientInfo): Promise<Response> => {
    try {
      return await api(req, info);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      return json(status, { error: e instanceof HttpError ? e.message : 'Errore del server.' });
    }
  };
  return Object.assign(handler, { daily, sendAlerts });
}
