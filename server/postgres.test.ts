// The API on Postgres, as on Netlify: the same core, the Postgres adapter, a local in-memory Postgres.
import assert from 'node:assert/strict';
import pg from 'pg';
import { NetlifyDB } from '@netlify/database-dev';
import { createApi, type Backups, type Files } from './core.ts';
import { postgresDb } from './netlify.ts';

const server = new NetlifyDB({ logger: () => {} });
const pool = new pg.Pool({ connectionString: await server.start(), max: 4 });
const stored = new Map<string, Uint8Array>();
const files: Files = {
  put: async (id, b) => void stored.set(id, b),
  get: async id => stored.get(id) ?? null,
  delete: async id => void stored.delete(id),
};
const copies = new Map<string, Uint8Array>();
const backups: Backups = {
  list: async () => [...copies].map(([name, b]) => ({ name, size: b.length })),
  get: async name => copies.get(name) ?? null,
  put: async (name, b) => void copies.set(name, b),
  delete: async name => void copies.delete(name),
};
const api = createApi({ db: postgresDb(pool), files, backups, maxFile: 1024, maxRestore: 1024 * 1024, setupKey: 'codice-segreto' });

type Opts = { method?: string; body?: unknown; raw?: BodyInit; cookie?: string; client?: string; ip?: string };
async function call(p: string, o: Opts = {}) {
  const headers: Record<string, string> = { 'X-Requested-With': 'crm' };
  if (o.cookie) headers.Cookie = o.cookie;
  if (o.client) headers['X-Client-Id'] = o.client;
  const res = await api(
    new Request(`https://crm.example${p}`, { method: o.method ?? 'GET', headers, body: o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined) }),
    { ip: o.ip ?? '1.2.3.4', loopback: false },
  );
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, cookie: res.headers.get('set-cookie') ?? '' };
}

try {
  // Online first run: only with the installation code; the cookie is Secure on https.
  assert.deepEqual((await call('/api/setup')).json, { needed: true, local: true, key: true });
  assert.equal((await call('/api/setup', { method: 'POST', body: { username: 'admin', password: 'password-lunga', name: 'Luca', key: 'sbagliato' } })).status, 403);
  const setup = await call('/api/setup', { method: 'POST', body: { username: 'Admin', password: 'password-lunga', name: 'Luca', key: 'codice-segreto' } });
  assert.equal(setup.status, 200);
  assert.match(setup.cookie, /^crm_session=[\w-]+;.*; Secure$/);
  const admin = setup.cookie.split(';')[0];
  assert.equal((await call('/api/setup', { method: 'POST', body: { username: 'secondo', password: 'password-lunga', name: 'X', key: 'codice-segreto' } })).status, 409);

  // Login is case-insensitive on the username; failures are counted in the database.
  assert.equal((await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'password-lunga' } })).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await call('/api/login', { method: 'POST', ip: '9.9.9.9', body: { username: 'admin', password: 'no' } })).status, 401);
  assert.equal((await call('/api/login', { method: 'POST', ip: '9.9.9.9', body: { username: 'admin', password: 'password-lunga' } })).status, 429);

  // Attempts sent all together, or from many addresses on one username, do not slip past the limit.
  const wrong = (ip: string) => call('/api/login', { method: 'POST', ip, body: { username: 'nessuno', password: 'no' } });
  const burst = await Promise.all(Array.from({ length: 40 }, () => wrong('8.8.8.8')));
  assert.ok(burst.filter(r => r.status === 401).length <= 10);
  const spread = await Promise.all(Array.from({ length: 60 }, (_, i) => wrong(`7.7.7.${i}`)));
  assert.ok(spread.some(r => r.status === 429));
  // A database error on the very first request does not block the instance.
  let broken = true;
  const pgDb = postgresDb(pool);
  const flaky = createApi({ db: { ...pgDb, run: async (sql, p) => { if (broken) { broken = false; throw new Error('prova'); } return pgDb.run(sql, p); } }, files, backups, maxFile: 1, maxRestore: 1 });
  const setupOn = async () => (await flaky(new Request('https://crm.example/api/setup'), { ip: '1.2.3.4', loopback: false })).status;
  assert.deepEqual([await setupOn(), await setupOn()], [500, 200]);

  // Two administrators removing each other at once: the one demoted just before the change is written is refused.
  const { id: adminId } = (await call('/api/me', { cookie: admin })).json;
  const demotedMeanwhile = createApi({ db: { ...pgDb, tx: async fn => { await pgDb.run('UPDATE users SET admin = 0 WHERE id = ?', [adminId]); return pgDb.tx(fn); } }, files, backups, maxFile: 1, maxRestore: 1 });
  for (const method of ['PATCH', 'DELETE']) {
    const req = new Request('https://crm.example/api/admin/users/altro-admin', { method, headers: { 'X-Requested-With': 'crm', Cookie: admin }, body: method === 'PATCH' ? '{"role":"completo"}' : undefined });
    assert.equal((await demotedMeanwhile(req, { ip: '1.2.3.4', loopback: false })).status, 403);
    await pgDb.run('UPDATE users SET admin = 1 WHERE id = ?', [adminId]);
  }

  const me = (await call('/api/me', { cookie: admin })).json;
  assert.equal(me.admin, true);
  assert.equal(me.maxFile, 1024);
  const data0 = (await call('/api/data', { cookie: admin })).json;
  assert.equal(typeof data0.seq, 'number'); // BIGINT comes back from Postgres as text: the API must turn it into a number
  assert.equal(data0.collections.employees[0].name, 'Luca');

  // Sync and the change feed, with deletes as tombstones.
  const deal = { id: 'd1', title: 'Sito', amount: 1500, ownerId: '', stageId: 'nuovo', createdAt: 1, outcome: 'aperto', items: [] };
  assert.equal((await call('/api/sync', { method: 'POST', cookie: admin, client: 'tabA', body: { collection: 'deals', upserts: [deal, { ...deal, id: 'd2' }] } })).status, 200);
  assert.equal((await call('/api/sync', { method: 'POST', cookie: admin, client: 'tabA', body: { collection: 'deals', deletes: ['d2', 'mai-esistito'] } })).status, 200);
  const ch = (await call(`/api/changes?since=${data0.seq}`, { cookie: admin })).json;
  assert.deepEqual(ch.changes.map((c: any) => [c.id, c.data?.title ?? null, c.by]), [['d1', 'Sito', 'tabA'], ['d2', null, 'tabA']]);
  assert.equal(ch.seq, data0.seq + 3);
  assert.deepEqual((await call(`/api/changes?since=${ch.seq}`, { cookie: admin })).json.changes, []);

  // Numbers never repeat, also when asked at the same time.
  const nums = await Promise.all([1, 2, 3, 4, 5].map(() => call('/api/quote-number', { method: 'POST', cookie: admin })));
  assert.equal(new Set(nums.map(n => n.json.number)).size, 5);
  // Concurrent writers: every change shows up once, in seq order.
  await Promise.all([1, 2, 3, 4, 5, 6].map(i => call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'tasks', upserts: [{ id: `t${i}`, title: `T${i}`, due: '' }] } })));
  const tasks = (await call(`/api/changes?since=${ch.seq}`, { cookie: admin })).json.changes.filter((c: any) => c.collection === 'tasks');
  assert.equal(tasks.length, 6);

  // Documents: stored, read back with their type, limited in size.
  assert.equal((await call('/api/files/f1', { method: 'PUT', cookie: admin, raw: new Blob(['ciao'], { type: 'text/plain' }) })).status, 200);
  const file = await api(new Request('https://crm.example/api/files/f1', { headers: { Cookie: admin } }), { ip: '1.2.3.4', loopback: false });
  assert.equal(await file.text(), 'ciao');
  assert.match(file.headers.get('content-type') ?? '', /^text\/plain/);
  assert.equal((await call('/api/files/f2', { method: 'PUT', cookie: admin, raw: new Blob([new Uint8Array(2048)]) })).status, 413);

  // Users: duplicates refused whatever the case; a read-only colleague cannot write.
  assert.equal((await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'sara', password: 'password-sara', employeeId: 'e2', role: 'lettura' } })).status, 200);
  assert.equal((await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'SARA', password: 'password-sara', employeeId: 'e3' } })).status, 409);
  const sara = (await call('/api/login', { method: 'POST', body: { username: 'sara', password: 'password-sara' } })).cookie.split(';')[0];
  assert.equal((await call('/api/sync', { method: 'POST', cookie: sara, body: { collection: 'deals', upserts: [deal] } })).status, 403);

  // Backup and restore round trip; the restoring admin is matched to the employee with the same name in the backup.
  const backupText = await (await api(new Request('https://crm.example/api/admin/backup', { headers: { Cookie: admin } }), { ip: '1.2.3.4', loopback: false })).text();
  const backup = JSON.parse(backupText);
  assert.equal(backup.files[0].id, 'f1');
  backup.data['affari.employees'] = JSON.stringify([{ id: 'vecchio', name: 'luca', role: '', email: '', phone: '', createdAt: 0 }]);
  backup.data['affari.deals'] = JSON.stringify([{ ...deal, title: 'Dal backup' }]);
  assert.equal((await call('/api/admin/restore', { method: 'POST', cookie: admin, body: backup })).status, 200);
  const after = (await call('/api/data', { cookie: admin })).json;
  assert.equal(after.collections.deals[0].title, 'Dal backup');
  assert.equal((await call('/api/me', { cookie: admin })).json.employeeId, 'vecchio');
  assert.notEqual(after.epoch, data0.epoch);
  assert.equal(stored.get('f1') && new TextDecoder().decode(stored.get('f1')), 'ciao');

  // Every restore keeps a copy of what it replaced; that copy can be restored back from the server.
  const kept = [...copies.keys()].find(n => n.startsWith('prima-del-ripristino-'))!;
  assert.ok(kept, 'a copy was taken before restoring');
  assert.equal(JSON.parse(new TextDecoder().decode(copies.get(kept))).data['affari.deals'].includes('Dal backup'), false);
  assert.equal((await call(`/api/admin/backups/${kept}/restore`, { method: 'POST', cookie: admin })).status, 200);
  assert.notEqual((await call('/api/data', { cookie: admin })).json.collections.deals[0].title, 'Dal backup');
  assert.equal((await call('/api/admin/backups/..%2Fsecret.json/restore', { method: 'POST', cookie: admin })).status, 404);
  assert.equal((await call('/api/admin/backups', { cookie: sara })).status, 403);

  // A restore that fails while writing documents leaves data and documents as they were.
  const put = files.put;
  files.put = async () => { throw new Error('prova'); };
  assert.equal((await call('/api/admin/restore', { method: 'POST', cookie: admin, body: backup })).status, 500);
  files.put = put;
  assert.equal(new TextDecoder().decode(stored.get('f1')), 'ciao');
  assert.notEqual((await call('/api/data', { cookie: admin })).json.collections.deals[0].title, 'Dal backup');
  // Incomplete records in a backup are completed; content that is not a list is refused.
  const withData = (data: object) => ({ ...backup, data: { ...backup.data, ...data } });
  assert.equal((await call('/api/admin/restore', { method: 'POST', cookie: admin, body: withData({ 'affari.clients': '{}' }) })).status, 400);
  assert.equal((await call('/api/admin/restore', { method: 'POST', cookie: admin, body: withData({ 'affari.products': '{}' }) })).status, 400);
  assert.equal((await call('/api/admin/restore', { method: 'POST', cookie: admin, body: withData({ 'affari.invoices': '[{"id":"i1","status":"emessa","dueDate":"2026-01-01"}]' }) })).status, 200);
  const filled = (await call('/api/data', { cookie: admin })).json.collections.invoices[0];
  assert.deepEqual([filled.items, filled.payments, filled.dueDate], [[], [], '2026-01-01']);

  // Daily copy once per day; hand-made copies listed newest first.
  await api.daily();
  await api.daily();
  assert.equal([...copies.keys()].filter(n => n.startsWith('giornaliero-')).length, 1);
  assert.equal((await call('/api/admin/backups', { method: 'POST', cookie: admin })).status, 200);
  const listed = (await call('/api/admin/backups', { cookie: admin })).json;
  assert.ok(listed.length >= 3 && listed.every((b: any) => b.size > 0));

  // The log: who did what, newest first, searchable; chat and the timeline stay out of it.
  const log = (await call('/api/admin/log', { cookie: admin })).json;
  const actions = log.map((l: any) => l.action);
  for (const a of ['accesso', 'crea', 'utente creato', 'ripristino', 'copia creata', 'backup scaricato']) assert.ok(actions.includes(a), a);
  assert.ok(log.every((l: any, i: number) => i === 0 || log[i - 1].at >= l.at));
  assert.ok(!log.some((l: any) => l.collection === 'messages' || l.collection === 'timeline'));
  assert.ok((await call('/api/admin/log?q=SARA', { cookie: admin })).json.every((l: any) => /sara/i.test(l.user + l.label)));
  assert.equal((await call('/api/admin/log', { cookie: sara })).status, 403);

  console.log('postgres: all checks passed');
} finally {
  await pool.end();
  await server.stop();
}
