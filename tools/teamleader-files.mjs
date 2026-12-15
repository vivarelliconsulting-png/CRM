// Copies the files attached to Teamleader Focus projects into the CRM, as documents of the project with the same number.
// Teamleader is read from the logged-in Chrome tab (debugging port, see server/teamleader.ts); the CRM is reached with the
// session that same Chrome window holds for it, so neither password is needed here.
// Re-running is safe: a file already copied (same Teamleader id) or already on the project with the same name is skipped.
//
//   node tools/teamleader-files.mjs [crmUrl] [port] [--dry-run]
//   e.g. node tools/teamleader-files.mjs http://localhost:3100 9333
const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const [crm = 'http://localhost:3100', port = '9333'] = args.filter(a => !a.startsWith('--'));

const targets = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).catch(() => {
  throw new Error(`Chrome non risponde sulla porta ${port}: avvialo con --remote-debugging-port=${port}.`);
});
const tab = targets.find(t => t.type === 'page' && t.url.startsWith('https://focus.teamleader.eu'));
const crmTab = targets.find(t => t.type === 'page' && t.url.startsWith(crm));
if (!tab) throw new Error('Apri Teamleader Focus (con il login) nella finestra di Chrome di debug.');
if (!crmTab) throw new Error(`Apri il CRM (${crm}) con il login nella stessa finestra di Chrome.`);

/** A small CDP client on one tab. */
async function connect(t) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); };
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 600_000 });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'errore in Teamleader');
    return r.result?.result?.value;
  };
  return { send, evaluate, close: () => ws.close() };
}

// ---- Teamleader: token + api() defined in the tab (same calls as server/teamleader.ts) ----
const tl = await connect(tab);
// The token is asked once and kept in the tab (window.__crmTl) until it nears expiry: Teamleader answers 429 to frequent token requests.
const PRELUDE = String.raw`
  const wait = ms => new Promise(w => setTimeout(w, ms));
  const token = async (fresh = false) => {
    const t = window.__crmTl;
    if (!fresh && t && t.until > Date.now()) return t.access_token;
    for (let attempt = 0; attempt < 8; attempt++) {
      const r = await fetch('/oauth2/access_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ grant_type: 'TL.authentication.oauth2.session_grant', client_id: 'web_app', client_secret: '' }) });
      if (r.status === 429) { await wait(5000 * (attempt + 1)); continue; }
      const tok = await r.json().catch(() => ({}));
      if (!tok.access_token) break;
      window.__crmTl = { access_token: tok.access_token, until: Date.now() + Math.max(60, (tok.expires_in ?? 600) - 60) * 1000 };
      return tok.access_token;
    }
    throw new Error('Teamleader non è collegato: fai il login nella finestra di Chrome.');
  };
  const api = async (method, body) => {
    for (let attempt = 0, fresh = false; ; attempt++) {
      const r = await fetch('https://api.focus.teamleader.eu/' + method, { method: 'POST', body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await token(fresh), 'X-Api-Version': '2023-10-01' } });
      fresh = false;
      if (r.status === 401 && attempt === 0) { fresh = true; continue; } // expired token: the retry asks a fresh one
      if (r.status === 429 && attempt < 6) { await wait(2000 * (attempt + 1)); continue; }
      if (!r.ok) throw new Error(method + ': Teamleader ha risposto ' + r.status);
      return r.json();
    }
  };`;
const inTeamleader = body => tl.evaluate(`(async () => {${PRELUDE}${body}})()`);

console.log('Leggo i file dei progetti da Teamleader…');
const tlFiles = await inTeamleader(String.raw`
  const list = async filter => { const out = []; for (let n = 1; ; n++) { const r = await api('projects-v2/projects.list', { filter, page: { size: 100, number: n } }); out.push(...r.data); if (r.data.length < 100) return out; } };
  const ps = await list({});
  for (const t of await list({ template_statuses: ['template'] }).catch(() => [])) if (!ps.some(p => p.id === t.id)) ps.push(t);
  const files = [];
  for (const p of ps) for (let n = 1; ; n++) {
    const r = await api('files.list', { filter: { subject: { type: 'nextgenProject', id: p.id } }, page: { number: n, size: 100 } });
    files.push(...r.data.map(f => ({ id: f.id, name: f.name, type: f.mime_type, size: f.size, at: f.updated_at, project: p.project_key, title: p.title })));
    if (r.data.length < 100) break;
  }
  return files;`);
const downloadUrl = id => inTeamleader(`return (await api('files.download', { id: ${JSON.stringify(id)} })).data.location;`);

// ---- CRM: session cookie of the Chrome window, then plain HTTP ----
const crmCdp = await connect(crmTab);
const cookies = (await crmCdp.send('Network.getCookies', { urls: [crm] })).result?.cookies ?? [];
crmCdp.close();
const session = cookies.find(c => c.name === 'crm_session');
if (!session) throw new Error(`Nel CRM (${crm}) non risulta un login in questa finestra di Chrome.`);
const headers = { cookie: `crm_session=${session.value}`, 'X-Requested-With': 'crm' };
const crmApi = async (path, init = {}) => {
  const r = await fetch(crm + path, { ...init, headers: { ...headers, ...init.headers } });
  if (!r.ok) throw new Error(`${path}: il CRM ha risposto ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
};
const data = (await crmApi('/api/data')).collections;
const rows = k => (data[k] ?? []).map(x => x.data ?? x);
const byNumber = new Map(rows('projects').filter(p => p.number != null).map(p => [Number(p.number), p]));
const docs = rows('docs');
const known = new Set(docs.map(d => d.id));
const sameName = new Set(docs.filter(d => d.ownerType === 'project').map(d => `${d.ownerId}|${d.name}`));

const docId = f => `tl-${f.id}`; // stable: the same Teamleader file always becomes the same CRM document
const todo = [], missing = new Map();
let already = 0;
for (const f of tlFiles) {
  const p = byNumber.get(Number(f.project));
  if (!p) { missing.set(f.project, f.title); continue; }
  if (known.has(docId(f)) || sameName.has(`${p.id}|${f.name}`)) { already++; continue; }
  todo.push({ f, p });
}
const mb = n => `${Math.round(n / 1048576)} MB`;
console.log(`Teamleader: ${tlFiles.length} file su ${new Set(tlFiles.map(f => f.project)).size} progetti. Già nel CRM: ${already}. Da copiare: ${todo.length} (${mb(todo.reduce((s, x) => s + x.f.size, 0))}).`);
if (missing.size) console.log(`Progetti non trovati nel CRM (importa prima i progetti): ${[...missing].map(([n, t]) => `${n} ${t}`).join('; ')}`);
if (dry) { tl.close(); process.exit(0); }

let done = 0, failed = 0;
const worker = async () => {
  for (let x; (x = todo.shift()); ) {
    const { f, p } = x;
    try {
      const url = await downloadUrl(f.id);
      const r = await fetch(url);
      if (!r.ok) throw new Error(`download ${r.status}`);
      const body = Buffer.from(await r.arrayBuffer());
      const type = f.type || r.headers.get('content-type') || 'application/octet-stream';
      const id = docId(f);
      const put = await fetch(`${crm}/api/files/${id}`, { method: 'PUT', body, headers: { ...headers, 'Content-Type': type } });
      if (!put.ok && put.status !== 409) throw new Error(`caricamento ${put.status} ${(await put.text()).slice(0, 120)}`);
      const doc = { id, name: f.name, type, size: body.length, ownerType: 'project', ownerId: p.id, createdAt: Date.parse(f.at) || Date.now() };
      await crmApi('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ collection: 'docs', upserts: [doc], deletes: [] }) });
      done++;
      if (done % 25 === 0) console.log(`  ${done} copiati…`);
    } catch (e) {
      failed++;
      console.log(`  ✗ ${f.name} (progetto ${f.project}): ${e.message}`);
    }
  }
};
await Promise.all([worker(), worker(), worker(), worker()]);
tl.close();
console.log(`Fatto: ${done} file copiati${failed ? `, ${failed} non riusciti (rilancia lo script per riprovarli)` : ''}.`);
