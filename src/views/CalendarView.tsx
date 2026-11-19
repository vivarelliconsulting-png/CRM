import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { glassBtn, pageHeader, pageTitle } from '../ui.tsx';
import {
  ACTIVITY_LABELS, dateKey, dueStatus, deadlineStatus, monthGrid, projectProgress,
  type Activity, type Deal, type DueStatus, type Project, type Task,
} from '../logic.ts';
import { invoiceState, type Invoice } from '../billing.ts';

interface Props {
  activities: Activity[];
  deals: Deal[];
  tasks: Task[];
  projects: Project[];
  now: Date;
  onOpenDeal: (deal: Deal, focusActivity?: boolean) => void;
  onOpenTask: (task: Task) => void;
  onOpenProject: (id: string) => void;
  invoices: Invoice[];
  onOpenInvoice: (inv: Invoice) => void;
  embedded?: boolean; // inside another page (Affari › Calendario), which already has its own title
}

/** One entry in a day: a deal activity, a task deadline or a project deadline. */
interface CalItem {
  id: string;
  sort: string; // time for activities, "~" so all-day deadlines come last
  status: DueStatus;
  label: string;
  sub: string;
  aria: string;
  onClick: () => void;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const CHIP: Record<DueStatus, string> = {
  overdue: 'border-late text-late font-semibold',
  today: 'border-today text-today font-semibold',
  future: 'border-ink-2 text-ink',
  done: 'border-line text-muted line-through',
};
const STATUS_WORD: Record<DueStatus, string> = { overdue: 'in ritardo', today: 'oggi', future: '', done: 'fatto' };

export function CalendarView({ activities, deals, tasks, projects, now, onOpenDeal, onOpenTask, onOpenProject, invoices, onOpenInvoice, embedded = false }: Props) {
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [showDone, setShowDone] = useState(false);
  const dealById = new Map(deals.map(d => [d.id, d]));
  const projectById = new Map(projects.map(p => [p.id, p]));

  const byDay = new Map<string, CalItem[]>();
  const add = (day: string, item: CalItem) => {
    if (!showDone && item.status === 'done') return;
    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  };
  for (const a of activities) {
    const deal = dealById.get(a.dealId);
    if (!deal) continue;
    const time = a.due.slice(11, 16);
    const status = dueStatus(a, now);
    add(a.due.slice(0, 10), {
      id: a.id, sort: time, status, label: `${time} ${ACTIVITY_LABELS[a.type]}`, sub: deal.title,
      aria: `${ACTIVITY_LABELS[a.type]} alle ${time}, ${deal.title}`, onClick: () => onOpenDeal(deal, true),
    });
  }
  for (const t of tasks) {
    const status = deadlineStatus(t.due, t.status === 'fatto', now);
    if (!status) continue;
    add(t.due, {
      id: t.id, sort: '~1', status, label: `Incarico: ${t.title}`, sub: projectById.get(t.projectId)?.name ?? '',
      aria: `Scadenza incarico ${t.title}`, onClick: () => onOpenTask(t),
    });
  }
  for (const p of projects) {
    const prog = projectProgress(tasks, p.id);
    const status = deadlineStatus(p.deadline, prog.total > 0 && prog.done === prog.total, now);
    if (!status) continue;
    add(p.deadline, {
      id: p.id, sort: '~0', status, label: 'Scadenza progetto', sub: p.name,
      aria: `Scadenza del progetto ${p.name}`, onClick: () => onOpenProject(p.id),
    });
  }
  // Issued invoices still to be collected, on their due date.
  for (const inv of invoices) {
    const st = invoiceState(inv, now);
    if (inv.status !== 'emessa' || !inv.dueDate || (st.state === 'pagata' && !showDone)) continue;
    const status: DueStatus = st.state === 'pagata' ? 'done' : st.state === 'scaduta' ? 'overdue' : inv.dueDate === dateKey(now) ? 'today' : 'future';
    add(inv.dueDate, {
      id: inv.id, sort: '~2', status, label: `Scade fattura ${inv.number}`, sub: `${st.due.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })} da incassare`,
      aria: `Scadenza della fattura ${inv.number}`, onClick: () => onOpenInvoice(inv),
    });
  }
  for (const list of byDay.values()) list.sort((a, b) => a.sort.localeCompare(b.sort));

  const grid = monthGrid(month.y, month.m);
  const today = dateKey(now);
  const title = new Date(month.y, month.m, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const shift = (n: number) => setMonth(({ y, m }) => ({ y: new Date(y, m + n, 1).getFullYear(), m: new Date(y, m + n, 1).getMonth() }));
  const monthDays = grid.filter(d => d.getMonth() === month.m && byDay.has(dateKey(d)));

  const chip = (it: CalItem) => (
    <button
      key={it.id}
      onClick={it.onClick}
      aria-label={`${it.aria}${STATUS_WORD[it.status] ? `, ${STATUS_WORD[it.status]}` : ''}`}
      className={`w-full text-left text-sm leading-tight px-1.5 py-1 rounded bg-surface border-l-4 hover:bg-paper ${CHIP[it.status]}`}
    >
      <span className="block truncate">{it.label}</span>
      <span className="block truncate font-normal text-ink-2">{it.sub}</span>
    </button>
  );

  return (
    <>
      <header className={embedded ? pageHeader.replace('pt-5', 'pt-0') : pageHeader}>
        {!embedded && <h1 className={pageTitle}>Calendario</h1>}
        <div className="flex items-center gap-1">
          <button onClick={() => shift(-1)} className={`${glassBtn} w-10 justify-center px-0`} aria-label="Mese precedente">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button onClick={() => setMonth({ y: now.getFullYear(), m: now.getMonth() })} className={glassBtn}>
            Oggi
          </button>
          <button onClick={() => shift(1)} className={`${glassBtn} w-10 justify-center px-0`} aria-label="Mese successivo">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
        <h2 className="text-xl font-semibold capitalize" aria-live="polite">{title}</h2>
        <label className="ml-auto flex items-center gap-2">
          <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} className="w-5 h-5 accent-[#2fc6f6]" />
          Mostra anche le cose fatte
        </label>
      </header>

      <main className="flex-1 px-4 sm:px-6 pb-6">
        {/* Month grid on wide screens */}
        <div className="hidden md:grid grid-cols-7 rounded-md bg-line gap-px overflow-hidden shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
          {WEEKDAYS.map(d => (
            <div key={d} className="bg-[#f6f7f4] px-2 py-1.5 text-sm font-semibold text-ink-2">{d}</div>
          ))}
          {grid.map(d => {
            const k = dateKey(d);
            const inMonth = d.getMonth() === month.m;
            const list = byDay.get(k) ?? [];
            return (
              <div key={k} className={`min-h-28 p-1.5 flex flex-col gap-1 ${inMonth ? 'bg-surface' : 'bg-[#f6f7f4]'}`}>
                <span
                  className={`self-start text-sm tabular-nums w-7 h-7 rounded-full flex items-center justify-center ${
                    k === today ? 'bg-[#2fc6f6] text-on-stage font-bold' : inMonth ? 'text-ink' : 'text-muted'
                  }`}
                >
                  {d.getDate()}
                </span>
                {list.map(chip)}
              </div>
            );
          })}
        </div>

        {/* Agenda on narrow screens */}
        <div className="md:hidden space-y-4">
          {monthDays.length === 0 && <p className="text-white/80">Nessuna attività in questo mese.</p>}
          {monthDays.map(d => {
            const k = dateKey(d);
            return (
              <section key={k} aria-label={d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}>
                <h3 className={`font-semibold capitalize mb-1.5 text-white ${k === today ? 'underline underline-offset-4' : ''}`}>
                  {d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric' })}
                  {k === today && ', oggi'}
                </h3>
                <div className="space-y-1.5">{byDay.get(k)!.map(chip)}</div>
              </section>
            );
          })}
        </div>

        {byDay.size === 0 && (
          <p className="hidden md:block mt-4 text-white/85">
            Niente da mostrare in calendario: qui compaiono le attività degli affari e le scadenze di incarichi e progetti.
          </p>
        )}
      </main>
    </>
  );
}
