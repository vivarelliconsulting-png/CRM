// Comunicazioni with a fake mailbox: linking an account, reading, sending with CRM documents, grant alerts sent on their day.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createCrmServer } from './app.ts';
import { seal, unseal, type MailAccount, type Mailer, type Outgoing } from './mail.ts';

assert.equal(unseal('chiave', seal('chiave', 'segreta')), 'segreta');
assert.throws(() => unseal('altra', seal('chiave', 'segreta')));

const sent: { from: string; m: Outgoing }[] = [];
let failTo = '';
const mailer: Mailer = {
  verify: async a => { if (a.pass !== 'app-password') throw new Error('password sbagliata'); },
  list: async () => [{ uid: 7, from: 'Mario', to: 'io', subject: 'Ciao', date: new Date(0).toISOString(), seen: false, attachments: true }],
  read: async (_a, _f, uid) => (uid === 7 ? { uid, from: 'Mario <m@x.it>', to: 'io', cc: '', subject: 'Ciao', date: '', seen: true, attachments: true, messageId: '<a@x>', text: 'testo', html: '', files: [{ index: 0, name: 'a.pdf', type: 'application/pdf', size: 3 }] } : null),
  file: async (_a, _f, _uid, index) => (index === 0 ? { name: 'a.pdf', type: 'application/pdf', content: new TextEncoder().encode('PDF') } : null),
  send: async (a: MailAccount, m) => {
    if (m.to[0] === failTo) throw new Error('casella piena');
    sent.push({ from: a.email, m });
  },
};

process.env.BANDI_URL = 'https://bandi.example/';
process.env.BANDI_KEY = 'k';
const realFetch = globalThis.fetch;
let asked: unknown = null;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  if (String(input) !== 'https://bandi.example/api/integrations/crm/matches') return realFetch(input, init);
  asked = { auth: (init?.headers as Record<string, string>).Authorization, ids: JSON.parse(String(init?.body)).ids };
  return Response.json({ results: [{ ids: ['01234567890'], ragione_sociale: 'ALFA', matches: [{ id: 'g1', title: 'Bando digitale' }] }] });
}) as typeof fetch;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-mail-'));
const { server, sendAlerts } = createCrmServer({ dataDir: path.join(dir, 'data'), mailer });
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
async function call(p: string, o: { method?: string; body?: unknown; raw?: string; cookie?: string } = {}) {
  const headers: Record<string, string> = { 'X-Requested-With': 'crm' };
  if (o.cookie) headers.Cookie = o.cookie;
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + p, { method: o.method ?? 'GET', headers, body: o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined) });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, cookie: res.headers.get('set-cookie')?.split(';')[0], headers: res.headers };
}

try {
  const admin = (await call('/api/setup', { method: 'POST', body: { username: 'admin', password: 'password-lunga', name: 'Luca' } })).cookie!;
  const me = (await call('/api/me', { cookie: admin })).json;
  const account = { email: 'io@gmail.com', name: 'Luca', imapHost: 'imap.gmail.com', imapPort: 993, smtpHost: 'smtp.gmail.com', smtpPort: 465, pass: 'app-password' };

  // Linking: only mail ports and real host names; the password is checked, kept encrypted and never sent back.
  assert.deepEqual((await call('/api/mail/account', { cookie: admin })).json, { account: null });
  assert.equal((await call('/api/mail/inbox', { cookie: admin })).status, 404);
  assert.equal((await call('/api/mail/account', { method: 'PUT', cookie: admin, body: { ...account, imapPort: 5432 } })).status, 400);
  assert.equal((await call('/api/mail/account', { method: 'PUT', cookie: admin, body: { ...account, imapHost: '127.0.0.1' } })).status, 400);
  assert.match((await call('/api/mail/account', { method: 'PUT', cookie: admin, body: { ...account, pass: 'no' } })).json.error, /password sbagliata/);
  assert.equal((await call('/api/mail/account', { method: 'PUT', cookie: admin, body: account })).status, 200);
  const linked = await call('/api/mail/account', { cookie: admin });
  assert.equal(linked.json.account.email, 'io@gmail.com');
  assert.ok(!linked.text.includes('app-password'));
  assert.ok(!fs.readFileSync(path.join(dir, 'data', 'crm.sqlite')).includes('app-password'));
  assert.equal((await call('/api/mail/account', { method: 'PUT', cookie: admin, body: { ...account, pass: '' } })).status, 200); // the saved password stays

  // Reading; attachments always download.
  assert.equal((await call('/api/mail/inbox', { cookie: admin })).json.messages[0].subject, 'Ciao');
  assert.equal((await call('/api/mail/inbox/7', { cookie: admin })).json.text, 'testo');
  assert.equal((await call('/api/mail/inbox/8', { cookie: admin })).status, 404);
  const att = await call('/api/mail/inbox/7/files/0', { cookie: admin });
  assert.equal(att.text, 'PDF');
  assert.equal(att.headers.get('content-type'), 'application/octet-stream');
  assert.match(att.headers.get('content-disposition')!, /^attachment/);

  // Sending with a CRM document attached.
  await call('/api/files/doc1', { method: 'PUT', cookie: admin, raw: 'contenuto' });
  await call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'docs', upserts: [{ id: 'doc1', name: 'Preventivo.pdf', type: 'application/pdf', size: 9, ownerType: 'client', ownerId: 'c1', createdAt: 1 }] } });
  assert.equal((await call('/api/mail/send', { method: 'POST', cookie: admin, body: { to: ['non-una-email'], subject: 'x', text: 'y' } })).status, 400);
  assert.equal((await call('/api/mail/send', { method: 'POST', cookie: admin, body: { to: ['a@b.it'], subject: 'x', text: 'y', docIds: ['manca'] } })).status, 404);
  assert.equal((await call('/api/mail/send', { method: 'POST', cookie: admin, body: { to: ['a@b.it'], subject: 'Offerta', text: 'Ecco', docIds: ['doc1'] } })).status, 200);
  assert.equal(sent[0].m.files[0].name, 'Preventivo.pdf');
  assert.equal(new TextDecoder().decode(sent[0].m.files[0].content), 'contenuto');

  // Grant alerts: only one's own, only the server marks them sent; one email per company, on the day from 8:00 Rome time.
  const companies = [
    { id: 'co1', name: 'Alfa srl', vat: '01234567890', email: 'alfa@x.it', address: '', phone: '', website: '', type: '', source: '', ownerId: '', notes: '', createdAt: 1 },
    { id: 'co2', name: 'Beta srl', vat: '', email: '', pec: 'beta@pec.it', address: '', phone: '', website: '', type: '', source: '', ownerId: '', notes: '', createdAt: 1 },
    { id: 'co3', name: 'Gamma srl', vat: '', email: '', address: '', phone: '', website: '', type: '', source: '', ownerId: '', notes: '', createdAt: 1 },
    { id: 'co4', name: 'Delta srl', vat: '', email: 'delta@x.it', address: '', phone: '', website: '', type: '', source: '', ownerId: '', notes: '', createdAt: 1 },
  ];
  await call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'companies', upserts: companies } });
  const alert = {
    id: 'al1', userId: me.id, ownerId: me.employeeId, status: 'programmato', sendOn: '2026-12-01', companyIds: ['co1', 'co2', 'co3', 'co4'], docIds: ['doc1'],
    grant: { id: 'g1', title: 'Bando digitale', ente: 'Regione', deadline: '2027-01-31', url: 'https://x.it' }, subject: 'Un bando per {azienda}', body: 'Gentile {azienda}, ...',
  };
  const sync = (u: object) => call('/api/sync', { method: 'POST', cookie: admin, body: { collection: 'bandoAlerts', upserts: [u] } });
  assert.equal((await sync({ ...alert, userId: 'altro' })).status, 403);
  assert.equal((await sync({ ...alert, status: 'inviato' })).status, 403);
  assert.equal((await sync({ ...alert, results: [{ companyId: 'co1', ok: true }] })).status, 403);
  assert.equal((await sync(alert)).status, 200);

  sent.length = 0;
  failTo = 'delta@x.it';
  await sendAlerts(new Date('2026-12-01T06:30:00Z')); // 7:30 in Rome: not yet
  assert.equal(sent.length, 0);
  await sendAlerts(new Date('2026-12-01T07:05:00Z'));
  assert.deepEqual(sent.map(s => [s.m.to[0], s.m.subject]), [['alfa@x.it', 'Un bando per Alfa srl'], ['beta@pec.it', 'Un bando per Beta srl']]);
  assert.equal(sent[0].m.files[0].name, 'Preventivo.pdf');
  const done = (await call('/api/data', { cookie: admin })).json.collections.bandoAlerts[0];
  assert.equal(done.status, 'inviato');
  assert.deepEqual(done.results.map((r: any) => [r.companyId, r.ok]), [['co1', true], ['co2', true], ['co3', false], ['co4', false]]);
  assert.match(done.results[3].error, /casella piena/);
  await sendAlerts(new Date('2026-12-02T07:05:00Z'));
  assert.equal(sent.length, 2); // never twice
  assert.equal((await sync({ ...done })).status, 403); // sent: no more changes

  // Out of time: what is left goes on the next run.
  sent.length = 0;
  failTo = '';
  assert.equal((await sync({ ...alert, id: 'al2', companyIds: ['co1', 'co4'] })).status, 200);
  await sendAlerts(new Date('2026-12-01T09:00:00Z'), -1);
  assert.equal(sent.length, 0);
  await sendAlerts(new Date('2026-12-01T09:00:00Z'));
  assert.equal(sent.length, 2);

  // BandiMatch is asked with the companies' VAT numbers; its answer comes back per company.
  assert.deepEqual((await call('/api/bandi/matches', { cookie: admin })).json, { results: [{ companyId: 'co1', matches: [{ id: 'g1', title: 'Bando digitale' }] }] });
  assert.deepEqual(asked, { auth: 'Bearer k', ids: ['01234567890'] });

  // Deleting the account removes the password.
  assert.equal((await call('/api/mail/account', { method: 'DELETE', cookie: admin })).status, 200);
  assert.equal((await call('/api/mail/inbox', { cookie: admin })).status, 404);
  console.log('mail: all checks passed');
} finally {
  globalThis.fetch = realFetch;
  await new Promise(r => server.close(r));
  fs.rmSync(dir, { recursive: true, force: true });
}
