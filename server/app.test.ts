// End-to-end check of the server API on a throwaway data folder:  npm run test:server
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { scryptSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createCrmServer, hashPassword, verifyPassword } from './app.ts';

assert.ok(verifyPassword('segreta123', hashPassword('segreta123')));
assert.ok(!verifyPassword('sbagliata', hashPassword('segreta123')));
// A hash saved by the first versions, weaker: still accepted.
const oldHash = (p: string) => `scrypt$${Buffer.alloc(16, 1).toString('base64')}$${scryptSync(p, Buffer.alloc(16, 1), 32).toString('base64')}`;
assert.ok(verifyPassword('segreta123', oldHash('segreta123')) && !verifyPassword('altra', oldHash('segreta123')));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-test-'));
const staticDir = path.join(dir, 'dist');
fs.mkdirSync(staticDir);
fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html>APP');
fs.writeFileSync(path.join(dir, 'secret.txt'), 'SEGRETO');
const { server } = createCrmServer({ dataDir: path.join(dir, 'data'), staticDir });
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

type Opts = { method?: string; body?: unknown; raw?: BodyInit; type?: string; cookie?: string; csrf?: boolean; client?: string };
async function call(p: string, o: Opts = {}) {
  const headers: Record<string, string> = {};
  if (o.csrf !== false) headers['X-Requested-With'] = 'crm';
  if (o.cookie) headers.Cookie = o.cookie;
  if (o.client) headers['X-Client-Id'] = o.client;
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (o.type) headers['Content-Type'] = o.type;
  const res = await fetch(base + p, { method: o.method ?? 'GET', headers, body: o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined) });
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, cookie, headers: res.headers };
}

try {
  // First run: setup needed; everything else needs a login; mutating calls need the CSRF header.
  assert.deepEqual((await call('/api/setup')).json, { needed: true, local: true });
  assert.equal((await call('/api/data')).status, 401);
  assert.equal((await call('/api/sync', { method: 'POST', body: {}, csrf: false })).status, 403);
  assert.equal((await call('/api/setup', { method: 'POST', body: { username: 'admin', password: 'corta', name: 'Luca' } })).status, 400);
  const setup = await call('/api/setup', { method: 'POST', body: { username: 'admin', password: 'password-lunga', name: 'Luca Vivarelli' } });
  assert.equal(setup.status, 200);
  const admin = setup.cookie!;
  assert.match(admin, /^crm_session=/);
  assert.equal((await call('/api/setup', { method: 'POST', body: { username: 'secondo', password: 'password-lunga', name: 'X' } })).status, 409);

  const me = (await call('/api/me', { cookie: admin })).json;
  assert.equal(me.admin, true);
  const data0 = (await call('/api/data', { cookie: admin })).json;
  assert.equal(data0.collections.employees[0].name, 'Luca Vivarelli');
  assert.equal(data0.collections.employees[0].id, me.employeeId);

  // Sync: writes show up in the change feed with the writer's client id; deletes become tombstones.
  const deal = { id: 'd1', title: 'Sito', amount: 1500, clientId: '', ownerId: '', stageId: 'nuovo', createdAt: 1, outcome: 'aperto', items: [] };
  assert.equal((await call('/api/sync', { method: 'POST', cookie: admin, client: 'tabA', body: { collection: 'deals', upserts: [deal] } })).status, 200);
  let ch = (await call(`/api/changes?since=${data0.seq}`, { cookie: admin })).json;
  assert.deepEqual(ch.changes.map((c: any) => [c.collection, c.id, c.data?.title, c.by]), [['deals', 'd1', 'Sito', 'tabA']]);
  assert.equal((await call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'segreti', upserts: [] } })).status, 400);
  assert.equal((await call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'deals', upserts: [{ id: '../x' }] } })).status, 400);
  assert.equal((await call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'deals', upserts: [[1]] } })).status, 400);
  await call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'deals', deletes: ['d1'] } });
  ch = (await call(`/api/changes?since=${ch.seq}`, { cookie: admin })).json;
  assert.deepEqual(ch.changes.map((c: any) => [c.id, c.data]), [['d1', null]]);
  assert.equal((await call('/api/data', { cookie: admin })).json.collections.deals.length, 0);

  // Quote numbers are unique and sequential.
  const year = new Date().getFullYear();
  assert.equal((await call('/api/quote-number', { method: 'POST', cookie: admin })).json.number, `${year}-001`);
  assert.equal((await call('/api/quote-number', { method: 'POST', cookie: admin })).json.number, `${year}-002`);

  // Files: round trip; HTML from a colleague downloads instead of running; ids cannot escape the folder.
  assert.equal((await call('/api/files/f1', { method: 'PUT', cookie: admin, raw: 'ciao', type: 'text/plain' })).status, 200);
  const got = await call('/api/files/f1?name=nota.txt', { cookie: admin });
  assert.equal(got.text, 'ciao');
  assert.equal(got.headers.get('content-security-policy'), 'sandbox');
  await call('/api/files/h1', { method: 'PUT', cookie: admin, raw: '<script>alert(1)</script>', type: 'text/html' });
  const html = await call('/api/files/h1', { cookie: admin });
  assert.equal(html.headers.get('content-type'), 'application/octet-stream');
  assert.match(html.headers.get('content-disposition')!, /^attachment/);
  assert.equal((await call('/api/files/..%2Fcrm.sqlite', { cookie: admin })).status, 404);
  assert.equal((await call('/api/files/f1')).status, 401);

  // Users: admin creates one; that user logs in, cannot administer, and can change their password.
  assert.equal((await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'sara', password: 'corta', employeeId: 'e2' } })).status, 400);
  assert.equal((await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'sara', password: 'password-sara', employeeId: 'e2' } })).status, 200);
  assert.equal((await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'SARA', password: 'password-sara', employeeId: 'e2' } })).status, 409);
  const sara = (await call('/api/login', { method: 'POST', body: { username: 'sara', password: 'password-sara' } })).cookie!;
  assert.equal((await call('/api/me', { cookie: sara })).json.admin, false);
  assert.equal((await call('/api/admin/users', { cookie: sara })).status, 403);
  assert.equal((await call('/api/admin/backup', { cookie: sara })).status, 403);
  assert.equal((await call('/api/me/password', { method: 'POST', cookie: sara, body: { current: 'sbagliata', password: 'nuova-password' } })).status, 400);
  const saraElsewhere = (await call('/api/login', { method: 'POST', body: { username: 'sara', password: 'password-sara' } })).cookie!;
  assert.equal((await call('/api/me/password', { method: 'POST', cookie: sara, body: { current: 'password-sara', password: 'nuova-password' } })).status, 200);
  assert.equal((await call('/api/me', { cookie: sara })).status, 200);
  assert.equal((await call('/api/me', { cookie: saraElsewhere })).status, 401, 'other devices are logged out');
  assert.equal((await call('/api/login', { method: 'POST', body: { username: 'sara', password: 'nuova-password' } })).status, 200);

  // An old hash becomes a strong one at the next login, with the same password.
  const sqlite = new DatabaseSync(path.join(dir, 'data', 'crm.sqlite'));
  const passOf = (u: string) => (sqlite.prepare('SELECT pass FROM users WHERE username = ?').get(u) as { pass: string }).pass;
  sqlite.prepare("UPDATE users SET pass = ? WHERE username = 'sara'").run(oldHash('nuova-password'));
  for (let i = 0; i < 2; i++) assert.equal((await call('/api/login', { method: 'POST', body: { username: 'sara', password: 'nuova-password' } })).status, 200);
  assert.match(passOf('sara'), /\$5$/);
  // Unknown usernames take as long as known ones.
  const timed = async (username: string) => { const t = performance.now(); await call('/api/login', { method: 'POST', body: { username, password: 'no' } }); return performance.now() - t; };
  const known = await timed('sara'), unknown = await timed('mai-visto');
  assert.ok(unknown > known / 3, `${unknown} ms against ${known} ms`);

  // The rescue script: refuses a short password or an unknown user, otherwise sets it and ends the sessions.
  const rescue = (where: string, user: string, input: string) =>
    new Promise<{ code: number | null; out: string }>(done => {
      const p = spawn(process.execPath, ['--no-warnings', path.join(import.meta.dirname, 'nuova-password.ts'), where, user], { env: { ...process.env, CRM_DATA: path.join(dir, 'data') } });
      let out = '';
      p.stdout.on('data', d => (out += d));
      p.on('close', code => done({ code, out }));
      p.stdin.end(`${input}\n`);
    });
  const saraBefore = (await call('/api/login', { method: 'POST', body: { username: 'sara', password: 'nuova-password' } })).cookie!;
  assert.equal((await rescue('locale', 'sara', 'corta')).code, 1);
  assert.equal((await rescue('locale', 'nessuno', 'password-abbastanza')).code, 1);
  assert.equal((await call('/api/me', { cookie: saraBefore })).status, 200);
  assert.equal((await rescue('locale', 'SARA', 'password-di-riserva')).code, 0);
  assert.equal((await call('/api/me', { cookie: saraBefore })).status, 401);
  assert.ok(verifyPassword('password-di-riserva', passOf('sara')));
  const sql = (await rescue('online', 'sara', 'password-di-riserva')).out;
  assert.ok(verifyPassword('password-di-riserva', /'(scrypt[^']+)'/.exec(sql)![1]));
  sqlite.close();
  assert.equal((await call('/api/login', { method: 'POST', body: { username: 'sara', password: 'password-di-riserva' } })).status, 200);

  // Admin resets Sara's password: her sessions end.
  const saraId = (await call('/api/admin/users', { cookie: admin })).json.find((u: any) => u.username === 'sara').id;
  await call(`/api/admin/users/${saraId}`, { method: 'PATCH', cookie: admin, body: { password: 'reset-password' } });
  assert.equal((await call('/api/me', { cookie: sara })).status, 401);
  assert.equal((await call(`/api/admin/users/${me.id}`, { method: 'DELETE', cookie: admin })).status, 400);

  // Roles. Seed: a deal and a lead owned by e3, a deal owned by someone else, things hanging off both.
  assert.equal((await call('/api/me', { cookie: admin })).json.role, 'admin');
  await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'piero', password: 'password-piero', employeeId: 'e3', role: 'propri' } });
  await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'lino', password: 'password-lino', employeeId: 'e4', role: 'lettura' } });
  // Records are sent with every required field, as the pages do.
  const FULL: Record<string, object> = {
    deals: { title: '', items: [] }, leads: { title: '' }, activities: { due: '' }, timeline: { text: '', by: me.employeeId }, docs: { name: '' }, feed: { text: '', actorId: me.employeeId },
    invoices: { date: '', dueDate: '', items: [], payments: [], status: 'bozza' },
  };
  const full = (collection: string, upserts: unknown[] = []) => upserts.map(u => ({ ...FULL[collection], ...(u as object) }));
  const seed = async (collection: string, upserts: unknown[]) =>
    assert.equal((await call('/api/sync', { method: 'POST', cookie: admin, body: { collection, upserts: full(collection, upserts) } })).status, 200);
  await seed('deals', [{ id: 'mine', title: 'Suo', ownerId: 'e3' }, { id: 'other', title: 'Altrui', ownerId: 'e9' }]);
  await seed('leads', [{ id: 'l-mine', ownerId: 'e3' }, { id: 'l-other', ownerId: 'e9' }]);
  await seed('activities', [{ id: 'a-mine', dealId: 'mine' }, { id: 'a-other', dealId: 'other' }]);
  await seed('timeline', [{ id: 't-other', ownerType: 'deal', ownerId: 'other' }, { id: 't-client', ownerType: 'client', ownerId: 'c1' }]);
  await seed('invoices', [{ id: 'i-other', dealId: 'other' }, { id: 'i-free', dealId: '' }]);
  await seed('clients', [{ id: 'c1', name: 'Visibile a tutti' }, { id: 'c-piero', name: 'Suo', ownerId: 'e3' }]);
  await seed('docs', [{ id: 'f-other', ownerType: 'deal', ownerId: 'other' }, { id: 'f-mine', ownerType: 'deal', ownerId: 'mine' }]);
  for (const id of ['f-other', 'f-mine']) assert.equal((await call(`/api/files/${id}`, { method: 'PUT', cookie: admin, raw: 'riservato', type: 'text/plain' })).status, 200);
  await seed('feed', [{ id: 'fe-other', link: { type: 'deal', id: 'other' } }, { id: 'fe-mine', link: { type: 'deal', id: 'mine' } }, { id: 'fe-post' }]);
  await seed('employees', [{ id: 'e3', name: 'Piero' }, { id: 'e9', name: 'Altro' }]);
  await seed('invoices', [{ id: 'i-issued', dealId: 'mine', status: 'emessa', number: '7' }, { id: 'i-draft', dealId: 'mine' }]);
  await seed('activities', [{ id: 'a-orphan', dealId: 'eliminato' }]);

  const piero = (await call('/api/login', { method: 'POST', body: { username: 'piero', password: 'password-piero' } })).cookie!;
  assert.equal((await call('/api/me', { cookie: piero })).json.role, 'propri');
  const pv = (await call('/api/data', { cookie: piero })).json.collections;
  assert.deepEqual(pv.deals.map((d: any) => d.id), ['mine']);
  assert.deepEqual(pv.leads.map((d: any) => d.id), ['l-mine']);
  assert.deepEqual(pv.activities.map((d: any) => d.id), ['a-mine']);
  assert.deepEqual(pv.timeline.map((d: any) => d.id), ['t-client']);
  assert.deepEqual(pv.invoices.map((d: any) => d.id), ['i-free', 'i-issued', 'i-draft']);
  assert.deepEqual(pv.docs.map((d: any) => d.id), ['f-mine']);
  assert.deepEqual(pv.feed.map((d: any) => d.id), ['fe-mine', 'fe-post']);
  assert.ok(pv.clients.some((c: any) => c.id === 'c1'), 'contacts stay visible');
  const syncAs = (cookie: string, collection: string, body: { upserts?: unknown[]; deletes?: string[] }) =>
    call('/api/sync', { method: 'POST', cookie, body: { collection, ...body, upserts: full(collection, body.upserts) } });
  // Documents of a colleague's deal cannot be read, replaced or deleted; nobody overwrites a stored document.
  assert.equal((await call('/api/files/f-other', { cookie: piero })).status, 404);
  assert.equal((await call('/api/files/f-other', { method: 'PUT', cookie: piero, raw: 'x', type: 'text/plain' })).status, 404);
  assert.equal((await call('/api/files/f-other', { method: 'DELETE', cookie: piero })).status, 404);
  assert.equal((await call('/api/files/f-other', { cookie: admin })).text, 'riservato');
  assert.equal((await call('/api/files/f-mine', { cookie: piero })).text, 'riservato');
  assert.equal((await call('/api/files/f-mine', { method: 'PUT', cookie: piero, raw: 'x', type: 'text/plain' })).status, 409);
  assert.equal((await call('/api/files/f-new', { method: 'PUT', cookie: piero, raw: 'x', type: 'text/plain' })).status, 200);
  assert.equal((await call('/api/files/f-mine', { method: 'DELETE', cookie: piero })).status, 200);
  assert.equal((await call('/api/admin/log?q=file%20eliminato', { cookie: admin })).json[0].id, 'f-mine');
  // What "propri" may write: not employees (their own card yes), products, flows; contacts are deleted only by their owner.
  assert.equal((await syncAs(piero, 'employees', { deletes: ['e9'] })).status, 403);
  assert.equal((await syncAs(piero, 'employees', { upserts: [{ id: 'e9', name: 'x' }] })).status, 403);
  assert.equal((await syncAs(piero, 'employees', { upserts: [{ id: 'e3', name: 'Piero', phone: '1' }] })).status, 200);
  for (const c of ['products', 'flows', 'templates', 'resources']) assert.equal((await syncAs(piero, c, { upserts: [{ id: 'x', name: 'x' }] })).status, 403);
  assert.equal((await syncAs(piero, 'clients', { deletes: ['c1'] })).status, 403);
  assert.equal((await syncAs(piero, 'clients', { upserts: [{ id: 'c1', name: 'Preso', ownerId: 'e3' }] })).status, 403, 'cannot take a contact over');
  assert.equal((await syncAs(piero, 'clients', { upserts: [{ id: 'c1', name: 'Visibile a tutti', phone: '055' }] })).status, 200);
  assert.equal((await syncAs(piero, 'clients', { deletes: ['c-piero'] })).status, 200);
  assert.equal((await syncAs(piero, 'activities', { upserts: [{ id: 'a-two', leadId: 'mai-esistito', dealId: 'other' }] })).status, 403, 'every parent counts');
  // Invoices: "propri" only with their deal; once issued only payments, notes, cancelling and unlinking; never deleted.
  assert.equal((await syncAs(piero, 'invoices', { upserts: [{ id: 'i-free', notes: 'x' }] })).status, 403);
  assert.equal((await syncAs(piero, 'invoices', { upserts: [{ id: 'i-new', dealId: '' }] })).status, 403);
  const issued = { id: 'i-issued', dealId: 'mine', status: 'emessa', number: '7' };
  for (const change of [{ number: '8' }, { status: 'bozza' }, { items: [{ qty: 1 }] }, { dealId: 'other' }]) {
    assert.equal((await syncAs(admin, 'invoices', { upserts: [{ ...issued, ...change }] })).status, 403, JSON.stringify(change));
  }
  assert.equal((await syncAs(admin, 'invoices', { deletes: ['i-issued'] })).status, 403);
  assert.equal((await syncAs(piero, 'invoices', { upserts: [{ ...issued, payments: [{ id: 'p1', amount: 1 }], notes: 'ok' }] })).status, 200);
  assert.equal((await syncAs(piero, 'invoices', { upserts: [{ ...issued, payments: [], dealId: '', status: 'annullata' }] })).status, 200);
  assert.equal((await syncAs(admin, 'invoices', { upserts: [{ ...issued, dealId: '' }] })).status, 403, 'a cancelled invoice stays cancelled');
  assert.equal((await syncAs(piero, 'invoices', { upserts: [{ id: 'i-draft', dealId: 'mine', status: 'emessa', number: '9' }] })).status, 200, 'a draft can be issued');
  assert.equal((await syncAs(admin, 'invoices', { deletes: ['i-other'] })).status, 200, 'a draft can be deleted');
  // Records the pages could not show are refused.
  for (const bad of [{ id: 'x', status: 'emessa', dueDate: '2026-01-01' }, { id: 'x', date: '', dueDate: '', items: [null], payments: [] }]) {
    assert.equal((await call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'invoices', upserts: [bad] } })).status, 400);
  }
  assert.equal((await syncAs(piero, 'deals', { upserts: [{ id: 'mine', title: 'Rinominato', ownerId: 'e3' }] })).status, 200);
  assert.equal((await syncAs(piero, 'deals', { upserts: [{ id: 'nuovo-suo', title: 'Nuovo', ownerId: 'e3' }] })).status, 200);
  assert.equal((await syncAs(piero, 'deals', { upserts: [{ id: 'other', title: 'Rubato', ownerId: 'e3' }] })).status, 403, 'cannot take over a colleague deal');
  assert.equal((await syncAs(piero, 'deals', { upserts: [{ id: 'regalo', ownerId: 'e9' }] })).status, 403, 'cannot create deals for others');
  assert.equal((await syncAs(piero, 'deals', { deletes: ['other'] })).status, 403);
  assert.equal((await syncAs(piero, 'activities', { upserts: [{ id: 'a-x', dealId: 'other' }] })).status, 403);
  assert.equal((await syncAs(piero, 'activities', { upserts: [{ id: 'a-y', dealId: 'mine' }] })).status, 200);
  assert.equal((await syncAs(piero, 'activities', { upserts: [{ id: 'a-z', dealId: 'not-saved-yet' }] })).status, 200, 'deal pushed later is fine');
  assert.equal((await syncAs(piero, 'timeline', { upserts: [{ id: 't-x', ownerType: 'deal', ownerId: 'other', by: 'e3' }] })).status, 403);
  // Feed and history: only in one's own name, and nothing signed is rewritten.
  for (const [c, author, mineOk] of [['feed', 'actorId', {}], ['timeline', 'by', { ownerType: 'client', ownerId: 'c1' }]] as const) {
    assert.equal((await syncAs(piero, c, { upserts: [{ id: `${c}-x`, ...mineOk }] })).status, 403, 'not in the name of a colleague');
    assert.equal((await syncAs(piero, c, { upserts: [{ id: `${c}-x`, ...mineOk, [author]: 'e3' }] })).status, 200);
    assert.equal((await syncAs(piero, c, { upserts: [{ id: `${c}-x`, ...mineOk, [author]: 'e3' }] })).status, 200, 'sent again after a lost answer');
    assert.equal((await syncAs(admin, c, { upserts: [{ id: `${c}-x`, ...mineOk, [author]: 'e3', text: 'cambiato' }] })).status, 403, 'nor rewritten, not even by an administrator');
  }
  assert.equal((await syncAs(piero, 'clients', { upserts: [{ id: 'c2', name: 'Nuovo contatto' }] })).status, 200);
  assert.equal((await syncAs(piero, 'pipelines', { upserts: [{ id: 'all', value: [] }] })).status, 403, 'configuration is for admins');
  // A deal reassigned away from Piero reaches him as a removal.
  const before = (await call('/api/changes?since=0', { cookie: piero })).json.seq;
  await seed('deals', [{ id: 'mine', title: 'Suo', ownerId: 'e9' }]);
  const gone = (await call(`/api/changes?since=${before}`, { cookie: piero })).json.changes;
  assert.deepEqual(gone.map((c: any) => [c.id, c.data]), [['mine', null]]);
  assert.ok(!JSON.stringify((await call('/api/changes?since=0', { cookie: piero })).json).includes('Altrui'), 'nothing of others leaks through changes');

  const lino = (await call('/api/login', { method: 'POST', body: { username: 'lino', password: 'password-lino' } })).cookie!;
  assert.ok((await call('/api/data', { cookie: lino })).json.collections.deals.length >= 3, 'read-only sees everything');
  assert.equal((await syncAs(lino, 'clients', { upserts: [{ id: 'c3', name: 'x' }] })).status, 403);
  assert.equal((await call('/api/quote-number', { method: 'POST', cookie: lino })).status, 403);
  assert.equal((await call('/api/files/zz', { method: 'PUT', cookie: lino, raw: 'x', type: 'text/plain' })).status, 403);
  const saraFull = (await call('/api/login', { method: 'POST', body: { username: 'sara', password: 'reset-password' } })).cookie!;
  assert.equal((await syncAs(saraFull, 'settings', { upserts: [{ id: 'all', value: {} }] })).status, 403, 'full access is not admin');
  assert.equal((await syncAs(saraFull, 'deals', { upserts: [{ id: 'other', title: 'Altrui', ownerId: 'e9' }] })).status, 200, 'full access edits any deal');
  assert.equal((await call('/api/invoice-number', { method: 'POST', cookie: admin })).json.number, `1/${year}`);
  assert.equal((await call('/api/invoice-number', { method: 'POST', cookie: admin })).json.number, `2/${year}`);
  const linoId = (await call('/api/admin/users', { cookie: admin })).json.find((u: any) => u.username === 'lino').id;
  await call(`/api/admin/users/${linoId}`, { method: 'PATCH', cookie: admin, body: { role: 'completo' } });
  assert.equal((await call('/api/me', { cookie: lino })).json.role, 'completo');

  // "esterno": sees only what was granted and what hangs off it, writes nothing.
  for (const access of [['segreti:x'], ['deals:../x'], 'deals:x', Array(501).fill('deals:x')]) {
    assert.equal((await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'eva', password: 'password-eva!', employeeId: 'e5', role: 'esterno', access } })).status, 400);
  }
  await call('/api/admin/users', { method: 'POST', cookie: admin, body: { username: 'eva', password: 'password-eva!', employeeId: 'e5', role: 'esterno', access: ['projects:p-ext', 'folders:fo1'] } });
  await seed('projects', [{ id: 'p-ext', name: 'Suo', deadline: '', clientId: 'c1', ownerId: 'e9' }, { id: 'p-no', name: 'Altro', deadline: '' }]);
  await seed('tasks', [{ id: 'tk-ext', title: 'x', due: '', projectId: 'p-ext' }, { id: 'tk-no', title: 'x', due: '', projectId: 'p-no' }]);
  await seed('folders', [{ id: 'fo1', name: 'A', parentId: '' }, { id: 'fo2', name: 'B', parentId: 'fo1' }, { id: 'fo3', name: 'C', parentId: '' }]);
  await seed('docs', [{ id: 'f-proj', ownerType: 'project', ownerId: 'p-ext' }, { id: 'f-task', ownerType: 'task', ownerId: 'tk-ext' }, { id: 'f-sub', folderId: 'fo2' }, { id: 'f-no', ownerType: 'project', ownerId: 'p-no' }]);
  assert.equal((await call('/api/files/f-no', { method: 'PUT', cookie: admin, raw: 'riservato', type: 'text/plain' })).status, 200);
  const eva = (await call('/api/login', { method: 'POST', body: { username: 'eva', password: 'password-eva!' } })).cookie!;
  assert.deepEqual((await call('/api/me', { cookie: eva })).json.access, ['projects:p-ext', 'folders:fo1']);
  const ev = (await call('/api/data', { cookie: eva })).json.collections;
  assert.deepEqual(ev.projects.map((d: any) => d.id), ['p-ext']);
  assert.deepEqual(ev.tasks.map((d: any) => d.id), ['tk-ext']);
  assert.deepEqual(ev.docs.map((d: any) => d.id).sort(), ['f-proj', 'f-sub', 'f-task']);
  assert.deepEqual(ev.folders.map((d: any) => d.id), ['fo1', 'fo2']);
  assert.deepEqual(ev.clients.map((d: any) => d.id), ['c1'], 'the client of the project, for its name');
  assert.deepEqual([ev.deals, ev.leads, ev.invoices, ev.timeline, ev.messages, ev.feed], [[], [], [], [], [], []]);
  assert.deepEqual(ev.employees, [{ id: 'e9', name: 'Altro' }], 'only the name of the owner');
  await seed('stages', [{ id: 'all', value: [{ id: 'nuovo', name: 'Nuovo' }] }]);
  assert.equal((await call('/api/data', { cookie: eva })).json.collections.stages.length, 1, 'configuration stays');
  for (const c of ['deals', 'messages']) assert.equal((await syncAs(eva, c, { upserts: [{ id: 'x', from: 'e5', to: 'tutti', text: 'x' }] })).status, 403);
  assert.equal((await call('/api/quote-number', { method: 'POST', cookie: eva })).status, 403);
  assert.equal((await call('/api/files/f-proj', { method: 'PUT', cookie: eva, raw: 'x', type: 'text/plain' })).status, 403);
  assert.equal((await call('/api/files/f-no', { cookie: eva })).status, 404);
  assert.ok(!JSON.stringify((await call('/api/changes?since=0', { cookie: eva })).json).includes('Altrui'), 'nothing else leaks through changes');
  // Grant removed: no record changed, yet the project reaches her as a removal.
  const evaSeq = (await call('/api/changes?since=0', { cookie: eva })).json.seq;
  const evaId = (await call('/api/admin/users', { cookie: admin })).json.find((u: any) => u.username === 'eva').id;
  assert.equal((await call(`/api/admin/users/${evaId}`, { method: 'PATCH', cookie: admin, body: { access: [1] } })).status, 400);
  assert.equal((await call(`/api/admin/users/${evaId}`, { method: 'PATCH', cookie: admin, body: { access: ['folders:fo1'] } })).status, 200);
  const evaCh = (await call(`/api/changes?since=${evaSeq}`, { cookie: eva })).json;
  assert.equal(evaCh.changes.find((c: any) => c.id === 'p-ext').data, null);
  assert.equal(evaCh.changes.find((c: any) => c.id === 'f-sub').data.id, 'f-sub');
  assert.deepEqual((await call(`/api/changes?since=${evaCh.seq}`, { cookie: eva })).json.changes, [], 'sent again only once');

  // Messenger: general channel for all, direct messages only for the two people; nobody writes as someone else.
  const adminEmp = me.employeeId;
  const msg = (id: string, from: string, to: string) => ({ id, from, to, text: `testo ${id}`, createdAt: 1 });
  assert.equal((await syncAs(admin, 'messages', { upserts: [msg('m-all', adminEmp, 'tutti'), msg('m-dm', adminEmp, 'e3')] })).status, 200);
  assert.equal((await syncAs(admin, 'messages', { upserts: [msg('m-fake', 'e3', 'tutti')] })).status, 403, 'cannot write as a colleague');
  assert.equal((await syncAs(lino, 'messages', { upserts: [msg('m-lino', 'e4', adminEmp)] })).status, 200, 'read-only users can chat');
  assert.deepEqual((await call('/api/data', { cookie: piero })).json.collections.messages.map((m: any) => m.id).sort(), ['m-all', 'm-dm']);
  assert.deepEqual((await call('/api/data', { cookie: saraFull })).json.collections.messages.map((m: any) => m.id), ['m-all'], 'others do not see direct messages');
  assert.ok(!JSON.stringify((await call('/api/changes?since=0', { cookie: saraFull })).json).includes('testo m-dm'), 'nor through changes');
  assert.equal((await syncAs(piero, 'messages', { upserts: [{ ...msg('m-dm', 'e3', 'e3'), text: 'cambiato' }] })).status, 403, 'cannot rewrite a message of someone else');
  assert.equal((await syncAs(piero, 'messages', { deletes: ['m-dm'] })).status, 403);
  assert.equal((await syncAs(admin, 'messages', { deletes: ['m-dm'] })).status, 200);

  // Marketing through a fake Brevo: admin only, key checked, one list per campaign, campaign recorded.
  const brevoCalls: string[] = [];
  const fake = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    brevoCalls.push(`${req.method} ${req.url} ${body}`);
    const ok = (o: unknown) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(o));
    if (req.headers['api-key'] !== 'chiave-buona') return res.writeHead(401).end(JSON.stringify({ message: 'Key not found' }));
    if (req.url === '/account') return ok({ email: 'x' });
    if (req.url === '/senders') return ok({ senders: [{ name: 'Studio', email: 'info@studio.it', active: true }, { name: 'Vecchio', email: 'old@studio.it', active: false }] });
    if (req.url?.startsWith('/contacts/folders')) return ok({ folders: [{ id: 7 }] });
    if (req.url === '/contacts/lists') return ok({ id: 42 });
    if (req.url === '/contacts') return res.writeHead(204).end();
    if (req.url === '/emailCampaigns') return ok({ id: 99 });
    if (req.url === '/emailCampaigns/99/sendNow') return res.writeHead(204).end();
    res.writeHead(404).end('{}');
  });
  await new Promise<void>(r => fake.listen(0, '127.0.0.1', r));
  process.env.BREVO_API = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  try {
    assert.equal((await call('/api/admin/marketing', { cookie: saraFull })).status, 403);
    assert.deepEqual((await call('/api/admin/marketing', { cookie: admin })).json, { configured: false, senders: [] });
    assert.equal((await call('/api/admin/marketing/key', { method: 'POST', cookie: admin, body: { key: 'sbagliata' } })).status, 400);
    assert.equal((await call('/api/admin/marketing/key', { method: 'POST', cookie: admin, body: { key: 'chiave-buona' } })).status, 200);
    assert.deepEqual((await call('/api/admin/marketing', { cookie: admin })).json, { configured: true, senders: [{ name: 'Studio', email: 'info@studio.it' }] });
    assert.ok(!JSON.stringify((await call('/api/data', { cookie: admin })).json).includes('chiave-buona'), 'the key never reaches browsers');
    const campaign = { name: 'Novità', subject: 'Le novità di novembre', text: 'Ciao!', sender: { name: 'Studio', email: 'info@studio.it' } };
    assert.equal((await call('/api/admin/marketing/send', { method: 'POST', cookie: admin, body: { ...campaign, recipients: [] } })).status, 400);
    brevoCalls.length = 0;
    const sent = await call('/api/admin/marketing/send', { method: 'POST', cookie: admin, body: { ...campaign, recipients: ['a@x.it', 'A@x.it', 'b@x.it', 'rotta'] } });
    assert.deepEqual(sent.json, { ok: true, recipients: 2 });
    assert.equal(brevoCalls.filter(c => c.startsWith('POST /contacts ')).length, 2, 'duplicates and invalid addresses dropped');
    assert.ok(brevoCalls.some(c => c.startsWith('POST /emailCampaigns ') && c.includes('{{ unsubscribe }}') && c.includes('"listIds":[42]')));
    assert.ok(brevoCalls.some(c => c.startsWith('POST /emailCampaigns/99/sendNow')));
    const logged = (await call('/api/data', { cookie: saraFull })).json.collections.campaigns;
    assert.deepEqual(logged.map((c: any) => [c.name, c.recipients, c.by]), [['Novità', 2, adminEmp]]);
    assert.equal((await syncAs(saraFull, 'campaigns', { upserts: [{ id: 'x' }] })).status, 403, 'campaign log is not editable by others');
  } finally {
    await new Promise(r => fake.close(r));
    delete process.env.BREVO_API;
  }

  // Backup, then restore an old-format browser backup: data is converted and every client is told to reload.
  const backup = (await call('/api/admin/backup', { cookie: admin })).json;
  assert.equal(backup.app, 'crm-affari');
  assert.equal(backup.files.length, 5);
  const epochBefore = (await call('/api/changes?since=0', { cookie: admin })).json.epoch;
  const old = {
    ...backup,
    data: {
      'affari.deals': JSON.stringify([{ id: 'v1', title: 'Vecchio', amount: 1, stageId: 'nuovo', createdAt: 1, client: 'Bar Centrale', phone: '055' }]),
      'affari.tasks': JSON.stringify([{ id: 't1', projectId: 'p', title: 'T', status: 'da-fare', due: '', assignee: 'Sara Neri', createdAt: 1 }]),
      'affari.stages': JSON.stringify([{ id: 'nuovo', name: 'Nuovo', color: '#7b8fa6' }]),
      'affari.settings': JSON.stringify({ meId: 'x', companyName: 'Studio' }),
      'affari.view': '"affari"',
    },
    files: [{ id: 'f9', type: 'text/plain', data: Buffer.from('dal backup').toString('base64') }],
  };
  assert.equal((await call('/api/admin/restore', { method: 'POST', cookie: admin, raw: '{"app":"altro"}' })).status, 400);
  assert.equal((await call('/api/admin/restore', { method: 'POST', cookie: admin, raw: JSON.stringify(old) })).status, 200);
  const after = (await call('/api/data', { cookie: admin })).json;
  assert.notEqual(after.epoch, epochBefore);
  assert.equal(after.collections.clients[0].name, 'Bar Centrale');
  assert.equal(after.collections.deals[0].clientId, after.collections.clients[0].id);
  assert.equal(after.collections.employees[0].name, 'Sara Neri');
  assert.equal(after.collections.stages[0].value[0].color, '#39a8ef');
  assert.deepEqual(after.collections.settings[0].value, { companyName: 'Studio' });
  assert.equal((await call('/api/files/f9', { cookie: admin })).text, 'dal backup');
  assert.equal((await call('/api/files/f1', { cookie: admin })).status, 404);
  assert.ok(fs.readdirSync(path.join(dir, 'data', 'backups')).some(n => n.endsWith('.sqlite')), 'a copy was taken before restoring');
  const copies = (await call('/api/admin/backups', { cookie: admin })).json;
  assert.ok(copies.some((c: any) => c.name.startsWith('prima-del-ripristino-')), 'and a JSON copy the page can restore');
  assert.ok((await call(`/api/admin/backups/${copies[0].name}`, { cookie: admin })).json.app === 'crm-affari');
  assert.ok((await call('/api/admin/log?q=ripristino', { cookie: admin })).json.length >= 1);

  // Own Google Calendar: only Google's iCal address is accepted, and it never comes back to the browser.
  const gcal = 'https://calendar.google.com/calendar/ical/me%40gmail.com/private-abc123/basic.ics';
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
    String(input) === gcal ? new Response('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nDTSTART:20261127T090000Z\r\nSUMMARY:Dentista\r\nEND:VEVENT\r\nEND:VCALENDAR') : realFetch(input, init)) as typeof fetch;
  try {
    assert.deepEqual((await call('/api/me/gcal/events?from=2026-11-01&to=2026-11-30', { cookie: admin })).json, { connected: false, events: [] });
    assert.equal((await call('/api/me/gcal', { method: 'PUT', cookie: admin, body: { address: 'http://127.0.0.1/basic.ics' } })).status, 400);
    assert.equal((await call('/api/me/gcal', { method: 'PUT', cookie: admin, body: { address: gcal } })).status, 200);
    const ev = await call('/api/me/gcal/events?from=2026-11-01&to=2026-11-30', { cookie: admin });
    assert.deepEqual(ev.json.events.map((e: { day: string; time: string; title: string }) => `${e.day} ${e.time} ${e.title}`), ['2026-11-27 10:00 Dentista']);
    assert.ok(!ev.text.includes('private-abc123'));
    assert.equal((await call('/api/me/gcal/events?from=2026-01-01&to=2026-12-31', { cookie: admin })).status, 400);
    assert.equal((await call('/api/me/gcal', { method: 'DELETE', cookie: admin })).status, 200);
    assert.equal((await call('/api/me/gcal/events?from=2026-11-01&to=2026-11-30', { cookie: admin })).json.connected, false);
  } finally {
    globalThis.fetch = realFetch;
  }

  // Static files: the app is served, nothing outside it.
  assert.equal((await call('/')).text, '<!doctype html>APP');
  assert.equal((await call('/%2e%2e/secret.txt')).text, '<!doctype html>APP');
  assert.equal((await call('/clienti')).text, '<!doctype html>APP');

  // Logout ends the session; repeated wrong passwords are throttled.
  await call('/api/logout', { method: 'POST', cookie: admin });
  assert.equal((await call('/api/me', { cookie: admin })).status, 401);
  for (let i = 0; i < 10; i++) assert.equal((await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'no' } })).status, 401);
  assert.equal((await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'password-lunga' } })).status, 429);

  console.log('server: all checks passed');
} finally {
  await new Promise(r => server.close(r));
  fs.rmSync(dir, { recursive: true, force: true });
}
