// Teamleader Focus → CRM import rows. The input is what server/teamleader.ts reads from Teamleader's own API
// (the same calls its web app makes): projects-v2/projects.list, projects-v2/projectLines.list, users.list, workTypes.list.
// The output uses the field keys of PROJECT_FIELDS and TASK_FIELDS, so projectFromImport and taskFromImport do the rest.

type Ref = { type?: string; id: string };
type Wrapped = Ref | { assignee?: Ref; customer?: Ref };
type Money = { amount?: number } | null;

export interface TeamleaderProject {
  id: string;
  project_key: number;
  title: string;
  description?: string | null;
  status?: string;
  start_date?: string | null;
  end_date?: string | null;
  billing_method?: string | null;
  fixed_price?: Money;
  price?: Money;
  template_status?: string;
  owners?: Wrapped[];
  assignees?: Wrapped[];
  customers?: Wrapped[];
  primary_customer?: Wrapped | null;
}
export interface TeamleaderTask {
  id: string;
  title: string;
  description?: string | null; // only from projects-v2/tasks.info: the reader adds it
  status?: string;
  group?: Ref | null;
  start_date?: string | null;
  end_date?: string | null;
  assignees?: Wrapped[];
  work_type?: Ref | null;
  billing_method?: string | null;
}
export interface TeamleaderExport {
  projects: TeamleaderProject[];
  included: { contact?: { id: string; first_name?: string; last_name?: string }[]; company?: { id: string; name: string }[] };
  users: { id: string; first_name?: string; last_name?: string }[];
  workTypes: { id: string; name: string }[];
  /** projectLines.list per project id: `data` keeps the work-breakdown order, `included` holds the groups and tasks. */
  lines: Record<string, { data: { line: Ref }[]; included?: { nextgenProjectGroup?: { id: string; title: string }[]; nextgenTask?: TeamleaderTask[] } }>;
  /** projectLines.listDependencies per project id: `blocker` must be finished before `dependent`; either can be a task or a whole group. */
  dependencies?: Record<string, { blocker: Ref; dependent: Ref; status?: string }[]>;
}

/** True when the parsed JSON looks like a Teamleader export (e.g. a chosen file is the right one). */
export const isTeamleaderExport = (x: unknown): x is TeamleaderExport =>
  !!x && typeof x === 'object' && Array.isArray((x as TeamleaderExport).projects) && typeof (x as TeamleaderExport).lines === 'object';

const name = (p?: { first_name?: string; last_name?: string }) => [p?.first_name, p?.last_name].filter(Boolean).join(' ');
const ref = (x?: Wrapped | null): Ref | undefined => (x ? ('assignee' in x && x.assignee) || ('customer' in x && x.customer) || ('id' in x ? x : undefined) || undefined : undefined);
const day = (s?: string | null) => (s ? s.slice(0, 10) : '');
const money = (m?: Money) => (m && typeof m.amount === 'number' ? String(m.amount).replace('.', ',') : '');

/** Projects (templates included, as "modelli") and their tasks in work-breakdown order, ready for the CRM's importers. */
export function teamleaderRows(x: TeamleaderExport) {
  const users = new Map(x.users.map(u => [u.id, name(u)]));
  const customers = new Map<string, string>([
    ...(x.included.contact ?? []).map(c => [c.id, name(c)] as [string, string]),
    ...(x.included.company ?? []).map(c => [c.id, c.name] as [string, string]),
  ]);
  const workTypes = new Map(x.workTypes.map(w => [w.id, w.name]));
  const people = (list?: Wrapped[]) => (list ?? []).map(w => users.get(ref(w)?.id ?? '')).filter((n): n is string => Boolean(n));

  const projects = x.projects.map(p => ({
    number: String(p.project_key),
    name: p.title,
    status: p.status ?? '',
    client: customers.get(ref(p.primary_customer)?.id ?? '') ?? (p.customers ?? []).map(c => customers.get(ref(c)?.id ?? '')).find(Boolean) ?? '',
    owner: people(p.owners)[0] ?? '',
    participants: people(p.assignees).join(', '),
    startDate: day(p.start_date),
    deadline: day(p.end_date),
    billing: p.billing_method ?? '',
    price: money(p.fixed_price ?? p.price),
    description: p.description ?? '',
    template: p.template_status && p.template_status !== 'not_a_template' ? 'sì' : '',
  }));

  const tasks: Record<string, string>[] = [];
  for (const p of x.projects) {
    const l = x.lines[p.id];
    if (!l) continue;
    const groups = new Map((l.included?.nextgenProjectGroup ?? []).map(g => [g.id, g.title]));
    const byId = new Map((l.included?.nextgenTask ?? []).map(t => [t.id, t]));
    // A group in a dependency stands for all its tasks: "group A blocks task X" = every task of A blocks X.
    const tasksOf = (r: Ref) => (r.type === 'nextgenProjectGroup' ? (l.included?.nextgenTask ?? []).filter(t => t.group?.id === r.id).map(t => t.id) : byId.has(r.id) ? [r.id] : []);
    const blockers = new Map<string, Set<string>>(); // Teamleader task id → the task ids it waits on
    for (const d of x.dependencies?.[p.id] ?? []) {
      for (const dep of tasksOf(d.dependent)) for (const b of tasksOf(d.blocker)) if (b !== dep) blockers.set(dep, (blockers.get(dep) ?? new Set()).add(b));
    }
    for (const { line } of l.data) {
      const t = line.type === 'nextgenTask' ? byId.get(line.id) : undefined;
      if (!t) continue;
      tasks.push({
        projectNumber: String(p.project_key),
        title: t.title,
        group: groups.get(t.group?.id ?? '') ?? '',
        description: (t.description ?? '').trim(),
        status: t.status ?? '',
        startDate: day(t.start_date),
        due: day(t.end_date),
        assignee: people(t.assignees).join(', '),
        workType: workTypes.get(t.work_type?.id ?? '') ?? '',
        billing: t.billing_method ?? '',
        ref: t.id, // Teamleader's id, so dependencies can point at the task
        dependsOn: [...(blockers.get(t.id) ?? [])].join(','),
      });
    }
  }
  return { projects, tasks };
}

// --- Quotes ---------------------------------------------------------------------------------------------------------
// From quotations.list / quotations.info (lines) and deals.list (customer, owner, phase, outcome). Teamleader can hold
// several quotations per deal (revisions with the same number); the CRM has one quote per deal: the accepted one, else the newest.

type Amount = { amount?: number } | null | undefined;
export interface TeamleaderQuoteLine {
  description?: string | null;
  quantity?: number;
  unit_price?: Amount;
  tax?: Ref | null;
  discount?: { type?: string; value?: number } | null;
}
export interface TeamleaderQuotesExport {
  quotations: { id: string; deal: Ref; title?: string; name?: string; status?: string; sent?: boolean; created_at?: string; accepted_at?: string | null; expiry?: { expires_after?: string | null } | null }[];
  lines: Record<string, { line_items: TeamleaderQuoteLine[] }[]>;
  deals: {
    id: string; title: string; reference?: string | null; status?: string; created_at?: string; closed_at?: string | null; estimated_closing_date?: string | null;
    lead?: { customer?: Ref | null; contact_person?: Ref | null } | null; responsible_user?: Ref | null; current_phase?: Ref | null; pipeline?: Ref | null; source?: Ref | null;
    lost_reason?: { remark?: string | null } | null;
  }[];
  included: { contact?: { id: string; first_name?: string; last_name?: string }[]; company?: { id: string; name: string }[]; user?: { id: string; first_name?: string; last_name?: string }[]; dealPhase?: { id: string; name: string }[] };
  taxRates: { id: string; rate: number }[];
  sources: { id: string; name: string }[];
  pipelines: { id: string; name: string; phases: { id: string; name: string; color?: string }[] }[];
}

export const isTeamleaderQuotesExport = (x: unknown): x is TeamleaderQuotesExport =>
  !!x && typeof x === 'object' && Array.isArray((x as TeamleaderQuotesExport).quotations) && Array.isArray((x as TeamleaderQuotesExport).deals);

/** The CRM pipeline mirroring a Teamleader pipeline: a fixed id, so importing again finds it. */
export const teamleaderPipelineId = (teamleaderId: string) => `teamleader-${teamleaderId}`;

/** Quote rows keyed as QUOTE_FIELDS (one per line, the deal's data on every row), plus pipeline, source, closeDate, closedAt and lostReason;
 *  and the Teamleader pipelines those deals use, with their phases in order. */
export function teamleaderQuoteRows(x: TeamleaderQuotesExport) {
  const person = new Map([...(x.included.contact ?? []), ...(x.included.user ?? [])].map(c => [c.id, name(c)]));
  const company = new Map((x.included.company ?? []).map(c => [c.id, c.name]));
  const phase = new Map((x.included.dealPhase ?? []).map(p => [p.id, p.name]));
  const rate = new Map(x.taxRates.map(t => [t.id, t.rate]));
  const source = new Map(x.sources.map(s => [s.id, s.name]));
  const round = (n: number) => Math.round(n * 10000) / 10000;
  // parseAmount reads "0.052" as fifty-two (an Italian thousands dot): three decimals get a fourth, "0.0520".
  const plain = (n: number) => String(round(n)).replace(/\.\d{3}$/, m => `${m}0`);
  const rows: Record<string, string>[] = [];
  const used = new Set<string>();
  for (const d of x.deals) {
    const quotes = x.quotations.filter(q => q.deal.id === d.id).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
    const q = quotes.find(q => q.status === 'accepted') ?? quotes[0];
    if (!q) continue;
    const number = d.reference || /(\d+)\s*$/.exec(q.title ?? '')?.[1] || '';
    const customer = d.lead?.customer;
    const base = {
      quoteNumber: number,
      title: d.title || q.name || '',
      company: customer?.type === 'company' ? company.get(customer.id) ?? '' : '',
      contact: person.get(d.lead?.contact_person?.id ?? '') ?? (customer?.type === 'contact' ? person.get(customer.id) ?? '' : ''),
      owner: person.get(d.responsible_user?.id ?? '') ?? '',
      stage: phase.get(d.current_phase?.id ?? '') ?? '',
      outcome: d.status ?? '',
      // "expired" is not stored in the CRM: it shows a sent quote past its date as expired by itself
      quoteStatus: q.status === 'accepted' ? 'accepted' : q.status === 'refused' ? 'refused' : q.sent ? 'sent' : '',
      quoteDate: day(q.created_at),
      validUntil: day(q.expiry?.expires_after),
      acceptedAt: day(q.accepted_at),
      pipeline: d.pipeline?.id ?? '',
      source: source.get(d.source?.id ?? '') ?? '',
      closeDate: day(d.estimated_closing_date),
      closedAt: d.closed_at ?? '',
      lostReason: d.lost_reason?.remark ?? '',
    };
    if (base.pipeline) used.add(base.pipeline);
    const items = (x.lines[q.id] ?? []).flatMap(g => g.line_items);
    if (!items.length) rows.push({ ...base, line: '', qty: '', price: '', vat: '' });
    for (const l of items) {
      const unit = l.unit_price?.amount ?? 0;
      const off = l.discount?.type === 'percentage' ? l.discount.value ?? 0 : 0; // the CRM's lines have no discount: it goes into the price
      rows.push({
        ...base,
        line: (l.description ?? '').trim(),
        qty: plain(l.quantity ?? 1),
        price: plain(unit * (1 - off / 100)),
        vat: plain((rate.get(l.tax?.id ?? '') ?? 0) * 100),
      });
    }
  }
  const pipelines = x.pipelines.filter(p => used.has(p.id)).map(p => ({ id: p.id, name: p.name, stages: p.phases.map(ph => ({ name: ph.name, color: ph.color ? `#${ph.color.replace('#', '')}` : '' })) }));
  return { rows, pipelines, deals: new Set(rows.map(r => r.quoteNumber)).size };
}
