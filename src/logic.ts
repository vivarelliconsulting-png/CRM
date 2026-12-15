import type { Recurrence } from './crm.ts';

export interface Stage {
  id: string;
  name: string;
  color: string;
}

/** A person (contact). The old free-text `company` is replaced by `companyId` when data is normalized. */
export interface Client {
  id: string;
  name: string;
  company: string;
  companyId?: string;
  title?: string; // "Sig.", "Sig.ra", "Dott."…
  position?: string; // role inside the company
  type?: string; // see LISTS.contactType
  source?: string; // see LISTS.source
  newsletter?: boolean; // consent to marketing emails
  ownerId?: string;
  custom?: Record<string, string | number | boolean>; // values of the custom fields
  vat: string;
  phone: string;
  email: string;
  notes: string;
  createdAt: number;
}

export type Outcome = 'aperto' | 'vinto' | 'perso';

export interface DealItem {
  productId: string; // '' for a free line
  name: string;
  qty: number;
  price: number; // net unit price
  vat: number; // percentage, e.g. 22
}

export interface Deal {
  id: string;
  title: string;
  amount: number; // net; computed from items when there are any
  clientId: string; // '' when no client is linked
  ownerId: string; // responsible employee, '' when none
  stageId: string;
  createdAt: number;
  outcome: Outcome;
  closedAt?: number;
  items: DealItem[];
  quoteNumber?: string;
  pipelineId?: string; // missing on old data → DEFAULT_PIPELINE_ID
  companyId?: string;
  startDate?: string; // "YYYY-MM-DD"
  closeDate?: string; // expected close, "YYYY-MM-DD"
  dealType?: string;
  source?: string;
  lostReason?: string;
  recurrence?: Recurrence;
  previousDealId?: string; // the deal this one renews
  custom?: Record<string, string | number | boolean>; // values of the custom fields
  number?: number; // progressive "Nr.", given by numberRecords
  probability?: number; // 0-100; missing = the stage's default (dealProbability)
  cost?: number; // expected costs, for the margin
  // The deal's quote (one per deal), once issued with a quoteNumber:
  quoteStatus?: QuoteStatus; // missing = 'emesso'
  quoteDate?: string; // "YYYY-MM-DD", when it was issued
  quoteValidUntil?: string;
  quoteAcceptedAt?: string;
}

export type QuoteStatus = 'emesso' | 'inviato' | 'accettato' | 'rifiutato';
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = { emesso: 'Non inviato', inviato: 'Inviato', accettato: 'Accettato', rifiutato: 'Rifiutato' };

export interface Employee {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  createdAt: number;
  signature?: string; // appended to the emails this person sends from the CRM
  // Profile, as in Bitrix24's employee card:
  department?: string; // "Reparto"
  officePhone?: string;
  birthday?: string; // "YYYY-MM-DD"
  hiredAt?: string; // "YYYY-MM-DD", "Data di assunzione"
  city?: string;
  website?: string; // LinkedIn or personal site
  about?: string; // "Chi sei"
  interests?: string; // comma-separated
}

export interface Product {
  id: string;
  name: string;
  description: string;
  unit: string; // "pz", "ore", "mese"...
  price: number; // net
  vat: number;
  active: boolean;
}

export type DocOwner = 'client' | 'deal' | 'project' | 'company' | 'task';

/** File metadata; the bytes live in IndexedDB under the same id. */
export interface Doc {
  id: string;
  name: string;
  type: string;
  size: number;
  ownerType: DocOwner;
  ownerId: string;
  createdAt: number;
  folderId?: string; // Documents page folder, missing or '' = top level
  categoryId?: string; // coloured category, missing or '' = none
}

export interface Settings {
  meId: string; // which employee is using the app, '' when unset
  companyName: string;
  address: string;
  vat: string;
  email: string;
  phone: string;
  iban: string;
  quoteNotes: string;
  quoteCounter: number;
  monthlyTarget?: number; // team sales target per month, net €
  invoiceNotes?: string; // footer of printed invoices
  layout?: DocLayout; // look of printed quotes and invoices
  invoiceEmailSubject?: string; // template, see INVOICE_EMAIL_FIELDS
  invoiceEmailBody?: string;
}

/** Teamleader's "Layout documento": how printed quotes and invoices look. */
export interface DocLayout {
  logo?: string; // data URL, downscaled on upload
  color?: string; // accent: document title and table lines
  font?: 'sans' | 'serif';
  footer?: string; // small print at the bottom: share capital, REA, registered office...
}

export const DEFAULT_SETTINGS: Settings = {
  meId: '', companyName: '', address: '', vat: '', email: '', phone: '', iban: '',
  quoteNotes: 'Preventivo valido 30 giorni dalla data di emissione.', quoteCounter: 0,
};

export const VAT_RATES = [22, 10, 5, 4, 0];

export type ActivityType = 'chiamata' | 'email' | 'incontro' | 'compito';

export interface Activity {
  id: string;
  dealId: string; // '' while it hangs off a lead
  leadId?: string;
  type: ActivityType;
  due: string; // datetime-local value, e.g. "2026-11-05T15:30"
  note: string;
  done: boolean;
}

export type DueStatus = 'done' | 'overdue' | 'today' | 'future';

// Default pipeline, in order: the position of a stage is its progression.
export const DEFAULT_STAGES: Stage[] = [
  { id: 'nuovo', name: 'Nuovo', color: '#39a8ef' },
  { id: 'documenti', name: 'Crea documenti', color: '#2fc6f6' },
  { id: 'fattura', name: 'Fattura', color: '#55d0e0' },
  { id: 'in-corso', name: 'In corso', color: '#47e4c2' },
  { id: 'fattura-finale', name: 'Fattura finale', color: '#ffa900' },
];

// Colours the earlier, muted theme saved for the default stages → the bright ones of the current theme.
const OLD_STAGE_COLORS: Record<string, string> = {
  '#7b8fa6': '#39a8ef', '#4f8a9c': '#2fc6f6', '#3f8f74': '#55d0e0', '#8a9a3c': '#47e4c2', '#c99a1e': '#ffa900',
  '#c0703a': '#ff5752', '#a8546b': '#f7a0c0', '#7a63a6': '#a97dfa',
};
export const refreshStageColors = (stages: Stage[]) => stages.map(s => ({ ...s, color: OLD_STAGE_COLORS[s.color] ?? s.color }));

// ---- Projects -------------------------------------------------------------

export interface Project {
  id: string;
  name: string;
  description: string;
  clientId: string; // '' when not linked
  dealId: string; // '' when not linked
  deadline: string; // "YYYY-MM-DD" or ''
  createdAt: number;
  ownerId?: string; // responsible employee; missing on projects made before it existed
  status?: ProjectStatus; // missing means 'aperto'
  number?: number; // progressive "Nr.", given by numberRecords
  startDate?: string; // "YYYY-MM-DD"
  participantIds?: string[];
  billing?: ProjectBilling;
  price?: number;
  groups?: string[]; // work breakdown: ordered group names; tasks point to one by name
  template?: boolean; // Teamleader's "modello": not real work, its groups and tasks are copied into new projects
}

export type ProjectBilling = 'fisso' | 'tempo' | 'non-fatturabile';
export const PROJECT_BILLING_LABELS: Record<ProjectBilling, string> = { fisso: 'Prezzo fisso', tempo: 'Tempo e materiali', 'non-fatturabile': 'Non fatturabile' };

export type ProjectStatus = 'aperto' | 'in-attesa' | 'chiuso';
export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = { aperto: 'Aperto', 'in-attesa': 'In attesa', chiuso: 'Chiuso' };

export type TaskStatus = 'da-fare' | 'in-corso' | 'in-attesa' | 'fatto';

export interface Task {
  id: string;
  projectId: string; // '' = a standalone task, Teamleader's "Task" outside any project
  title: string;
  description?: string; // free text, e.g. Teamleader's task description
  status: TaskStatus;
  due: string; // "YYYY-MM-DD" or ''
  startDate?: string; // "YYYY-MM-DD", for the project timeline
  participantIds?: string[]; // employees who help (Bitrix24's "Partecipanti")
  observerIds?: string[]; // employees kept informed (Bitrix24's "Osservatori")
  checklist?: ChecklistItem[];
  assigneeId: string; // employee, '' when unassigned
  createdAt: number;
  flowId?: string; // the flow it came through, if any
  group?: string; // work-breakdown group of its project; missing or unknown = "Senza gruppo"
  completedAt?: number; // when it was marked done, for the flow's efficiency
  dependsOn?: string[]; // tasks of the same project that must be done first (they block this one)
  order?: number; // position inside its work-breakdown group; missing = after the ordered ones
  workType?: string; // Teamleader's "Tipo di lavoro", free text
  cost?: number; // euro
  billing?: TaskBilling;
  priority?: TaskPriority; // missing = 'B'
  creatorId?: string; // employee who created it
  duration?: number; // estimated minutes
}

export interface ChecklistItem { id: string; text: string; done: boolean }

export type TaskPriority = 'A' | 'B' | 'C'; // Teamleader's P column: A high, C low
export const formatMinutes = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;

export type TaskBilling = 'costo-utente' | 'tipo-lavoro' | 'personalizzata' | 'fisso' | 'non-fatturabile';
export const TASK_BILLING_LABELS: Record<TaskBilling, string> = {
  'costo-utente': 'Costo utente', 'tipo-lavoro': 'Tariffa tipo di lavoro', personalizzata: 'Tariffa personalizzata', fisso: 'Prezzo fisso', 'non-fatturabile': 'Non fatturabile',
};

export const TASK_COLUMNS: { id: TaskStatus; name: string; color: string }[] = [
  { id: 'da-fare', name: 'Da fare', color: '#39a8ef' },
  { id: 'in-corso', name: 'In corso', color: '#ffa900' },
  { id: 'in-attesa', name: 'In attesa', color: '#a78bfa' },
  { id: 'fatto', name: 'Fatto', color: '#47e4c2' },
];

/** Gives a progressive number (projects, deals) to records that lack one, oldest first after the highest in use; null when all have one.
 *  shortcut: two offices creating a record offline at the same moment can get the same number; upgrade to a server counter if that matters. */
export function numberRecords<T extends { id: string; createdAt: number; number?: number }>(rows: T[]): T[] | null {
  const missing = rows.filter(p => !p.number).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  if (!missing.length) return null;
  let next = Math.max(0, ...rows.map(p => p.number ?? 0));
  const given = new Map(missing.map(p => [p.id, ++next]));
  return rows.map(p => (given.has(p.id) ? { ...p, number: given.get(p.id) } : p));
}

/** Win probability in %: the one set on the deal, else won 100, lost 0, open by how far along the pipeline its stage is. */
export function dealProbability(deal: Deal, stages: Stage[]): number {
  if (deal.outcome === 'vinto') return 100;
  if (deal.outcome === 'perso') return 0;
  if (deal.probability != null) return deal.probability;
  const i = stages.findIndex(s => s.id === deal.stageId);
  return Math.round(((Math.max(i, 0) + 1) / (stages.length + 1)) * 100);
}

/** Teamleader's yearly forecast: the 12 months ("YYYY-MM") starting from the current one. */
export function forecastMonths(now: Date): string[] {
  return Array.from({ length: 12 }, (_, i) => dateKey(new Date(now.getFullYear(), now.getMonth() + i, 1)).slice(0, 7));
}

/** Forecast column of an open deal: its expected month, '' when that date is gone or missing, null when beyond the 12 months. */
export function forecastColumn(deal: Deal, months: string[]): string | null {
  const m = deal.closeDate?.slice(0, 7);
  return !m || m < months[0] ? '' : m <= months[11] ? m : null;
}

export function projectProgress(tasks: Task[], projectId: string) {
  const own = tasks.filter(t => t.projectId === projectId);
  const done = own.filter(t => t.status === 'fatto').length;
  return { done, total: own.length, ratio: own.length ? done / own.length : 0 };
}

/** Status of a date-only deadline: late once the day has passed, never for finished work. */
export function deadlineStatus(due: string, finished: boolean, now: Date): DueStatus | null {
  if (!due) return null;
  if (finished) return 'done';
  const today = dateKey(now);
  return due < today ? 'overdue' : due === today ? 'today' : 'future';
}

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  chiamata: 'Chiamata',
  email: 'Email',
  incontro: 'Incontro',
  compito: 'Compito',
};

export const OUTCOME_LABELS: Record<Outcome, string> = { aperto: 'Aperto', vinto: 'Vinto', perso: 'Perso' };

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
export const formatEuro = (n: number) => euro.format(n);

export const blankClient = (name = ''): Client => ({
  id: newId(), name, company: '', vat: '', phone: '', email: '', notes: '', createdAt: Date.now(),
});

/**
 * Data saved by the first version kept client, phone and email as text on each deal.
 * Turn those into client records (one per distinct name) and give every deal an outcome.
 */
export function migrateDeals(raw: unknown[], clients: Client[]): { deals: Deal[]; clients: Client[] } {
  const byName = new Map(clients.map(c => [c.name.trim().toLowerCase(), c]));
  const outClients = [...clients];
  const deals = raw.map(r => {
    const d = r as Deal & { client?: string; phone?: string; email?: string };
    const { client, phone, email, ...rest } = d;
    let clientId = d.clientId ?? '';
    const name = client?.trim();
    if (!clientId && name) {
      let c = byName.get(name.toLowerCase());
      if (!c) {
        c = { ...blankClient(name), phone: phone ?? '', email: email ?? '', createdAt: d.createdAt };
        byName.set(name.toLowerCase(), c);
        outClients.push(c);
      }
      clientId = c.id;
    }
    return { ...rest, clientId, outcome: d.outcome ?? 'aperto', ownerId: d.ownerId ?? '', items: d.items ?? [] } as Deal;
  });
  return { deals, clients: outClients };
}

export function stageTotals(deals: Deal[], stages: Stage[]): Record<string, { count: number; sum: number }> {
  const totals = Object.fromEntries(stages.map(s => [s.id, { count: 0, sum: 0 }]));
  for (const d of deals) {
    const t = totals[d.stageId];
    if (!t) continue;
    t.count++;
    t.sum += d.amount;
  }
  return totals;
}

/** Remove a stage; its deals move to the stage before it (or after, if it was the first). */
export function removeStage(stages: Stage[], deals: Deal[], id: string): { stages: Stage[]; deals: Deal[] } {
  const i = stages.findIndex(s => s.id === id);
  if (i < 0 || stages.length < 2) return { stages, deals };
  const target = stages[i === 0 ? 1 : i - 1].id;
  return {
    stages: stages.filter(s => s.id !== id),
    deals: deals.map(d => (d.stageId === id ? { ...d, stageId: target } : d)),
  };
}

export const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar day as "YYYY-MM-DD", the same prefix a datetime-local value starts with. */
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function dueStatus(a: Activity, now: Date): DueStatus {
  if (a.done) return 'done';
  if (new Date(a.due) < now) return 'overdue';
  return a.due.slice(0, 10) === dateKey(now) ? 'today' : 'future';
}

/** The earliest open activity of a deal (or of a lead, with by = 'leadId'), or undefined when none is open. */
export function nextActivity(activities: Activity[], id: string, by: 'dealId' | 'leadId' = 'dealId'): Activity | undefined {
  return activities
    .filter(a => a[by] === id && !a.done)
    .sort((x, y) => x.due.localeCompare(y.due))[0];
}

export function relativeTime(ts: number, now: number): string {
  const min = Math.round((now - ts) / 60000);
  if (min < 1) return 'adesso';
  if (min < 60) return `${min} min fa`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? '1 ora fa' : `${h} ore fa`;
  const g = Math.round(h / 24);
  return g === 1 ? 'ieri' : `${g} giorni fa`;
}

export function formatDue(due: string, now: Date): string {
  const d = new Date(due);
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (dateKey(d) === dateKey(now)) return `oggi ${time}`;
  if (dateKey(d) === dateKey(tomorrow)) return `domani ${time}`;
  return `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })} ${time}`;
}

/** 6 weeks × 7 days covering the month, starting on Monday. */
export function monthGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - offset + i));
}

/** Won value per calendar month, oldest first, for the `months` months ending with the current one. */
export function wonByMonth(deals: Deal[], now: Date, months = 6) {
  return Array.from({ length: months }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const won = deals.filter(d => d.outcome === 'vinto' && d.closedAt && d.closedAt >= +start && d.closedAt < +end);
    return {
      key: `${start.getFullYear()}-${pad(start.getMonth() + 1)}`,
      label: start.toLocaleDateString('it-IT', { month: 'short', year: '2-digit' }),
      sum: won.reduce((s, d) => s + d.amount, 0),
      count: won.length,
    };
  });
}

export function closingStats(deals: Deal[]) {
  const won = deals.filter(d => d.outcome === 'vinto');
  const lost = deals.filter(d => d.outcome === 'perso');
  const closed = won.length + lost.length;
  const days = won.filter(d => d.closedAt).map(d => (d.closedAt! - d.createdAt) / 86400000);
  return {
    won: won.length,
    lost: lost.length,
    winRate: closed ? won.length / closed : null,
    avgDaysToClose: days.length ? days.reduce((s, x) => s + x, 0) / days.length : null,
    avgWonValue: won.length ? won.reduce((s, d) => s + d.amount, 0) / won.length : null,
  };
}

// Browser storage: may be unavailable (private mode, blocked site data), so never let it break the app.
export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: data stays in memory for this session */
  }
}

// ---- Employees, tasks, products, quotes, documents ------------------------

export const blankEmployee = (name = ''): Employee => ({ id: newId(), name, role: '', email: '', phone: '', createdAt: Date.now() });

/** Tasks saved before employees existed kept the assignee as text: turn each distinct name into an employee. */
export function migrateTasks(raw: unknown[], employees: Employee[]): { tasks: Task[]; employees: Employee[] } {
  const byName = new Map(employees.map(e => [e.name.trim().toLowerCase(), e]));
  const out = [...employees];
  const tasks = raw.map(r => {
    const { assignee, ...rest } = r as Task & { assignee?: string };
    let assigneeId = rest.assigneeId ?? '';
    const name = assignee?.trim();
    if (!assigneeId && name) {
      let e = byName.get(name.toLowerCase());
      if (!e) {
        e = blankEmployee(name);
        byName.set(name.toLowerCase(), e);
        out.push(e);
      }
      assigneeId = e.id;
    }
    return { ...rest, assigneeId } as Task;
  });
  return { tasks, employees: out };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Net, VAT and gross of a list of lines, with VAT grouped by rate as an invoice needs it. */
export function itemTotals(items: DealItem[]) {
  const byRate = new Map<number, { base: number; tax: number }>();
  for (const it of items) {
    const base = it.qty * it.price;
    const r = byRate.get(it.vat) ?? { base: 0, tax: 0 };
    r.base += base;
    r.tax += (base * it.vat) / 100;
    byRate.set(it.vat, r);
  }
  const rates = [...byRate.entries()].sort((a, b) => b[0] - a[0]).map(([rate, v]) => ({ rate, base: round2(v.base), tax: round2(v.tax) }));
  const net = round2(rates.reduce((s, r) => s + r.base, 0));
  const vat = round2(rates.reduce((s, r) => s + r.tax, 0));
  return { net, vat, gross: round2(net + vat), rates };
}

/** Quote numbers restart every year: "2026-001", "2026-002"... */
export function nextQuoteNumber(settings: Settings, now: Date): { number: string; counter: number } {
  const year = now.getFullYear();
  const lastYear = Math.floor(settings.quoteCounter / 10000);
  const counter = lastYear === year ? settings.quoteCounter + 1 : year * 10000 + 1;
  return { number: `${year}-${String(counter % 10000).padStart(3, '0')}`, counter };
}

export const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';

/** Monday–Sunday week containing `now`, as "YYYY-MM-DD" keys. */
export function weekRange(now: Date): [string, string] {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return [dateKey(monday), dateKey(sunday)];
}

/** Phone number in the international digits-only form chat links need; Italian numbers without a prefix get +39. */
export function chatNumber(phone: string): string {
  const t = phone.trim();
  const digits = t.replace(/\D/g, '');
  if (t.startsWith('+')) return digits;
  if (digits.startsWith('00')) return digits.slice(2);
  return digits ? `39${digits}` : '';
}

/** Insert a new stage right after another one. */
export function insertStageAfter(stages: Stage[], afterId: string, stage: Stage): Stage[] {
  const i = stages.findIndex(s => s.id === afterId);
  return [...stages.slice(0, i + 1), stage, ...stages.slice(i + 1)];
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
}

const euro2 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, useGrouping: 'always' });
/** Euro with cents, for quotes. */
export const formatEuroCents = (n: number) => euro2.format(n);

// ---- Feed -----------------------------------------------------------------

export type FeedLink = { type: 'deal' | 'client' | 'project' | 'task'; id: string };

export interface FeedEvent {
  id: string;
  at: number;
  actorId: string; // employee who did it, '' when unknown
  text: string;
  link?: FeedLink;
  post?: boolean; // written by hand, not generated
}

export const FEED_LIMIT = 1000;
/** Newest first, capped so the browser storage does not grow without end. */
export const addFeed = (feed: FeedEvent[], ...events: FeedEvent[]) => [...events.reverse(), ...feed].slice(0, FEED_LIMIT);
export const feedEvent = (actorId: string, text: string, link?: FeedLink): FeedEvent => ({ id: newId(), at: Date.now(), actorId, text, link });

// ---- Automation rules -----------------------------------------------------

export const WON_TRIGGER = '__vinto__';

export interface Rule {
  id: string;
  trigger: string; // a stage id, or WON_TRIGGER
  action: 'activity' | 'project';
  activityType: ActivityType;
  days: number; // activity due this many days after the trigger, at 9:00
  note: string;
  enabled: boolean;
}

/** What the enabled rules for `trigger` create for `deal`. Pure: the caller stores the results. */
export function applyRules(rules: Rule[], trigger: string, deal: Deal, now: Date): { activities: Activity[]; projects: Project[] } {
  const out = { activities: [] as Activity[], projects: [] as Project[] };
  for (const r of rules) {
    if (!r.enabled || r.trigger !== trigger) continue;
    if (r.action === 'activity') {
      const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + r.days);
      out.activities.push({ id: newId(), dealId: deal.id, type: r.activityType, due: `${dateKey(due)}T09:00`, note: r.note, done: false });
    } else {
      out.projects.push({ id: newId(), name: deal.title, description: r.note, clientId: deal.clientId, dealId: deal.id, deadline: '', createdAt: now.getTime() });
    }
  }
  return out;
}

// ---- Knowledge base -------------------------------------------------------

export interface KbPage {
  id: string;
  title: string;
  body: string; // light markdown: "# ", "## ", "- " lines and **bold**
  updatedAt: number;
}

export type KbBlock = { kind: 'h1' | 'h2' | 'p'; text: string } | { kind: 'ul'; items: string[] };

/** Splits page text into headings, paragraphs and bullet lists; everything stays plain text (no HTML). */
export function parseBlocks(body: string): KbBlock[] {
  const blocks: KbBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: para.join(' ') });
    para = [];
  };
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line) flush();
    else if (line.startsWith('## ')) { flush(); blocks.push({ kind: 'h2', text: line.slice(3) }); }
    else if (line.startsWith('# ')) { flush(); blocks.push({ kind: 'h1', text: line.slice(2) }); }
    else if (/^[-*] /.test(line)) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'ul') last.items.push(line.slice(2));
      else blocks.push({ kind: 'ul', items: [line.slice(2)] });
    } else para.push(line);
  }
  flush();
  return blocks;
}

/** "a **b** c" → [{text:"a "}, {text:"b", bold:true}, {text:" c"}]. */
export const splitBold = (text: string) =>
  text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(s => (s.startsWith('**') && s.endsWith('**') && s.length > 4 ? { text: s.slice(2, -2), bold: true } : { text: s, bold: false }));

// ---- Backup ---------------------------------------------------------------

export interface Backup {
  app: 'crm-affari';
  version: 1;
  createdAt: number;
  data: Record<string, string>; // localStorage keys "affari.*" → raw JSON strings
  files: { id: string; type: string; data: string }[]; // document bytes, base64
}

/** Validates an imported backup file. Throws a message for the user when it is not one of ours. */
export function parseBackup(text: string): Backup {
  let b: Backup;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('Il file non è un backup valido (non è JSON).');
  }
  if (!b || b.app !== 'crm-affari' || b.version !== 1 || typeof b.data !== 'object' || !Array.isArray(b.files)) {
    throw new Error('Il file non è un backup di questo CRM.');
  }
  for (const [k, v] of Object.entries(b.data)) {
    if (!k.startsWith('affari.') || typeof v !== 'string') throw new Error(`Voce non valida nel backup: ${k}`);
    try {
      JSON.parse(v);
    } catch {
      throw new Error(`Voce danneggiata nel backup: ${k}`);
    }
  }
  for (const f of b.files) {
    if (typeof f?.id !== 'string' || typeof f.type !== 'string' || typeof f.data !== 'string') throw new Error('Un documento nel backup è danneggiato.');
  }
  return b;
}
