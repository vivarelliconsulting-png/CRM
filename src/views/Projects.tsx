import { useEffect, useRef, useState } from 'react';
import { Plus, ArrowLeft, Pencil, CalendarDays, Bookmark, X, Paperclip, Eye, Lock } from 'lucide-react';
import { blockersOf, dependentsOf } from '../crm.ts';
import { INVOICE_STATE_LABELS, invoiceState, type Invoice } from '../billing.ts';
import {
  TASK_COLUMNS, projectProgress, deadlineStatus, PROJECT_STATUS_LABELS, PROJECT_BILLING_LABELS, TASK_BILLING_LABELS, load, save, dateKey, formatEuro, formatEuroCents,
  type ProjectStatus, type Client, type Deal, type Doc, type Project, type Task, type TaskStatus, type DueStatus, type Employee,
} from '../logic.ts';
import { downloadCsv, ExportButton, ImportButton } from '../Bulk.tsx';
import { PROJECT_FIELDS, notProjectFile } from '../csvFields.ts';
import { TeamleaderImportButton } from '../TeamleaderImport.tsx';
import { primaryBtn, glassBtn, panel, pageHeader, pageTitle, GlassSearch, DUE_STYLE, Avatar } from '../ui.tsx';

interface Props {
  projects: Project[];
  tasks: Task[];
  clients: Client[];
  deals: Deal[];
  employees: Employee[];
  now: Date;
  openId: string | null;
  onOpenProject: (id: string | null) => void;
  onNewProject: () => void;
  onEditProject: (project: Project) => void;
  onOpenClient: (client: Client) => void;
  onOpenDeal: (deal: Deal) => void;
  onNewTask: (projectId: string, status: TaskStatus) => void;
  onOpenTask: (task: Task) => void;
  onQuickAddTask: (projectId: string, status: TaskStatus, title: string, group?: string) => void;
  onUpdateProject: (project: Project) => void;
  invoices: Invoice[];
  onOpenInvoice: (inv: Invoice) => void;
  onMoveTask: (taskId: string, status: TaskStatus) => void;
  /** Puts the tasks in `group`, in the given order. */
  onArrangeTasks: (taskIds: string[], group: string | undefined) => void;
  onImport: (rows: Record<string, string>[]) => number;
  onImportTeamleader: (projects: Record<string, string>[], tasks: Record<string, string>[]) => string;
  canFetchTeamleader: boolean;
  docs: Doc[];
  onUploadTaskFiles: (taskId: string, files: File[]) => void;
  meId: string;
  /** Gives the task to an employee ('' = nobody). */
  onAssignTask: (taskId: string, assigneeId: string) => void;
  /** Starts or stops following the task's progress. */
  onFollowTask: (taskId: string, on: boolean) => void;
}

const formatDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const STATUS_STYLE: Record<ProjectStatus, string> = { aperto: 'bg-[#e1f5e7] text-go', 'in-attesa': 'bg-[#fff1c7] text-today', chiuso: 'bg-paper text-ink-2' };
const DUE_WORD: Record<DueStatus, string> = { overdue: 'Scaduto', today: 'Scade oggi', future: 'Scadenza', done: 'Concluso' };

export function Projects(props: Props) {
  const { projects, tasks, clients, now, openId, onOpenProject, onNewProject } = props;
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | 'tutti' | 'modelli'>('aperto');
  const [ownerFilter, setOwnerFilter] = useState(''); // '' = everyone
  const [mode, setMode] = useState<'elenco' | 'kanban' | 'timeline'>(() => load('progetti.vista', 'elenco'));
  useEffect(() => save('progetti.vista', mode), [mode]);
  // Saved filters are a personal convenience, kept in this browser like the other view preferences.
  const [saved, setSaved] = useState<SavedFilter[]>(() => load('progetti.filtriSalvati', []));
  useEffect(() => save('progetti.filtriSalvati', saved), [saved]);
  const saveCurrent = () => {
    const name = prompt('Nome del filtro')?.trim();
    if (name) setSaved(list => [...list.filter(f => f.name !== name), { name, query, status: statusFilter, ownerId: ownerFilter }]);
  };
  const apply = (f: SavedFilter) => { setQuery(f.query); setStatusFilter(f.status); setOwnerFilter(f.ownerId); };
  const clientById = new Map(clients.map(c => [c.id, c]));
  const open = projects.find(p => p.id === openId);
  if (open) return <ProjectBoard {...props} project={open} client={clientById.get(open.clientId)} />;

  const employeeById = new Map(props.employees.map(e => [e.id, e]));
  const q = query.trim().toLowerCase();
  const rows = projects
    .filter(p => (statusFilter === 'modelli') === Boolean(p.template)) // models only under "Modelli"
    .filter(p => mode === 'kanban' || statusFilter === 'tutti' || statusFilter === 'modelli' || (p.status ?? 'aperto') === statusFilter) // the board shows every status as a column
    .filter(p => !ownerFilter || p.ownerId === ownerFilter)
    .filter(p => !q || p.name.toLowerCase().includes(q) || clientById.get(p.clientId)?.name.toLowerCase().includes(q))
    .sort((a, b) => b.createdAt - a.createdAt); // newest first, as in Teamleader

  const exportRows = () =>
    downloadCsv('progetti.csv', [
      ['Nr.', 'Progetto', 'Cliente', 'Responsabile', 'Stato', 'Progresso %', 'Scadenza', 'Creato'],
      ...rows.map(p => [
        p.number ?? '', p.name, clientById.get(p.clientId)?.name ?? '', employeeById.get(p.ownerId ?? '')?.name ?? '', PROJECT_STATUS_LABELS[p.status ?? 'aperto'],
        Math.round(projectProgress(tasks, p.id).ratio * 100), p.deadline, new Date(p.createdAt).toLocaleDateString('it-IT'),
      ]),
    ]);

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Progetti</h1>
        <button onClick={onNewProject} className={primaryBtn}>
          <Plus className="w-4 h-4" aria-hidden /> Crea
        </button>
        <GlassSearch value={query} onChange={setQuery} placeholder="Cerca per nome o cliente" label="Cerca progetti" />
        <select aria-label="Stato del progetto" value={mode === 'kanban' && statusFilter !== 'modelli' ? 'tutti' : statusFilter} disabled={mode === 'kanban'} title={mode === 'kanban' ? 'Nel Kanban ogni stato è una colonna' : undefined} onChange={e => setStatusFilter(e.target.value as ProjectStatus | 'tutti' | 'modelli')} className="glass h-10 px-2 rounded font-semibold [&>option]:text-ink disabled:opacity-60">
          {Object.entries(PROJECT_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          <option value="tutti">Tutti</option>
          <option value="modelli">Modelli</option>
        </select>
        <select aria-label="Responsabile" value={ownerFilter} onChange={e => setOwnerFilter(e.target.value)} className="glass h-10 px-2 rounded font-semibold [&>option]:text-ink">
          <option value="">Tutti i responsabili</option>
          {props.employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <details className="relative">
          <summary className={`${glassBtn} list-none cursor-pointer`}>
            <Bookmark className="w-4 h-4" aria-hidden /> Filtri salvati
          </summary>
          <div className="absolute left-0 z-30 mt-1 w-64 p-2 rounded bg-surface text-ink shadow-lg">
            {saved.length === 0 && <p className="px-2 py-1 text-sm text-ink-2">Nessun filtro salvato.</p>}
            {saved.map(f => (
              <div key={f.name} className="flex items-center">
                <button onClick={() => apply(f)} className="flex-1 text-left px-2 py-1.5 rounded hover:bg-paper truncate">{f.name}</button>
                <button onClick={() => setSaved(list => list.filter(x => x.name !== f.name))} aria-label={`Elimina il filtro ${f.name}`} className="p-1.5 rounded text-ink-2 hover:bg-paper">
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>
            ))}
            <button onClick={saveCurrent} className="mt-1 w-full text-left px-2 py-1.5 rounded font-semibold text-link hover:bg-paper border-t border-line">Salva i filtri attuali…</button>
          </div>
        </details>
        <div className="glass flex rounded p-0.5" role="group" aria-label="Vista">
          {([['elenco', 'Elenco'], ['kanban', 'Kanban'], ['timeline', 'Timeline']] as const).map(([key, label]) => (
            <button key={key} onClick={() => setMode(key)} aria-pressed={mode === key} className={`h-9 px-3 rounded font-semibold ${mode === key ? 'glass-on' : 'hover:bg-white/10'}`}>{label}</button>
          ))}
        </div>
        <p className="ml-auto">{rows.length} progetti</p>
        <ExportButton onClick={exportRows} />
        <ImportButton what="progetti" fields={PROJECT_FIELDS} onImport={props.onImport} wrongFile={notProjectFile} />
        <TeamleaderImportButton canFetch={props.canFetchTeamleader} onImport={props.onImportTeamleader} />
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {projects.length === 0 ? (
          <div className={`${panel} p-10 text-center`}>
            <p className="text-lg font-semibold">Ancora nessun progetto</p>
            <p className="text-ink-2 mt-1">Crea un progetto per organizzare gli incarichi di un lavoro, da soli o collegati a un cliente.</p>
            <button onClick={onNewProject} className={`${primaryBtn} mx-auto mt-4`}>
              <Plus className="w-4 h-4" aria-hidden /> Crea progetto
            </button>
          </div>
        ) : mode === 'timeline' ? (
          <Timeline projects={rows} tasks={tasks} now={now} onOpenProject={onOpenProject} />
        ) : mode === 'kanban' ? (
          <ProjectKanban
            projects={rows}
            tasks={tasks}
            now={now}
            clientName={id => clientById.get(id)?.name}
            ownerName={id => employeeById.get(id)?.name}
            onOpenProject={onOpenProject}
            onSetStatus={(p, status) => props.onUpdateProject({ ...p, status })}
          />
        ) : (
          <div className={`${panel} overflow-x-auto`}>
            <table className="w-full min-w-[900px] text-left">
              <thead className="border-b border-line bg-[#f6f7f4] text-ink-2">
                <tr>
                  {['Nr.', 'Titolo', 'Cliente', 'Responsabile', 'Stato del progetto', 'Progresso', 'Scadenza'].map(h => (
                    <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(p => {
                  const prog = projectProgress(tasks, p.id);
                  const pct = Math.round(prog.ratio * 100);
                  const st = p.status ?? 'aperto';
                  const due = deadlineStatus(p.deadline, st === 'chiuso' || (prog.total > 0 && prog.done === prog.total), now);
                  const client = clientById.get(p.clientId);
                  const owner = employeeById.get(p.ownerId ?? '');
                  return (
                    <tr key={p.id} className="hover:bg-[#f6f7f4]">
                      <td className="px-3 py-2.5 tabular-nums text-ink-2">{p.number ?? ''}</td>
                      <td className="px-3 py-2.5">
                        <button onClick={() => onOpenProject(p.id)} className="font-semibold text-link text-left hover:underline">{p.name}</button>
                      </td>
                      <td className="px-3 py-2.5 font-semibold">{client?.name ?? <span className="text-muted font-normal">—</span>}</td>
                      <td className="px-3 py-2.5">{owner ? <span className="inline-flex items-center gap-2"><Avatar name={owner.name} size={22} />{owner.name}</span> : <span className="text-muted">—</span>}</td>
                      <td className="px-3 py-2.5">
                        <span className={`text-sm font-bold px-2 py-0.5 rounded ${STATUS_STYLE[st]}`}>{PROJECT_STATUS_LABELS[st]}</span>
                      </td>
                      <td className="px-3 py-2.5 w-48">
                        <div className="h-2 rounded-full bg-paper overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Avanzamento ${p.name}`}>
                          <div className="h-full bg-go rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-sm text-ink-2">{pct}% completato · {prog.done}/{prog.total}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        {due ? <span className={`text-sm px-2 py-0.5 rounded font-semibold whitespace-nowrap ${DUE_STYLE[due]}`}>{formatDay(p.deadline)}</span> : <span className="text-muted">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessun progetto corrisponde ai filtri.</p>}
          </div>
        )}
      </main>
    </>
  );
}

const STATUS_COLOR: Record<ProjectStatus, string> = { aperto: '#1a8442', 'in-attesa': '#a86f00', chiuso: '#5b6573' };

/** Projects as cards in one column per status; dragging a card (or its "Sposta in" menu) changes the status. */
function ProjectKanban({ projects, tasks, now, clientName, ownerName, onOpenProject, onSetStatus }: {
  projects: Project[]; tasks: Task[]; now: Date; clientName: (id: string) => string | undefined; ownerName: (id: string) => string | undefined;
  onOpenProject: (id: string) => void; onSetStatus: (p: Project, status: ProjectStatus) => void;
}) {
  const [dragOver, setDragOver] = useState<ProjectStatus | null>(null);
  const statuses = Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[];
  const move = (id: string, status: ProjectStatus) => {
    const p = projects.find(x => x.id === id);
    if (p && (p.status ?? 'aperto') !== status) onSetStatus(p, status);
  };
  return (
    <div className="flex gap-3 overflow-x-auto snap-x pb-2">
      {statuses.map(status => {
        const cards = projects.filter(p => (p.status ?? 'aperto') === status);
        return (
          <section
            key={status}
            aria-label={`${PROJECT_STATUS_LABELS[status]}, ${cards.length} progetti`}
            onDragOver={e => { e.preventDefault(); setDragOver(status); }}
            onDragLeave={() => setDragOver(s => (s === status ? null : s))}
            onDrop={e => { e.preventDefault(); move(e.dataTransfer.getData('text/plain'), status); setDragOver(null); }}
            className={`snap-start shrink-0 w-[min(85vw,320px)] md:flex-1 md:min-w-[260px] flex flex-col rounded-md p-1.5 transition-colors ${dragOver === status ? 'bg-white/15' : ''}`}
          >
            <h2 className="stage-head h-9 pl-3 pr-5 flex items-center gap-1.5 font-semibold" style={{ background: STATUS_COLOR[status] }}>
              <span className="truncate">{PROJECT_STATUS_LABELS[status]}</span>
              <span className="font-normal opacity-80">{cards.length}</span>
            </h2>
            <ul className="mt-3 flex flex-col gap-2 min-h-24">
              {cards.map(p => {
                const prog = projectProgress(tasks, p.id);
                const pct = Math.round(prog.ratio * 100);
                const due = deadlineStatus(p.deadline, status === 'chiuso' || (prog.total > 0 && prog.done === prog.total), now);
                const owner = ownerName(p.ownerId ?? '');
                const client = clientName(p.clientId);
                return (
                  <li
                    key={p.id}
                    draggable
                    onDragStart={e => e.dataTransfer.setData('text/plain', p.id)}
                    onDragEnd={() => setDragOver(null)}
                    className="rounded bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.15)] hover:shadow-[0_3px_10px_rgb(0_0_0/0.25)] cursor-grab active:cursor-grabbing px-3.5 pt-3 pb-2.5 space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <button onClick={() => onOpenProject(p.id)} className="flex-1 text-left font-semibold hover:underline">{p.name}</button>
                      {p.number != null && <span className="text-sm text-muted tabular-nums">#{p.number}</span>}
                    </div>
                    {client && <p className="text-sm text-ink-2 truncate">{client}</p>}
                    <div>
                      <div className="h-1.5 rounded-full bg-paper overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Avanzamento ${p.name}`}>
                        <div className="h-full bg-go rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-xs text-ink-2">{pct}% · {prog.done}/{prog.total} incarichi</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {owner && <span title={owner}><Avatar name={owner} size={22} /></span>}
                      {due && <span className={`text-xs px-1.5 py-0.5 rounded font-semibold whitespace-nowrap ${DUE_STYLE[due]}`}>{formatDay(p.deadline)}</span>}
                      <select
                        value={status}
                        onChange={e => move(p.id, e.target.value as ProjectStatus)}
                        aria-label={`Sposta ${p.name} in`}
                        className="ml-auto h-7 px-1 rounded border border-line bg-surface text-xs text-ink-2"
                      >
                        {statuses.map(s => <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>)}
                      </select>
                    </div>
                  </li>
                );
              })}
              {cards.length === 0 && <li className="rounded border border-dashed border-white/40 px-3 py-6 text-center text-sm text-white/80">Trascina qui un progetto</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

interface SavedFilter { name: string; query: string; status: ProjectStatus | 'tutti' | 'modelli'; ownerId: string }

const DAY = 86400000;

/** Gantt-style timeline: each project is a bar from its creation to its deadline (open-ended ones run to today). */
/** Axis from the first of the earliest month to the end of the latest month (today included): `pct` places a time on it. */
function monthAxis(times: number[], now: Date) {
  const first = new Date(Math.min(now.getTime(), ...times));
  const from = new Date(first.getFullYear(), first.getMonth(), 1).getTime();
  const last = new Date(Math.max(now.getTime(), ...times));
  const to = new Date(last.getFullYear(), last.getMonth() + 1, 1).getTime();
  const months: Date[] = [];
  for (let d = new Date(from); d.getTime() < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(d);
  return { pct: (t: number) => ((t - from) / (to - from)) * 100, months };
}

function MonthHeader({ label, months, pct }: { label: string; months: Date[]; pct: (t: number) => number }) {
  return (
    <div className="flex border-b border-line bg-[#f6f7f4] text-sm font-semibold text-ink-2">
      <div className="w-64 shrink-0 px-3 py-2">{label}</div>
      <div className="relative flex-1 h-9">
        {months.map(m => (
          <span key={m.getTime()} className="absolute top-0 h-full border-l border-line pl-1.5 pt-2 capitalize whitespace-nowrap" style={{ left: `${pct(m.getTime())}%` }}>
            {m.toLocaleDateString('it-IT', { month: 'short', year: '2-digit' })}
          </span>
        ))}
      </div>
    </div>
  );
}

function Timeline({ projects, tasks, now, onOpenProject }: { projects: Project[]; tasks: Task[]; now: Date; onOpenProject: (id: string) => void }) {
  if (!projects.length) return <p className="text-white/85">Nessun progetto corrisponde ai filtri.</p>;
  const bars = projects.map(p => {
    const start = p.startDate ? new Date(`${p.startDate}T00:00`).getTime() : new Date(new Date(p.createdAt).toDateString()).getTime();
    const end = Math.max(start + DAY, p.deadline ? new Date(`${p.deadline}T23:59`).getTime() : now.getTime());
    return { p, start, end, prog: projectProgress(tasks, p.id) };
  });
  const { pct, months } = monthAxis([...bars.map(b => b.start), ...bars.map(b => b.end)], now);

  return (
    <div className={`${panel} overflow-x-auto`}>
      <div style={{ minWidth: Math.max(900, months.length * 90) }}>
        <MonthHeader label="Progetto" months={months} pct={pct} />
        <ul className="divide-y divide-line">
          {bars.map(({ p, start, end, prog }) => {
            const late = Boolean(p.deadline) && p.deadline < dateKey(now) && (p.status ?? 'aperto') !== 'chiuso';
            const done = Math.round(prog.ratio * 100);
            const endLabel = p.deadline ? `scadenza ${new Date(end).toLocaleDateString('it-IT')}` : 'senza scadenza';
            return (
              <li key={p.id} className="flex items-center hover:bg-[#f6f7f4]">
                <button onClick={() => onOpenProject(p.id)} className="w-64 shrink-0 px-3 py-2.5 text-left font-semibold text-link hover:underline truncate">
                  {p.number ? `${p.number} · ` : ''}{p.name}
                </button>
                <div className="relative flex-1 h-10">
                  <span className="absolute top-0 h-full w-px bg-late/60" style={{ left: `${pct(now.getTime())}%` }} aria-hidden />
                  <button
                    onClick={() => onOpenProject(p.id)}
                    title={`${new Date(start).toLocaleDateString('it-IT')} → ${endLabel} · ${done}%`}
                    aria-label={`${p.name}: ${done}% completato, ${endLabel}${late ? ', in ritardo' : ''}`}
                    className={`absolute top-2 h-6 rounded overflow-hidden ${late ? 'bg-[#fbe5e1] ring-1 ring-late' : 'bg-[#dbeafb]'} ${p.deadline ? '' : 'opacity-70'}`}
                    style={{ left: `${pct(start)}%`, width: `${Math.max(pct(end) - pct(start), 0.5)}%` }}
                  >
                    <span className="block h-full bg-go/70" style={{ width: `${done}%` }} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function ProjectBoard(props: Props & { project: Project; client?: Client }) {
  const { project, client, tasks, deals, employees, now, onOpenProject, onEditProject, onOpenClient, onOpenDeal, onNewTask, onOpenTask, onQuickAddTask, onMoveTask } = props;
  const [tab, setTab] = useState<'lavoro' | 'timeline' | 'kanban' | 'fatture'>('lavoro');
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);
  const [quickAdd, setQuickAdd] = useState<TaskStatus | null>(null);
  const own = tasks.filter(t => t.projectId === project.id);
  const deal = deals.find(d => d.id === project.dealId);
  const prog = projectProgress(tasks, project.id);
  const employeeById = new Map(employees.map(e => [e.id, e]));
  // Invoices of the linked deal; without a deal, those of the client.
  const invoices = props.invoices.filter(inv => (project.dealId ? inv.dealId === project.dealId : Boolean(project.clientId) && inv.clientId === project.clientId));
  const billed = invoices.filter(inv => inv.status === 'emessa').reduce((s, inv) => s + invoiceState(inv, now).gross, 0);
  const people = (ids: string[]) => ids.map(id => employeeById.get(id)).filter(e => e !== undefined);
  const details: [string, React.ReactNode][] = [
    ['Responsabile', people([project.ownerId ?? '']).map(e => e.name).join(', ') || '—'],
    ['Partecipanti', people(project.participantIds ?? []).map(e => e.name).join(', ') || '—'],
    ['Cliente', client ? <button onClick={() => onOpenClient(client)} className="text-link hover:underline">{client.name}</button> : '—'],
    ['Affare', deal ? <button onClick={() => onOpenDeal(deal)} className="text-link hover:underline">{deal.title}</button> : '—'],
    ["Data d'inizio", project.startDate ? formatDay(project.startDate) : '—'],
    ['Data di fine', project.deadline ? formatDay(project.deadline) : '—'],
    ['Metodo di fatturazione', project.billing ? PROJECT_BILLING_LABELS[project.billing] : '—'],
    ['Prezzo', project.price != null ? formatEuro(project.price) : '—'],
    ['Fatturato', formatEuro(billed)],
  ];

  return (
    <>
      <header className={pageHeader}>
        {project.number && <span className="glass h-8 px-2 rounded font-semibold flex items-center tabular-nums">{project.number}</span>}
        <button onClick={() => onOpenProject(null)} className={`${glassBtn} w-10 justify-center px-0`} aria-label="Torna ai progetti">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className={pageTitle}>{project.name}</h1>
        <button onClick={() => onNewTask(project.id, 'da-fare')} className={primaryBtn}>
          <Plus className="w-4 h-4" aria-hidden /> Incarico
        </button>
        <button onClick={() => onEditProject(project)} className={glassBtn}>
          <Pencil className="w-4 h-4" aria-hidden /> Modifica progetto
        </button>
        <span className="ml-auto tabular-nums">{prog.done}/{prog.total} fatti</span>
      </header>

      <dl className={`${panel} mx-4 sm:mx-6 mb-3 p-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3`}>
        {details.map(([k, v]) => (
          <div key={k} className="flex gap-3">
            <dt className="w-44 shrink-0 font-semibold">{k}</dt>
            <dd className="text-ink-2 min-w-0">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="px-4 sm:px-6 pb-3 text-white">
        <div className="glass inline-flex rounded p-0.5" role="group" aria-label="Sezione del progetto">
          {([['lavoro', `Suddivisione del lavoro ${own.length}`], ['timeline', 'Timeline'], ['kanban', 'Kanban'], ['fatture', `Fatture ${invoices.length}`]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)} aria-pressed={tab === key} className={`h-9 px-3 rounded font-semibold ${tab === key ? 'glass-on' : 'hover:bg-white/10'}`}>{label}</button>
          ))}
        </div>
      </div>

      {tab === 'lavoro' && <WorkBreakdown {...props} own={own} employeeById={employeeById} />}
      {tab === 'timeline' && <TaskTimeline project={project} own={own} now={now} onOpenTask={onOpenTask} />}
      {tab === 'fatture' && (
        <main className="flex-1 px-4 sm:px-6 pb-6">
          <div className={`${panel} overflow-x-auto`}>
            <table className="w-full min-w-[700px] text-left">
              <thead className="border-b border-line bg-[#f6f7f4] text-ink-2">
                <tr>{['Numero', 'Data', 'Totale', 'Da incassare', 'Stato'].map(h => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {invoices.map(inv => {
                  const st = invoiceState(inv, now);
                  return (
                    <tr key={inv.id} className="hover:bg-[#f6f7f4]">
                      <td className="px-3 py-2.5"><button onClick={() => props.onOpenInvoice(inv)} className="font-semibold text-link hover:underline">{inv.number || 'Bozza'}</button></td>
                      <td className="px-3 py-2.5 text-ink-2">{inv.date ? formatDay(inv.date) : '—'}</td>
                      <td className="px-3 py-2.5 tabular-nums">{formatEuro(st.gross)}</td>
                      <td className="px-3 py-2.5 tabular-nums">{formatEuro(st.due)}</td>
                      <td className="px-3 py-2.5">{INVOICE_STATE_LABELS[st.state]}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {invoices.length === 0 && (
              <p className="px-4 py-8 text-center text-muted">
                {project.dealId || project.clientId ? 'Nessuna fattura per questo progetto.' : 'Collega un affare o un cliente al progetto per vederne le fatture.'}
              </p>
            )}
          </div>
        </main>
      )}
      {tab === 'kanban' && (
      <main className="flex-1 flex overflow-x-auto px-4 sm:px-6 pb-6 snap-x scroll-px-4 sm:scroll-px-6">
        {TASK_COLUMNS.map((col, i) => {
          const cards = own.filter(t => t.status === col.id).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
          return (
            <section
              key={col.id}
              aria-label={`${col.name}, ${cards.length} incarichi`}
              onDragOver={e => {
                e.preventDefault();
                setDragOver(col.id);
              }}
              onDragLeave={() => setDragOver(s => (s === col.id ? null : s))}
              onDrop={e => {
                e.preventDefault();
                onMoveTask(e.dataTransfer.getData('text/plain'), col.id);
                setDragOver(null);
              }}
              className={`snap-start shrink-0 w-[min(85vw,320px)] flex flex-col px-1.5 ${i > 0 ? 'border-l border-dashed border-white/25' : ''} ${
                dragOver === col.id ? 'bg-white/10' : ''
              }`}
            >
              <h2 className="stage-head h-9 pl-3 pr-5 flex items-center gap-1.5 font-semibold" style={{ background: col.color }}>
                {col.name} <span className="font-normal opacity-80">{cards.length}</span>
              </h2>

              {quickAdd === col.id ? (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    const title = String(new FormData(e.currentTarget).get('title')).trim();
                    if (title) onQuickAddTask(project.id, col.id, title);
                    setQuickAdd(null);
                  }}
                  className="my-3 p-2.5 rounded bg-surface space-y-2"
                >
                  <input name="title" autoFocus required placeholder="Titolo incarico" aria-label="Titolo incarico" className="w-full h-9 px-2 rounded border border-line"
                    onKeyDown={e => e.key === 'Escape' && setQuickAdd(null)} />
                  <div className="flex gap-2">
                    <button className="h-9 px-3 rounded bg-go text-white font-semibold">Aggiungi</button>
                    <button type="button" onClick={() => setQuickAdd(null)} className="h-9 px-3 rounded text-ink-2 hover:bg-paper">Annulla</button>
                  </div>
                </form>
              ) : (
                <button onClick={() => setQuickAdd(col.id)} aria-label={`Incarico rapido in ${col.name}`} className="glass glass-hover my-3 h-9 rounded flex items-center justify-center gap-1.5 text-white">
                  <Plus className="w-4 h-4" aria-hidden /> Incarico rapido
                </button>
              )}

              <ul className="flex flex-col gap-2 min-h-24">
                {cards.map(t => {
                  const status = deadlineStatus(t.due, t.status === 'fatto', now);
                  const owner = employeeById.get(t.assigneeId);
                  return (
                    <li
                      key={t.id}
                      draggable
                      onDragStart={e => e.dataTransfer.setData('text/plain', t.id)}
                      className="rounded bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.15)] hover:shadow-[0_3px_10px_rgb(0_0_0/0.25)] cursor-grab active:cursor-grabbing px-3.5 py-3"
                    >
                      <button onClick={() => onOpenTask(t)} className={`block text-left hover:underline ${t.status === 'fatto' ? 'text-muted line-through' : 'text-ink'}`}>
                        {t.title}
                      </button>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        {status && (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${DUE_STYLE[status]}`}>
                            <CalendarDays className="w-3.5 h-3.5" aria-hidden />
                            {status === 'overdue' && <span className="sr-only">Scaduto:</span>}
                            {formatDay(t.due)}
                          </span>
                        )}
                        {owner && (
                          <span className="ml-auto inline-flex items-center gap-1.5 text-ink-2">
                            {owner.name} <Avatar name={owner.name} size={24} />
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
                {cards.length === 0 && <li className="text-sm text-white/75 px-1 py-3 text-center">Trascina qui un incarico</li>}
              </ul>
            </section>
          );
        })}
      </main>
      )}
    </>
  );
}

/** Teamleader's "Suddivisione del lavoro": the project's tasks in named groups, each with its own progress. */
/** Work-breakdown order: each group in the project's order, then the tasks with no (known) group under ''. */
function taskSections(groups: string[], own: Task[]) {
  const ordered = [...own].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.createdAt - b.createdAt);
  const sections = groups.map(name => ({ name, list: ordered.filter(t => t.group === name) }));
  const loose = ordered.filter(t => !t.group || !groups.includes(t.group));
  if (loose.length || !groups.length) sections.push({ name: '', list: loose });
  return sections;
}

/** The project's tasks on a calendar: one bar per task from its start to its due date, in work-breakdown order. */
function TaskTimeline({ project, own, now, onOpenTask }: { project: Project; own: Task[]; now: Date; onOpenTask: (t: Task) => void }) {
  const day = (s: string, end = false) => new Date(`${s}T${end ? '23:59' : '00:00'}`).getTime();
  // With only one of the two dates, a one-day bar on it.
  const span = (t: Task) => {
    const start = day(t.startDate || t.due);
    return { start, end: Math.max(start + DAY - 1, day(t.due || t.startDate || '', true)) };
  };
  const dated = own.filter(t => t.startDate || t.due);
  if (!dated.length) return <p className="px-4 sm:px-6 text-white/85">Nessun task ha una data d'inizio o una scadenza: aggiungile dalla scheda del task.</p>;
  const { pct, months } = monthAxis(dated.flatMap(t => Object.values(span(t))), now);
  const today = dateKey(now);
  const fmt = (s?: string) => (s ? new Date(`${s}T12:00`).toLocaleDateString('it-IT') : '—');
  const grouped = (project.groups?.length ?? 0) > 0;
  return (
    <main className="flex-1 px-4 sm:px-6 pb-6">
      <div className={`${panel} overflow-x-auto`}>
        <div style={{ minWidth: Math.max(900, months.length * 90) }}>
          <MonthHeader label="Task" months={months} pct={pct} />
          {taskSections(project.groups ?? [], own).filter(sec => sec.list.length).map(sec => (
            <section key={sec.name} aria-label={sec.name || 'Senza gruppo'}>
              {grouped && <h3 className="px-3 py-1.5 bg-[#f6f7f4] border-b border-line text-sm font-semibold text-ink-2">{sec.name || 'Senza gruppo'}</h3>}
              <ul className="divide-y divide-line border-b border-line">
                {sec.list.map(t => {
                  const done = t.status === 'fatto';
                  const late = !done && Boolean(t.due) && t.due < today;
                  const label = `${t.title}: inizio ${fmt(t.startDate)}, scadenza ${fmt(t.due)}${done ? ', fatto' : late ? ', in ritardo' : ''}`;
                  const bar = t.startDate || t.due ? span(t) : null;
                  return (
                    <li key={t.id} className="flex items-center hover:bg-[#f6f7f4]">
                      <button onClick={() => onOpenTask(t)} className={`w-64 shrink-0 px-3 py-2 text-left font-semibold text-link hover:underline truncate ${done ? 'line-through opacity-70' : ''}`}>{t.title}</button>
                      <div className="relative flex-1 h-12">
                        <span className="absolute top-0 h-full w-px bg-late/60" style={{ left: `${pct(now.getTime())}%` }} aria-hidden />
                        {bar ? (
                          <>
                            {/* Dates above the bar; near the right edge they end at the bar instead of starting there. */}
                            <span
                              aria-hidden
                              className={`absolute top-0.5 text-xs tabular-nums whitespace-nowrap ${late ? 'text-late font-semibold' : 'text-ink-2'}`}
                              style={pct(bar.start) > 75 ? { right: `${100 - pct(bar.end)}%` } : { left: `${pct(bar.start)}%` }}
                            >
                              {t.startDate && t.due && t.startDate !== t.due ? `${fmt(t.startDate)} → ${fmt(t.due)}` : t.due ? `scadenza ${fmt(t.due)}` : `inizio ${fmt(t.startDate)}`}
                            </span>
                            <button
                              onClick={() => onOpenTask(t)}
                              aria-label={label}
                              className={`absolute top-5 h-5 rounded ${done ? 'bg-go/70' : late ? 'bg-[#fbe5e1] ring-1 ring-late' : 'bg-[#dbeafb] ring-1 ring-[#9cc6f0]'}`}
                              style={{ left: `${pct(bar.start)}%`, width: `${Math.max(pct(bar.end) - pct(bar.start), 0.5)}%` }}
                            />
                          </>
                        ) : (
                          <span className="absolute left-2 top-3.5 text-sm text-ink-2">senza date</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

function WorkBreakdown({ project, own, employeeById, employees, meId, now, onOpenTask, onMoveTask, onQuickAddTask, onUpdateProject, onArrangeTasks, docs, onUploadTaskFiles, onAssignTask, onFollowTask }: Props & { project: Project; own: Task[]; employeeById: Map<string, Employee> }) {
  const groups = project.groups ?? [];
  const [adding, setAdding] = useState<string | null>(null); // group name ('' = no group) with the inline form open
  const [dragOver, setDragOver] = useState<string | null>(null); // group being hovered while dragging a task
  const [rowOver, setRowOver] = useState<{ id: string; after: boolean; files?: boolean } | null>(null); // drop line above/below a task, or files over it
  const filePicker = useRef<HTMLInputElement>(null);
  const [pickFor, setPickFor] = useState(''); // task the file picker attaches to
  const fileCount = new Map<string, number>();
  for (const d of docs) if (d.ownerType === 'task') fileCount.set(d.ownerId, (fileCount.get(d.ownerId) ?? 0) + 1);
  const sections = taskSections(groups, own);
  const staff = [...employees].sort((a, b) => a.name.localeCompare(b.name));

  /** Moves the dragged task into `list` (the group `name`) at position `at`, or at the end. */
  const drop = (e: React.DragEvent, name: string, list: Task[], at = list.length) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(null);
    setRowOver(null);
    const id = e.dataTransfer.getData('text/plain');
    if (!own.some(t => t.id === id)) return;
    const ids = list.map(t => t.id);
    const from = ids.indexOf(id);
    if (from >= 0) { ids.splice(from, 1); if (from < at) at--; }
    ids.splice(at, 0, id);
    onArrangeTasks(ids, name || undefined);
  };

  const addGroup = () => {
    const name = prompt('Nome del gruppo')?.trim();
    if (name && !groups.includes(name)) onUpdateProject({ ...project, groups: [...groups, name] });
  };

  return (
    <main className="flex-1 px-4 sm:px-6 pb-6 space-y-3">
      <input
        ref={filePicker}
        type="file"
        multiple
        hidden
        onChange={e => {
          if (pickFor && e.target.files?.length) onUploadTaskFiles(pickFor, [...e.target.files]);
          e.target.value = '';
        }}
      />
      <button onClick={addGroup} className={glassBtn}>
        <Plus className="w-4 h-4" aria-hidden /> Aggiungi gruppo
      </button>
      <div aria-hidden className="hidden md:flex items-center gap-3 px-3 text-xs font-semibold uppercase text-muted">
        <span className="w-4" />
        <span className="flex-1 min-w-40">Titolo</span>
        <span className="w-40">Responsabile</span>
        <span className="w-24">Stato</span>
        <span className="w-28">Data di fine</span>
        <span className="w-32">Tipo di lavoro</span>
        <span className="w-24 text-right">Costo</span>
        <span className="w-40">Metodo di fatturazione</span>
        <span className="w-24" />
      </div>
      {sections.map(({ name, list }) => {
        const done = list.filter(t => t.status === 'fatto').length;
        const pct = list.length ? Math.round((done / list.length) * 100) : 0;
        const cost = list.reduce((sum, t) => sum + (t.cost ?? 0), 0);
        return (
          <section
            key={name || '~'}
            aria-label={name || 'Senza gruppo'}
            onDragOver={e => { e.preventDefault(); setDragOver(name); }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { setDragOver(s => (s === name ? null : s)); setRowOver(null); } }}
            onDrop={e => drop(e, name, list)}
            className={`${panel} overflow-hidden ${dragOver === name ? 'ring-2 ring-link' : ''}`}
          >
            <header className="flex flex-wrap items-center gap-3 px-3 py-2.5 bg-[#f6f7f4] border-b border-line">
              <h2 className="font-semibold text-lg">{name || 'Senza gruppo'}</h2>
              <span className="text-sm text-ink-2 tabular-nums">{list.length && done === list.length ? 'Fatto!' : `${pct}% completato · ${done}/${list.length}`}</span>
              <div className="w-32 h-2 rounded-full bg-paper overflow-hidden" aria-hidden>
                <div className="h-full bg-go rounded-full" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-sm text-ink-2 tabular-nums">Costo {formatEuroCents(cost)}</span>
              {name && (
                <button
                  onClick={() => confirm(`Eliminare il gruppo «${name}»? I suoi incarichi restano nel progetto, senza gruppo.`) && onUpdateProject({ ...project, groups: groups.filter(g => g !== name) })}
                  aria-label={`Elimina il gruppo ${name}`}
                  className="ml-auto p-1.5 rounded text-ink-2 hover:bg-paper"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              )}
            </header>
            <ul className="divide-y divide-line">
              {list.map((t, i) => {
                const due = deadlineStatus(t.due, t.status === 'fatto', now);
                const owner = employeeById.get(t.assigneeId);
                return (
                  <li
                    key={t.id}
                    draggable
                    onDragStart={e => e.dataTransfer.setData('text/plain', t.id)}
                    onDragEnd={() => { setDragOver(null); setRowOver(null); }}
                    onDragOver={e => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setRowOver({ id: t.id, after: e.clientY > r.top + r.height / 2, files: e.dataTransfer.types.includes('Files') });
                    }}
                    onDrop={e => {
                      // Files from the computer are attached to this task; a dragged task is moved here.
                      if (e.dataTransfer.files.length) {
                        e.preventDefault();
                        e.stopPropagation();
                        setDragOver(null);
                        setRowOver(null);
                        onUploadTaskFiles(t.id, [...e.dataTransfer.files]);
                      } else drop(e, name, list, i + (rowOver?.id === t.id && rowOver.after ? 1 : 0));
                    }}
                    className={`flex flex-wrap items-center gap-3 px-3 py-2 hover:bg-[#f6f7f4] cursor-grab active:cursor-grabbing ${
                      rowOver?.id !== t.id ? '' : rowOver.files ? 'bg-[#e6f1fb] shadow-[inset_0_0_0_2px_var(--color-link)]' : rowOver.after ? 'shadow-[inset_0_-2px_0_var(--color-link)]' : 'shadow-[inset_0_2px_0_var(--color-link)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={t.status === 'fatto'}
                      onChange={e => onMoveTask(t.id, e.target.checked ? 'fatto' : 'da-fare')}
                      aria-label={`Completato: ${t.title}`}
                      className="w-4 h-4 accent-[#2067b0]"
                    />
                    <span className="flex-1 min-w-40 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <button onClick={() => onOpenTask(t)} className={`text-left hover:underline ${t.status === 'fatto' ? 'text-muted line-through' : 'text-ink'}`}>{t.title}</button>
                      {(() => {
                        // Who stops whom: a blocked task names what it waits on; an open one that others wait on says how many.
                        const waiting = t.status === 'fatto' ? [] : blockersOf(t, own);
                        const holding = t.status === 'fatto' ? [] : dependentsOf(t, own).filter(d => d.status !== 'fatto');
                        return (
                          <>
                            {waiting.length > 0 && (
                              <button onClick={() => onOpenTask(t)} title={`Bloccato: aspetta ${waiting.map(w => `«${w.title}»`).join(', ')}`}
                                className="inline-flex items-center gap-1 px-1.5 rounded bg-[#fde8e7] text-late text-xs font-semibold">
                                <Lock className="w-3 h-3" aria-hidden />
                                Aspetta {waiting.length === 1 ? `«${waiting[0].title.length > 30 ? `${waiting[0].title.slice(0, 30)}…` : waiting[0].title}»` : `${waiting.length} incarichi`}
                              </button>
                            )}
                            {holding.length > 0 && (
                              <span title={`Blocca ${holding.map(h => `«${h.title}»`).join(', ')}`} className="px-1.5 rounded bg-[#fff1c7] text-today text-xs font-semibold">
                                Blocca {holding.length}
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </span>
                    <select
                      value={owner ? t.assigneeId : ''}
                      onChange={e => onAssignTask(t.id, e.target.value)}
                      aria-label={`Responsabile di ${t.title}`}
                      className={`w-40 h-7 px-1 rounded border border-line bg-white text-sm truncate ${owner ? '' : 'text-muted'}`}
                    >
                      <option value="">Non assegnato</option>
                      {staff.map(e => <option key={e.id} value={e.id}>{e.name}{e.id === meId ? ' (tu)' : ''}</option>)}
                    </select>
                    <select
                      value={t.status}
                      onChange={e => onMoveTask(t.id, e.target.value as TaskStatus)}
                      aria-label={`Stato di ${t.title}`}
                      className="w-24 h-7 px-1 rounded border border-line bg-white text-sm"
                      style={{ borderLeft: `4px solid ${TASK_COLUMNS.find(c => c.id === t.status)?.color}` }}
                    >
                      {TASK_COLUMNS.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <span className="w-28 text-sm">{due ? <span className={`px-2 py-0.5 rounded font-semibold ${DUE_STYLE[due]}`}>{formatDay(t.due)}</span> : '—'}</span>
                    <span className="w-32 text-sm truncate">{t.workType ?? '—'}</span>
                    <span className="w-24 text-sm text-right tabular-nums">{formatEuroCents(t.cost ?? 0)}</span>
                    <span className="w-40 text-sm truncate">{t.billing ? TASK_BILLING_LABELS[t.billing] : '—'}</span>
                    <span className="w-24 flex items-center justify-end gap-0.5 text-sm">
                      {fileCount.get(t.id) ? (
                        <button onClick={() => onOpenTask(t)} className="px-1 rounded text-link font-semibold hover:underline" aria-label={`${fileCount.get(t.id)} file allegati a ${t.title}: apri`}>
                          {fileCount.get(t.id)}
                        </button>
                      ) : null}
                      {meId && t.assigneeId !== meId && (() => {
                        const following = t.observerIds?.includes(meId) ?? false;
                        return (
                          <button
                            onClick={() => onFollowTask(t.id, !following)}
                            aria-pressed={following}
                            title={following ? 'Lo segui: i suoi aggiornamenti ti arrivano in Task › Che seguo. Clicca per smettere.' : "Segui l'andamento di questo incarico"}
                            aria-label={following ? `Smetti di seguire ${t.title}` : `Segui ${t.title}`}
                            className={`p-1.5 rounded hover:bg-paper ${following ? 'text-link' : 'text-ink-2 opacity-50 hover:opacity-100 hover:text-link'}`}
                          >
                            <Eye className="w-4 h-4" aria-hidden />
                          </button>
                        );
                      })()}
                      <button
                        onClick={() => { setPickFor(t.id); filePicker.current?.click(); }}
                        title="Allega file (o trascinali sulla riga)"
                        aria-label={`Allega file a ${t.title}`}
                        className="p-1.5 rounded text-ink-2 hover:bg-paper hover:text-link"
                      >
                        <Paperclip className="w-4 h-4" aria-hidden />
                      </button>
                    </span>
                  </li>
                );
              })}
              {list.length === 0 && <li className="px-3 py-3 text-sm text-muted text-center">Trascina qui un incarico</li>}
            </ul>
            {adding === name ? (
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const title = String(new FormData(e.currentTarget).get('title')).trim();
                  if (title) onQuickAddTask(project.id, 'da-fare', title, name || undefined);
                  e.currentTarget.reset(); // stay open to add the next one
                }}
                className="flex gap-2 p-2 border-t border-line"
              >
                <input name="title" autoFocus required placeholder="Titolo incarico" aria-label={`Nuovo incarico in ${name || 'Senza gruppo'}`} className="flex-1 h-9 px-2 rounded border border-line" onKeyDown={e => e.key === 'Escape' && setAdding(null)} />
                <button className="h-9 px-3 rounded bg-go text-white font-semibold">Aggiungi</button>
                <button type="button" onClick={() => setAdding(null)} className="h-9 px-3 rounded text-ink-2 hover:bg-paper">Chiudi</button>
              </form>
            ) : (
              <button onClick={() => setAdding(name)} className="w-full text-left px-3 py-2 border-t border-line text-link font-semibold hover:bg-[#f6f7f4]">
                + Aggiungi riga
              </button>
            )}
          </section>
        );
      })}
    </main>
  );
}
