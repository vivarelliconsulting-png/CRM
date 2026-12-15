// Reads Teamleader Focus projects (with their work breakdown and task descriptions) or quotes (with lines and deals) from a logged-in Teamleader tab in Chrome.
// Reverse engineered from the Focus web app:
//   1. POST https://focus.teamleader.eu/oauth2/access_token {grant_type: "TL.authentication.oauth2.session_grant", client_id: "web_app"}
//      turns the tab's session cookie into a short-lived bearer token;
//   2. POST https://api.focus.teamleader.eu/<method> with "Authorization: Bearer …" and "X-Api-Version: 2023-10-01".
// The calls run inside the tab (through Chrome's debugging port, loopback only), so the CRM stores no Teamleader password or token.
// Chrome must run on the CRM server computer with  --remote-debugging-port=9333 --user-data-dir=<a separate folder>.

/** Runs first in the Teamleader tab; plain JavaScript (it is sent as text). Defines api() and all() for the readers below. */
const PRELUDE = String.raw`
  // The token is kept in the tab (window.__crmTl) until it nears expiry: Teamleader answers 429 to frequent token requests.
  const wait = ms => new Promise(w => setTimeout(w, ms));
  const token = async (fresh = false) => {
    const t = window.__crmTl;
    if (!fresh && t && t.until > Date.now()) return t.access_token;
    for (let attempt = 0; attempt < 8; attempt++) {
      const r = await fetch('/oauth2/access_token', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ grant_type: 'TL.authentication.oauth2.session_grant', client_id: 'web_app', client_secret: '' }),
      });
      if (r.status === 429) { await wait(5000 * (attempt + 1)); continue; }
      const tok = await r.json().catch(() => ({}));
      if (!tok.access_token) break;
      window.__crmTl = { access_token: tok.access_token, until: Date.now() + Math.max(60, (tok.expires_in ?? 600) - 60) * 1000 };
      return tok.access_token;
    }
    throw new Error('Teamleader non è collegato: fai il login nella finestra di Chrome aperta per il CRM.');
  };
  await token();
  const api = async (method, body) => {
    for (let attempt = 0, fresh = false; ; attempt++) {
      const r = await fetch('https://api.focus.teamleader.eu/' + method, {
        method: 'POST', body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await token(fresh), 'X-Api-Version': '2023-10-01' },
      });
      fresh = false;
      if (r.status === 401 && attempt === 0) { fresh = true; continue; } // expired token: the retry asks a fresh one
      if (r.status === 429 && attempt < 5) { await wait(2000 * (attempt + 1)); continue; }
      if (!r.ok) throw new Error(method + ': Teamleader ha risposto ' + r.status);
      return r.json();
    }
  };
  const all = async (method, body) => {
    const data = [], included = {};
    for (let n = 1; ; n++) {
      const r = await api(method, { ...body, page: { size: 100, number: n } });
      data.push(...r.data);
      for (const [k, v] of Object.entries(r.included ?? {})) (included[k] ??= []).push(...v);
      if (r.data.length < 100) return { data, included };
    }
  };
`;

/** Projects (open, on hold, closed, templates), each with its work breakdown (projectLines.list). */
const PROJECTS = String.raw`
  const include = 'customers,assignees.assignee,owners,primary_customer';
  const real = await all('projects-v2/projects.list', { filter: {}, include });
  const tpl = await all('projects-v2/projects.list', { filter: { template_statuses: ['template'] }, include }).catch(() => ({ data: [], included: {} }));
  const seen = new Set(real.data.map(p => p.id));
  const projects = [...real.data, ...tpl.data.filter(p => !seen.has(p.id))];
  const included = { ...real.included };
  for (const [k, v] of Object.entries(tpl.included)) (included[k] ??= []).push(...v);
  const users = (await all('users.list', { filter: {} })).data;
  const workTypes = await all('workTypes.list', {}).then(r => r.data).catch(() => []);
  const lines = {};
  for (const p of projects) lines[p.id] = await api('projects-v2/projectLines.list', { project_id: p.id, filter: {}, sorting: null, include: 'line,group' });
  // Task descriptions are only in tasks.info: one call per task, three at a time.
  const queue = Object.values(lines).flatMap(l => l.included?.nextgenTask ?? []);
  const worker = async () => { for (let t; (t = queue.shift()); ) t.description = (await api('projects-v2/tasks.info', { id: t.id })).data.description ?? null; };
  await Promise.all([worker(), worker(), worker()]);
  // Which task (or group) must be finished before which: one call per project; an account without the feature answers nothing.
  const dependencies = {};
  for (const p of projects) dependencies[p.id] = await api('projects-v2/projectLines.listDependencies', { filter: { project_id: p.id } }).then(r => r.data).catch(() => []);
  return { projects, included, users, workTypes, lines, dependencies };
`;

/** Quotations with their lines (quotations.info), their deals (customer, owner, phase, outcome), tax rates, pipelines and sources. */
const QUOTES = String.raw`
  const quotations = (await all('quotations.list', { filter: {} })).data;
  const lines = {};
  for (const q of quotations) lines[q.id] = (await api('quotations.info', { id: q.id })).data.grouped_lines;
  const ids = [...new Set(quotations.map(q => q.deal.id))];
  const deals = { data: [], included: {} };
  for (let i = 0; i < ids.length; i += 100) { // deals.list takes the ids in batches
    const r = await all('deals.list', { filter: { ids: ids.slice(i, i + 100) }, include: 'responsible_user,lead.customer,lead.contact_person,current_phase' });
    deals.data.push(...r.data);
    for (const [k, v] of Object.entries(r.included)) (deals.included[k] ??= []).push(...v);
  }
  const taxRates = (await all('taxRates.list', {})).data;
  const sources = await all('dealSources.list', {}).then(r => r.data).catch(() => []);
  const pipelines = [];
  for (const p of (await all('dealPipelines.list', {})).data) pipelines.push({ id: p.id, name: p.name, phases: (await all('dealPhases.list', { filter: { deal_pipeline_id: p.id } })).data });
  return { quotations, lines, deals: deals.data, included: deals.included, taxRates, sources, pipelines };
`;

export type TeamleaderWhat = 'projects' | 'quotes';

export async function fetchTeamleader(port = 9333, what: TeamleaderWhat = 'projects', timeoutMs = 300_000): Promise<unknown> {
  const notReady = `Chrome con Teamleader non è aperto su questo computer. Avvialo con «chrome.exe --remote-debugging-port=${port} --user-data-dir=C:\\crm-teamleader» e fai il login a focus.teamleader.eu.`;
  const targets = (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) }).then(r => r.json()).catch(() => null)) as
    | { type: string; url: string; webSocketDebuggerUrl: string }[]
    | null;
  if (!targets) throw new Error(notReady);
  const tab = targets.find(t => t.type === 'page' && t.url.startsWith('https://focus.teamleader.eu'));
  if (!tab) throw new Error(`${notReady} Nessuna scheda di focus.teamleader.eu è aperta.`);
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  try {
    await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = () => ko(new Error(notReady)); });
    const reply = new Promise<{ result?: { result?: { value?: unknown }; exceptionDetails?: { exception?: { description?: string } } } }>((ok, ko) => {
      const timer = setTimeout(() => ko(new Error('Teamleader non ha risposto in tempo.')), timeoutMs);
      ws.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.id === 1) { clearTimeout(timer); ok(m); } };
    });
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async () => {${PRELUDE}${what === 'quotes' ? QUOTES : PROJECTS}})()`, awaitPromise: true, returnByValue: true } }));
    const res = await reply;
    if (res.result?.exceptionDetails) {
      const msg = res.result.exceptionDetails.exception?.description ?? 'Errore nella pagina di Teamleader';
      throw new Error(msg.replace(/^Error: /, '').split('\n')[0]);
    }
    return res.result?.result?.value;
  } finally {
    ws.close();
  }
}
