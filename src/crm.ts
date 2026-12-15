// Companies, leads, pipelines, deal timeline, recurring deals, advanced analytics and CSV.
// Pure functions: the app stores what they return.
import { newId, dateKey, formatEuro, TASK_COLUMNS, type Client, type Deal, type Employee, type Stage, type Task, type TaskStatus, type QuoteStatus, type Outcome, type DealItem, type TaskBilling, type ProjectStatus, type ProjectBilling } from './logic.ts';

export type Recurrence = 'none' | 'monthly' | 'quarterly' | 'yearly';
export const RECURRENCE_LABELS: Record<Recurrence, string> = { none: 'Non ripetere', monthly: 'Ogni mese', quarterly: 'Ogni trimestre', yearly: 'Ogni anno' };

/** Choices offered in the drop-downs (the original's "Stati e menu a discesa"). */
export const LISTS = {
  dealType: ['Vendite', 'Vendita di servizi', 'Rinnovo', 'Consulenza', 'Assistenza'],
  source: ['Chiamata', 'E-mail', 'Sito web', 'Passaparola', 'Social', 'Fiera o evento', 'Cliente esistente', 'Altro'],
  contactType: ['Cliente', 'Potenziale cliente', 'Fornitore', 'Partner', 'Altro'],
  leadLabel: ['Caldo', 'Tiepido', 'Freddo'],
  lostReason: ['Prezzo troppo alto', 'Scelto un concorrente', 'Nessun budget', 'Nessuna risposta', 'Rimandato', 'Altro'],
};

// ---- Companies --------------------------------------------------------------

export interface Company {
  id: string;
  name: string;
  vat: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  type: string;
  source: string;
  ownerId: string;
  notes: string;
  createdAt: number;
  custom?: Record<string, string | number | boolean>; // values of the custom fields
  pec?: string;
  taxCode?: string; // codice fiscale, when different from the VAT number
  ateco?: string; // ATECO codes, comma separated
  tags?: string; // labels, comma separated
  relatedIds?: string[]; // linked companies (group, partners); shown on both sides
}

const normName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
/** Same name → same id, so two browsers converting old data at the same time create one company, not two. */
export function companyIdFor(name: string): string {
  let h = 5381;
  for (const c of normName(name)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return `co-${h.toString(36)}`;
}

export const blankCompany = (name = ''): Company => ({
  id: name ? companyIdFor(name) : newId(), name, vat: '', address: '', phone: '', email: '', website: '',
  type: 'Cliente', source: '', ownerId: '', notes: '', createdAt: Date.now(),
});

/**
 * Contacts that still carry a company as text get a real company record; deals take the company of their contact.
 * Returns only what changed, so it is cheap to run on every load.
 */
export function splitCompanies(clients: Client[], companies: Company[], deals: Deal[]) {
  const known = new Map(companies.map(c => [c.id, c]));
  const newCompanies: Company[] = [];
  const changedClients: Client[] = [];
  for (const c of clients) {
    if (c.companyId || !c.company?.trim()) continue;
    const id = companyIdFor(c.company);
    if (!known.has(id)) {
      const co = { ...blankCompany(c.company.trim()), vat: c.vat, createdAt: c.createdAt };
      known.set(id, co);
      newCompanies.push(co);
    }
    changedClients.push({ ...c, companyId: id, company: '' });
  }
  const contactCompany = new Map([...clients, ...changedClients].map(c => [c.id, c.companyId ?? '']));
  const changedDeals = deals.filter(d => !d.companyId && contactCompany.get(d.clientId)).map(d => ({ ...d, companyId: contactCompany.get(d.clientId)! }));
  return { newCompanies, changedClients, changedDeals };
}

// ---- Pipelines --------------------------------------------------------------

export interface Pipeline {
  id: string;
  name: string;
  stages: Stage[];
}
export const DEFAULT_PIPELINE_ID = 'default';
export const pipelineOf = (d: Deal) => d.pipelineId || DEFAULT_PIPELINE_ID;
export const pipelinesFromStages = (stages: Stage[]): Pipeline[] => [{ id: DEFAULT_PIPELINE_ID, name: 'Pipeline predefinita', stages }];
export const allStages = (pipelines: Pipeline[]) => pipelines.flatMap(p => p.stages);

// ---- Deal timeline ("Cronologia") ---------------------------------------------

export type TimelineOwner = 'deal' | 'client' | 'company' | 'lead' | 'task';
export type TimelineKind = 'created' | 'stage' | 'won' | 'lost' | 'reopened' | 'comment' | 'change' | 'converted';

export interface TimelineEntry {
  id: string;
  ownerType: TimelineOwner;
  ownerId: string;
  at: number;
  by: string; // employee id
  kind: TimelineKind;
  text: string;
  stageId?: string; // for 'created' and 'stage': the stage entered
}

export const timelineEntry = (ownerType: TimelineOwner, ownerId: string, by: string, kind: TimelineKind, text: string, stageId?: string): TimelineEntry => ({
  id: newId(), ownerType, ownerId, at: Date.now(), by, kind, text, ...(stageId ? { stageId } : {}),
});

/** Human-readable list of the fields that differ between two versions of a deal. */
/** What changed in a task, for its chat (Bitrix24's task history): one line per changed field. */
export function describeTaskChanges(before: Task, after: Task, names: { employee: (id: string) => string; project: (id: string) => string; task?: (id: string) => string }): string[] {
  const out: string[] = [];
  const day = (s?: string) => (s ? new Date(`${s}T12:00`).toLocaleDateString('it-IT') : 'nessuna');
  const people = (ids: string[] = []) => ids.map(names.employee).filter(Boolean).join(', ') || 'nessuno';
  const same = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every(x => b.includes(x));
  if (before.title !== after.title) out.push(`titolo: «${after.title}»`);
  if (before.status !== after.status) out.push(`stato: ${TASK_COLUMNS.find(c => c.id === after.status)?.name ?? after.status}`);
  if (before.assigneeId !== after.assigneeId) out.push(`responsabile: ${names.employee(after.assigneeId) || 'nessuno'}`);
  if ((before.startDate ?? '') !== (after.startDate ?? '')) out.push(`data d'inizio: ${day(after.startDate)}`);
  if (before.due !== after.due) out.push(`scadenza: ${day(after.due)}`);
  if (before.projectId !== after.projectId) out.push(`progetto: ${names.project(after.projectId) || 'nessuno'}`);
  if (!same(before.participantIds, after.participantIds)) out.push(`partecipanti: ${people(after.participantIds)}`);
  if (!same(before.observerIds, after.observerIds)) out.push(`osservatori: ${people(after.observerIds)}`);
  if (!same(before.dependsOn, after.dependsOn)) out.push(`dipende da: ${(after.dependsOn ?? []).map(id => `«${names.task?.(id) ?? '?'}»`).join(', ') || 'nessuno'}`);
  const ticks = (t: Task) => `${(t.checklist ?? []).filter(i => i.done).length}/${(t.checklist ?? []).length}`;
  if (ticks(before) !== ticks(after)) out.push(`checklist: ${ticks(after)} fatte`);
  return out;
}

// ---- Task dependencies -------------------------------------------------------

/** The tasks `task` still waits on: those it depends on that are not done. */
export const blockersOf = (task: Task, tasks: Task[]) =>
  (task.dependsOn ?? []).flatMap(id => tasks.filter(t => t.id === id && t.status !== 'fatto'));

/** The tasks that depend on `task` (whatever their status). */
export const dependentsOf = (task: Task, tasks: Task[]) => tasks.filter(t => t.id !== task.id && (t.dependsOn?.includes(task.id) ?? false));

/** Whether making `taskId` depend on `depId` closes a loop (A waits on B that, through others, waits on A). */
export function createsCycle(tasks: Task[], taskId: string, depId: string): boolean {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const seen = new Set<string>();
  const stack = [depId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(byId.get(id)?.dependsOn ?? []));
  }
  return false;
}

/** The open tasks that finishing `doneId` frees: it was the last thing they waited on. */
export const unblockedBy = (doneId: string, tasks: Task[]) =>
  tasks.filter(t => t.status !== 'fatto' && t.dependsOn?.includes(doneId) && blockersOf(t, tasks).every(b => b.id === doneId));

/** Copies of tasks (e.g. from a model) keep their dependencies among themselves; links to tasks not copied are dropped. */
export function copyDependencies(copies: Task[], newIdOf: Map<string, string>): Task[] {
  return copies.map(t => {
    const deps = (t.dependsOn ?? []).flatMap(id => (newIdOf.has(id) ? [newIdOf.get(id)!] : []));
    return { ...t, dependsOn: deps.length ? deps : undefined };
  });
}

// ---- Following tasks ---------------------------------------------------------

/** Gives the task to `assigneeId`. Whoever hands it to someone else starts following it (as an observer), to see how it goes. */
export function assignTask(task: Task, assigneeId: string, by: string): Task {
  const observers = (task.observerIds ?? []).filter(id => id !== assigneeId);
  if (by && assigneeId && assigneeId !== by && !observers.includes(by)) observers.push(by);
  return { ...task, assigneeId, observerIds: observers };
}

/** Starts or stops following a task (observerIds). Its assignee always follows it. */
export const followTask = (task: Task, who: string, on: boolean): Task =>
  ({ ...task, observerIds: on ? [...new Set([...(task.observerIds ?? []), who])] : (task.observerIds ?? []).filter(id => id !== who) });

/** Whose updates reach `who`: the tasks they are assigned or observe. */
export const followsTask = (task: Task, who: string) => !!who && (task.assigneeId === who || (task.observerIds?.includes(who) ?? false));

/** For each task `who` follows: its newest history entry, and how many entries by others came after `who` last looked
 *  (`seen[taskId]`, or `since` for a task never opened since following began). */
export function taskUpdates(tasks: Task[], timeline: TimelineEntry[], who: string, seen: Record<string, number>, since: number) {
  const out = new Map<string, { last?: TimelineEntry; unread: number }>();
  for (const t of tasks) if (followsTask(t, who)) out.set(t.id, { unread: 0 });
  for (const e of timeline) {
    const u = e.ownerType === 'task' ? out.get(e.ownerId) : undefined;
    if (!u) continue;
    if (!u.last || e.at > u.last.at) u.last = e;
    if (e.by !== who && e.at > (seen[e.ownerId] ?? since)) u.unread++;
  }
  return out;
}


export function describeDealChanges(before: Deal, after: Deal, names: { client: (id: string) => string; company: (id: string) => string; owner: (id: string) => string }): string[] {
  const out: string[] = [];
  const euro = (n: number) => formatEuro(n).replace(/\s/g, ' ');
  if (before.title !== after.title) out.push(`titolo: «${after.title}»`);
  if (before.amount !== after.amount) out.push(`importo: ${euro(before.amount)} → ${euro(after.amount)}`);
  if ((before.companyId ?? '') !== (after.companyId ?? '')) out.push(`azienda: ${names.company(after.companyId ?? '') || 'nessuna'}`);
  if (before.clientId !== after.clientId) out.push(`contatto: ${names.client(after.clientId) || 'nessuno'}`);
  if (before.ownerId !== after.ownerId) out.push(`responsabile: ${names.owner(after.ownerId) || 'nessuno'}`);
  if ((before.closeDate ?? '') !== (after.closeDate ?? '')) out.push(`chiusura prevista: ${after.closeDate || 'nessuna'}`);
  if ((before.dealType ?? '') !== (after.dealType ?? '')) out.push(`tipo: ${after.dealType || 'nessuno'}`);
  if ((before.recurrence ?? 'none') !== (after.recurrence ?? 'none')) out.push(`ricorrenza: ${RECURRENCE_LABELS[after.recurrence ?? 'none']}`);
  if (before.items.length !== after.items.length) out.push(`righe prodotto: ${after.items.length}`);
  return out;
}

// ---- Recurring deals ----------------------------------------------------------

const MONTHS: Record<Recurrence, number> = { none: 0, monthly: 1, quarterly: 3, yearly: 12 };

export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(y, m - 1 + months + 1, 0).getDate(); // 31 Jan + 1 month → 28/29 Feb, not 3 Mar
  return dateKey(new Date(y, m - 1 + months, Math.min(d, last)));
}

/** The renewal created when a recurring deal is won: same work, next period, back to the first stage. */
export function nextRecurrence(deal: Deal, firstStageId: string, now: Date): Deal | null {
  const rec = deal.recurrence ?? 'none';
  if (rec === 'none') return null;
  const n = MONTHS[rec];
  const start = deal.startDate || dateKey(new Date(deal.createdAt));
  return {
    ...deal,
    id: newId(),
    stageId: firstStageId,
    outcome: 'aperto',
    closedAt: undefined,
    lostReason: '',
    quoteNumber: undefined,
    quoteStatus: undefined,
    quoteDate: undefined,
    quoteValidUntil: undefined,
    quoteAcceptedAt: undefined,
    number: undefined, // the renewal gets its own Nr.
    createdAt: now.getTime(),
    startDate: addMonths(start, n),
    closeDate: deal.closeDate ? addMonths(deal.closeDate, n) : '',
    previousDealId: deal.id,
    items: deal.items.map(it => ({ ...it })),
  };
}

/** "Duplica" on a quote: a new deal with the same client, lines and terms, back at the first stage and without the old quote.
 *  Number, date and status come when it is issued, as for any quote; invoices, documents and history stay with the original (they point to its id). */
export function copyQuote(deal: Deal, firstStageId: string, now: Date): Deal {
  return {
    ...deal,
    id: newId(),
    stageId: firstStageId,
    outcome: 'aperto',
    closedAt: undefined,
    lostReason: '',
    quoteNumber: undefined,
    quoteStatus: undefined,
    quoteDate: undefined,
    quoteValidUntil: undefined,
    quoteAcceptedAt: undefined,
    number: undefined,
    previousDealId: undefined,
    createdAt: now.getTime(),
    startDate: dateKey(now),
    closeDate: '',
    items: deal.items.map(it => ({ ...it })),
  };
}

// ---- Leads ----------------------------------------------------------------------

export type LeadStatus = 'nuovo' | 'in-lavorazione' | 'qualificato' | 'convertito' | 'scartato';
export const LEAD_STATUSES: { id: LeadStatus; name: string; color: string }[] = [
  { id: 'nuovo', name: 'Nuovo', color: '#39a8ef' },
  { id: 'in-lavorazione', name: 'In lavorazione', color: '#2fc6f6' },
  { id: 'qualificato', name: 'Qualificato', color: '#47e4c2' },
  { id: 'convertito', name: 'Convertito', color: '#7bd500' },
  { id: 'scartato', name: 'Scartato', color: '#a8adb4' },
];

export interface Lead {
  id: string;
  title: string; // what they asked for
  name: string; // person
  companyName: string;
  phone: string;
  email: string;
  source: string;
  status: LeadStatus;
  ownerId: string;
  amount: number;
  notes: string;
  createdAt: number;
  convertedDealId?: string;
  discardReason?: string;
  labels?: string[]; // from LISTS.leadLabel
  custom?: Record<string, string | number | boolean>; // values of the custom fields
}

export const blankLead = (ownerId = ''): Lead => ({
  id: newId(), title: '', name: '', companyName: '', phone: '', email: '', source: '', status: 'nuovo',
  ownerId, amount: 0, notes: '', createdAt: Date.now(),
});

/** Turns a lead into a deal, with its contact and (if named) company. Reuses a company with the same name. */
export function convertLead(lead: Lead, companies: Company[], pipelineId: string, firstStageId: string, ownerId: string, now: Date) {
  let company: Company | undefined;
  let newCompany = false;
  if (lead.companyName.trim()) {
    const id = companyIdFor(lead.companyName);
    company = companies.find(c => c.id === id || normName(c.name) === normName(lead.companyName));
    if (!company) {
      company = { ...blankCompany(lead.companyName.trim()), source: lead.source, ownerId, phone: lead.name ? '' : lead.phone, email: lead.name ? '' : lead.email };
      newCompany = true;
    }
  }
  const contact: Client | undefined = lead.name.trim()
    ? {
        id: newId(), name: lead.name.trim(), company: '', companyId: company?.id ?? '', phone: lead.phone, email: lead.email,
        vat: '', notes: lead.notes, type: 'Cliente', source: lead.source, ownerId, createdAt: now.getTime(),
      }
    : undefined;
  const deal: Deal = {
    id: newId(), title: lead.title.trim() || lead.companyName.trim() || lead.name.trim() || 'Nuovo affare', amount: lead.amount,
    clientId: contact?.id ?? '', companyId: company?.id ?? '', ownerId, stageId: firstStageId, pipelineId, createdAt: now.getTime(),
    outcome: 'aperto', items: [], source: lead.source, startDate: dateKey(now), closeDate: '', dealType: '', lostReason: '', recurrence: 'none',
  };
  return {
    company: newCompany ? company : undefined,
    contact,
    deal,
    lead: { ...lead, status: 'convertito' as LeadStatus, convertedDealId: deal.id },
  };
}

// ---- Advanced analytics ---------------------------------------------------------

export type Period = 'mese' | 'trimestre' | 'anno' | 'tutto';
export const PERIOD_LABELS: Record<Period, string> = { mese: 'Questo mese', trimestre: 'Questo trimestre', anno: "Quest'anno", tutto: 'Sempre' };

/** Start timestamp of the period containing `now` (0 for "tutto"). */
export function periodStart(p: Period, now: Date): number {
  if (p === 'mese') return +new Date(now.getFullYear(), now.getMonth(), 1);
  if (p === 'trimestre') return +new Date(now.getFullYear(), now.getMonth() - (now.getMonth() % 3), 1);
  if (p === 'anno') return +new Date(now.getFullYear(), 0, 1);
  return 0;
}

/**
 * How many deals got at least as far as each stage, and the conversion from the previous stage.
 * "As far as" uses the history (a deal that went back still counts) and treats won deals as having passed every stage.
 */
export function funnel(deals: Deal[], timeline: TimelineEntry[], stages: Stage[]) {
  const index = new Map(stages.map((s, i) => [s.id, i]));
  const furthest = new Map<string, number>();
  for (const d of deals) furthest.set(d.id, d.outcome === 'vinto' ? stages.length - 1 : index.get(d.stageId) ?? -1);
  for (const t of timeline) {
    if (t.ownerType !== 'deal' || !t.stageId || !furthest.has(t.ownerId)) continue;
    const i = index.get(t.stageId);
    if (i !== undefined && i > furthest.get(t.ownerId)!) furthest.set(t.ownerId, i);
  }
  const rows = stages.map((s, i) => ({ stage: s, reached: [...furthest.values()].filter(f => f >= i).length, conversion: null as number | null }));
  rows.forEach((r, i) => (r.conversion = i === 0 ? null : rows[i - 1].reached ? r.reached / rows[i - 1].reached : null));
  const won = deals.filter(d => d.outcome === 'vinto').length;
  return { rows, won, wonRate: deals.length ? won / deals.length : null };
}

/** One row per responsible person (and one for unassigned deals), most won value first. */
export function performance(deals: Deal[], employees: Employee[]) {
  const ids = [...new Set(deals.map(d => d.ownerId))];
  return ids
    .map(id => {
      const own = deals.filter(d => d.ownerId === id);
      const won = own.filter(d => d.outcome === 'vinto');
      const lost = own.filter(d => d.outcome === 'perso');
      return {
        ownerId: id,
        name: employees.find(e => e.id === id)?.name ?? (id ? '(dipendente eliminato)' : 'Nessun responsabile'),
        count: own.length,
        won: won.length,
        lost: lost.length,
        open: own.filter(d => d.outcome === 'aperto').length,
        wonAmount: won.reduce((s, d) => s + d.amount, 0),
        conversion: won.length + lost.length ? won.length / (won.length + lost.length) : null,
      };
    })
    .sort((a, b) => b.wonAmount - a.wonAmount || b.count - a.count);
}

/** Won value per company (or per contact when there is no company), top `n`. */
export function topClients(deals: Deal[], companies: Company[], clients: Client[], n = 10) {
  const sums = new Map<string, { name: string; amount: number; count: number }>();
  for (const d of deals) {
    if (d.outcome !== 'vinto') continue;
    const key = d.companyId ? `co:${d.companyId}` : d.clientId ? `cl:${d.clientId}` : '';
    if (!key) continue;
    const name = d.companyId ? companies.find(c => c.id === d.companyId)?.name : clients.find(c => c.id === d.clientId)?.name;
    const row = sums.get(key) ?? { name: name ?? '(eliminato)', amount: 0, count: 0 };
    row.amount += d.amount;
    row.count++;
    sums.set(key, row);
  }
  return [...sums.values()].sort((a, b) => b.amount - a.amount).slice(0, n);
}

// ---- CSV (Excel-friendly: semicolon, UTF-8 with BOM) ------------------------------

export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    // Text that a spreadsheet would run as a formula gets a leading apostrophe; phone numbers and amounts do not need it.
    const s = String(v ?? '').replace(/^(?=[=@\t\r\n])|^(?=[+-](?![\d\s.,()/-]*$))/, "'");
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}

/** Parses CSV from Excel, Google Sheets or a CRM export: detects ; , or tab, handles quotes and line breaks in cells. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const firstLine = t.split(/\r?\n/, 1)[0] ?? '';
  const counts = [';', ',', '\t'].map(d => [d, firstLine.split(d).length] as const);
  const sep = counts.sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(v => v.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  if (row.some(v => v.trim())) rows.push(row);
  return rows.map(r => r.map(v => v.replace(/^'(?=[=@+\t\r\n-])/, ''))); // the apostrophe added by toCsv
}

export interface CsvField {
  key: string;
  label: string;
  aliases: string[]; // lower-case header names that map here (Italian, English, Bitrix24 export)
}

/** For each CSV column, the field it most likely is (or '' to skip). */
export function guessMapping(headers: string[], fields: CsvField[]): string[] {
  const used = new Set<string>();
  return headers.map(h => {
    const k = h.trim().toLowerCase();
    const f = fields.find(f => !used.has(f.key) && (f.label.toLowerCase() === k || f.aliases.includes(k)));
    if (f) used.add(f.key);
    return f?.key ?? '';
  });
}

/** An imported date: Excel and Bitrix24 write 31/12/2026, the CRM stores 2026-12-31; anything else becomes ''. */
export function importDate(s = ''): string {
  const m = s.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s.trim()) ? s.trim() : '';
}

/** "Italo  Morbidelli " → "Italo Morbidelli": exports pad names with double spaces. */
export const squash = (s = '') => s.replace(/\s+/g, ' ').trim();

/** One imported project row (Teamleader's project export, or a hand-made sheet). The client is resolved by the caller.
 *  People are matched to employees by name; unknown names are left out. */
export function projectFromImport(r: Record<string, string>, employees: Employee[]) {
  const people = (s = '') =>
    s.split(/[,;]/).map(n => employees.find(e => squash(e.name).toLowerCase() === squash(n).toLowerCase())?.id).filter((id): id is string => Boolean(id));
  const st = squash(r.status).toLowerCase().replace(/[\s_-]+/g, ' ');
  const status: ProjectStatus = /^(closed|chiuso|concluso|done)$/.test(st) ? 'chiuso' : /^(on hold|in attesa|sospeso)$/.test(st) ? 'in-attesa' : 'aperto';
  const bl = squash(r.billing).toLowerCase().replace(/[\s_-]+/g, ' ');
  const billing: ProjectBilling | undefined =
    /fixed|fisso/.test(bl) ? 'fisso' : /time|tempo/.test(bl) ? 'tempo' : /non (billable|fatturabile)/.test(bl) ? 'non-fatturabile' : undefined;
  const number = Number(squash(r.number));
  const price = parseAmount(r.price ?? '');
  return {
    name: squash(r.name),
    description: (r.description ?? '').trim(),
    number: Number.isInteger(number) && number > 0 ? number : undefined,
    status,
    ownerId: people(r.owner)[0] ?? '',
    participantIds: people(r.participants),
    startDate: importDate(r.startDate) || undefined,
    deadline: importDate(r.deadline),
    billing,
    price: price || undefined,
    template: /^(s[iì]|yes|true|1|x|modello|template)$/i.test(squash(r.template)) || undefined,
  };
}

/** One imported quote: the rows of one "Nr. preventivo", one row per line (Teamleader's quotations, or a hand-made sheet).
 *  Deal data comes from the first row; company and contact are resolved by the caller. */
export function quoteFromImport(rows: Record<string, string>[], employees: Employee[]) {
  const r = rows[0];
  const key = (s = '') => squash(s).toLowerCase().replace(/[\s_-]+/g, ' ');
  const st = key(r.quoteStatus);
  const quoteStatus: QuoteStatus =
    /^(accepted|accettato)$/.test(st) ? 'accettato' : /^(refused|rejected|rifiutato)$/.test(st) ? 'rifiutato' : /^(sent|inviato|expired|scaduto)$/.test(st) ? 'inviato' : 'emesso';
  const oc = key(r.outcome);
  const outcome: Outcome = /^(won|vinto)$/.test(oc) ? 'vinto' : /^(lost|perso)$/.test(oc) ? 'perso' : 'aperto';
  const items: DealItem[] = rows.filter(x => squash(x.line)).map(x => ({
    productId: '', name: squash(x.line), qty: parseAmount(x.qty ?? '') || 1, price: parseAmount(x.price ?? ''), vat: parseAmount((x.vat ?? '').replace('%', '')),
  }));
  return {
    title: squash(r.title),
    quoteNumber: squash(r.quoteNumber),
    quoteStatus,
    quoteDate: importDate(r.quoteDate) || undefined,
    quoteValidUntil: importDate(r.validUntil) || undefined,
    quoteAcceptedAt: importDate(r.acceptedAt) || undefined,
    outcome,
    ownerId: employees.find(e => key(e.name) === key(r.owner))?.id ?? '',
    items,
    amount: Math.round(items.reduce((s, i) => s + i.qty * i.price, 0) * 100) / 100,
  };
}

/** One imported task row (Teamleader's work breakdown, or a hand-made sheet). The project is resolved by the caller from `projectNumber`. */
export function taskFromImport(r: Record<string, string>, employees: Employee[]) {
  const key = (s = '') => squash(s).toLowerCase().replace(/[\s_-]+/g, ' ');
  const st = key(r.status);
  const status: TaskStatus =
    /^(done|fatto|completato)$/.test(st) ? 'fatto' : /^(in progress|in corso)$/.test(st) ? 'in-corso' : /^(on hold|in attesa)$/.test(st) ? 'in-attesa' : 'da-fare';
  const bl = key(r.billing);
  const billing: TaskBilling | undefined =
    /non (billable|fatturabile)/.test(bl) ? 'non-fatturabile' : /fixed|fisso/.test(bl) ? 'fisso' : /user|utente/.test(bl) ? 'costo-utente'
      : /work type|tipo/.test(bl) ? 'tipo-lavoro' : /custom|personalizzata/.test(bl) ? 'personalizzata' : undefined;
  const assignee = employees.find(e => key(e.name) === key((r.assignee ?? '').split(/[,;]/)[0]));
  return {
    title: squash(r.title),
    description: (r.description ?? '').trim() || undefined,
    status,
    due: importDate(r.due),
    startDate: importDate(r.startDate) || undefined,
    assigneeId: assignee?.id ?? '',
    group: squash(r.group) || undefined,
    workType: squash(r.workType) || undefined,
    billing,
  };
}

/** One imported row (CSV or Excel, e.g. Teamleader's company export) as company data. Owner and linked companies are resolved by the caller. */
export function companyFromImport(r: Record<string, string>, lists: { source: string[]; contactType: string[] }): Omit<Company, 'id' | 'ownerId'> {
  const country = (r.country ?? '').trim();
  const italian = !country || /^(it|ita|italia|italy)$/i.test(country);
  // Excel drops leading zeros from Italian postcodes: 4100 → 04100, 118 → 00118.
  const zip = r.zip && italian && /^\d{1,4}$/.test(r.zip) ? r.zip.padStart(5, '0') : r.zip ?? '';
  const street = [r.street, r.streetNumber].filter(Boolean).join(' ');
  const place = [zip, r.city].filter(Boolean).join(' ') + (r.province && r.province !== r.city ? ` (${r.province})` : '');
  const address = r.address || [street, place.trim(), italian ? '' : country].filter(Boolean).join(', ');
  const tags = (r.tags ?? '').split(/[,;]/).map(t => t.trim()).filter(Boolean);
  const pick = (list: string[], v: string) => {
    const s = v.trim().toLowerCase();
    if (!s) return '';
    return list.find(x => x.toLowerCase() === s) ?? list.find(x => s.startsWith(x.toLowerCase()) || x.toLowerCase().startsWith(s)) ?? v.trim();
  };
  // No explicit type: a tag naming one ("Cliente", "Fornitore"...) gives it, the most specific (longest) first.
  const typeFromTags = [...lists.contactType].sort((a, b) => b.length - a.length).find(t => tags.some(tag => tag.toLowerCase() === t.toLowerCase()));
  const created = (r.createdAt ?? '').match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  return {
    name: r.name.trim(),
    vat: r.vat ?? '',
    taxCode: r.taxCode ?? '',
    address,
    phone: r.phone ?? '',
    email: r.email ?? '',
    website: r.website ?? '',
    pec: r.pec ?? '',
    ateco: r.ateco ?? '',
    tags: tags.join(', '),
    type: r.type ? pick(lists.contactType, r.type) : typeFromTags ?? 'Cliente',
    source: pick(lists.source, r.source ?? ''),
    notes: [r.notes, r.referrer && `Segnalatore: ${r.referrer}`].filter(Boolean).join('\n'),
    createdAt: created ? new Date(Number(created[3]), Number(created[2]) - 1, Number(created[1])).getTime() : Date.now(),
  };
}

/** Parses an Italian or plain number: "1.500,50" → 1500.5, "1500.5" → 1500.5. */
export function parseAmount(s: string): number {
  const t = s.replace(/[€\s]/g, '');
  if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, '')); // "1.500" is fifteen hundred in Italian
  const n = /,\d{1,2}$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

// ---- Marketing ----

export interface Campaign {
  id: string;
  name: string;
  subject: string;
  sentAt: number;
  by: string; // employee id
  recipients: number;
  brevoId: number;
}

export const validEmail = (v: unknown): v is string => typeof v === 'string' && v.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v);

/** The email body from plain text: paragraphs, escaped, with the unsubscribe link Brevo fills in. */
export function campaignHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const paragraphs = text.trim().split(/\n\s*\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('\n');
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222;max-width:640px">
${paragraphs}
<hr style="border:0;border-top:1px solid #ddd;margin-top:32px">
<p style="font-size:12px;color:#777">Ricevi questa email perché hai acconsentito a ricevere le nostre comunicazioni. <a href="{{ unsubscribe }}">Cancella l'iscrizione</a></p>
</body></html>`;
}

export interface Audience { type: string; source: string; companyId: string } // '' = any

/** Who a campaign goes to: contacts with marketing consent and a valid email, matching the filters, one per address. */
export function campaignRecipients(clients: Client[], a: Audience): Client[] {
  const seen = new Set<string>();
  return clients.filter(c => {
    const email = c.email.trim().toLowerCase();
    if (!c.newsletter || !validEmail(email) || seen.has(email)) return false;
    if ((a.type && c.type !== a.type) || (a.source && c.source !== a.source) || (a.companyId && c.companyId !== a.companyId)) return false;
    seen.add(email);
    return true;
  });
}

// ---- Messenger ----

export const GENERAL_CHAT = 'tutti';

export interface Message {
  id: string;
  from: string; // employee id
  to: string; // employee id, or GENERAL_CHAT
  text: string;
  createdAt: number;
}

/** The conversation a message belongs to, seen from `me`: the general channel or the other person. */
export const conversationOf = (m: Message, me: string) => (m.to === GENERAL_CHAT ? GENERAL_CHAT : m.from === me ? m.to : m.from);

/** Messages from others newer than the last time each conversation was read. */
export function unreadByConversation(messages: Message[], me: string, lastRead: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of messages) {
    if (m.from === me) continue;
    const c = conversationOf(m, me);
    if (m.createdAt > (lastRead[c] ?? 0)) out[c] = (out[c] ?? 0) + 1;
  }
  return out;
}

// ---- Bookings ----

export interface Resource {
  id: string;
  name: string; // "Sala riunioni", "Mario (consulenze)"…
  color: string;
}

export interface Booking {
  id: string;
  resourceId: string;
  date: string; // "YYYY-MM-DD"
  start: string; // "HH:MM"
  end: string; // "HH:MM", after start
  title: string;
  clientId: string; // '' when none
  note: string;
  by: string; // employee id
}

/** The booking on the same resource and day that overlaps this one, if any (end-to-start touching is fine). */
export const bookingConflict = (bookings: Booking[], b: Booking) =>
  bookings.find(x => x.id !== b.id && x.resourceId === b.resourceId && x.date === b.date && x.start < b.end && b.start < x.end);

// ---- Flows (Incarichi › Flussi): a team receives tasks through a flow, with a set time per task ----

export type Distribution = 'coda' | 'manuale' | 'autonomo';
export const DISTRIBUTION_LABELS: Record<Distribution, string> = {
  coda: 'In coda: a turno tra i membri del team',
  manuale: "Manuale: li assegna l'amministratore del flusso",
  autonomo: 'Autonomo: se li prende chi è libero nel team',
};

export interface Flow {
  id: string;
  name: string;
  description: string;
  adminId: string; // employee who runs the flow
  team: string[]; // employee ids
  projectId: string; // tasks of the flow live in this project
  distribution: Distribution;
  days: number; // set time: a new task is due this many days after it is created
  createdAt: number;
}

/** Keeps completedAt in step with the status: set when a task becomes done, kept while it stays done, dropped when reopened. */
export function stampCompletion(t: Task, before: Task | undefined, now: number): Task {
  if (t.status !== 'fatto') {
    const { completedAt: _, ...rest } = t;
    return rest;
  }
  return { ...t, completedAt: before?.status === 'fatto' ? before.completedAt ?? t.completedAt ?? now : now };
}

/** Who gets the next task: the next team member after the last one served (queue), nobody yet otherwise. */
export function nextAssignee(flow: Flow, tasks: Task[]): string {
  if (flow.distribution !== 'coda' || flow.team.length === 0) return '';
  const last = tasks.filter(t => t.flowId === flow.id && flow.team.includes(t.assigneeId)).sort((a, b) => b.createdAt - a.createdAt)[0];
  return last ? flow.team[(flow.team.indexOf(last.assigneeId) + 1) % flow.team.length] : flow.team[0];
}

export function flowTask(flow: Flow, title: string, tasks: Task[], now: Date): Task {
  const due = new Date(now);
  due.setDate(due.getDate() + flow.days);
  return { id: newId(), projectId: flow.projectId, flowId: flow.id, title, status: 'da-fare', due: flow.days > 0 ? dateKey(due) : '', assigneeId: nextAssignee(flow, tasks), createdAt: now.getTime() };
}

/** Efficiency as in Bitrix24: tasks done by their due day, over done and overdue ones (100% when there are none). */
export function efficiency(tasks: Task[], now: Date) {
  const today = dateKey(now);
  const done = tasks.filter(t => t.status === 'fatto');
  const late = done.filter(t => t.due && t.completedAt && dateKey(new Date(t.completedAt)) > t.due);
  const overdue = tasks.filter(t => t.status !== 'fatto' && t.due && t.due < today);
  const judged = done.length + overdue.length;
  return { done, late, overdue, open: tasks.filter(t => t.status !== 'fatto'), percent: judged ? Math.round(((done.length - late.length) / judged) * 100) : 100 };
}

/** The flow's columns and its efficiency. */
export function flowStats(flow: Flow, tasks: Task[], meId: string, now: Date) {
  const own = tasks.filter(t => t.flowId === flow.id);
  const e = efficiency(own, now);
  return {
    pending: own.filter(t => t.status === 'da-fare'),
    active: own.filter(t => t.status === 'in-corso' || t.status === 'in-attesa'),
    done: e.done,
    overdue: e.overdue,
    mine: own.filter(t => t.status !== 'fatto' && t.assigneeId === meId).length,
    efficiency: e.percent,
    lastActivity: Math.max(flow.createdAt, ...own.map(t => Math.max(t.createdAt, t.completedAt ?? 0))),
  };
}

// ---- Task templates and trash ----

export interface TaskTemplate {
  id: string;
  title: string;
  projectId: string;
  assigneeId: string; // '' = whoever uses the template
  days: number; // due this many days after creation, 0 = no due date
}

export function taskFromTemplate(tpl: TaskTemplate, meId: string, now: Date): Task {
  const due = new Date(now);
  due.setDate(due.getDate() + tpl.days);
  return { id: newId(), projectId: tpl.projectId, title: tpl.title, status: 'da-fare', due: tpl.days > 0 ? dateKey(due) : '', assigneeId: tpl.assigneeId || meId, createdAt: now.getTime() };
}

/** A deleted task, kept so it can be restored. */
export interface TrashItem {
  id: string; // same as the task
  task: Task;
  deletedAt: number;
  by: string; // employee id
}

export const TRASH_DAYS = 30;
export const expiredTrash = (trash: TrashItem[], now: number) => trash.filter(t => now - t.deletedAt > TRASH_DAYS * 86_400_000);
