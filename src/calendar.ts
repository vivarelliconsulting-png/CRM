// What the calendar shows, and the reminders ("avvisi") people set on it.
import { ACTIVITY_LABELS, dateKey, dueStatus, deadlineStatus, projectProgress, type Activity, type Deal, type DueStatus, type Project, type Task } from './logic.ts';
import { invoiceState, type Invoice } from './billing.ts';

export type EntryKind = 'activity' | 'task' | 'project' | 'invoice' | 'google';

/** One entry in a day: a deal activity, a task, project or invoice deadline. */
export interface CalEntry {
  key: string; // "<kind>:<id>", what an alert points at
  kind: EntryKind;
  id: string;
  day: string; // "YYYY-MM-DD"
  time: string; // "HH:MM", '' for an all-day deadline
  status: DueStatus;
  label: string;
  sub: string;
  aria: string;
}

/** All-day deadlines are reminded as if they fell at this hour. */
export const ALL_DAY_HOUR = 9;

export function calendarEntries(
  { activities, deals, tasks, projects, invoices }: { activities: Activity[]; deals: Deal[]; tasks: Task[]; projects: Project[]; invoices: Invoice[] },
  now: Date,
): CalEntry[] {
  const out: CalEntry[] = [];
  const dealById = new Map(deals.map(d => [d.id, d]));
  const projectById = new Map(projects.map(p => [p.id, p]));
  for (const a of activities) {
    const deal = dealById.get(a.dealId);
    if (!deal) continue;
    const time = a.due.slice(11, 16);
    out.push({
      key: `activity:${a.id}`, kind: 'activity', id: a.id, day: a.due.slice(0, 10), time, status: dueStatus(a, now),
      label: `${time} ${ACTIVITY_LABELS[a.type]}`, sub: deal.title, aria: `${ACTIVITY_LABELS[a.type]} alle ${time}, ${deal.title}`,
    });
  }
  for (const t of tasks) {
    const status = deadlineStatus(t.due, t.status === 'fatto', now);
    if (!status) continue;
    out.push({
      key: `task:${t.id}`, kind: 'task', id: t.id, day: t.due, time: '', status,
      label: `Incarico: ${t.title}`, sub: projectById.get(t.projectId)?.name ?? '', aria: `Scadenza incarico ${t.title}`,
    });
  }
  for (const p of projects) {
    const prog = projectProgress(tasks, p.id);
    const status = deadlineStatus(p.deadline, prog.total > 0 && prog.done === prog.total, now);
    if (!status) continue;
    out.push({ key: `project:${p.id}`, kind: 'project', id: p.id, day: p.deadline, time: '', status, label: 'Scadenza progetto', sub: p.name, aria: `Scadenza del progetto ${p.name}` });
  }
  // Issued invoices still to be collected (or paid ones, shown as done), on their due date.
  for (const inv of invoices) {
    if (inv.status !== 'emessa' || !inv.dueDate) continue;
    const st = invoiceState(inv, now);
    const status: DueStatus = st.state === 'pagata' ? 'done' : st.state === 'scaduta' ? 'overdue' : inv.dueDate === dateKey(now) ? 'today' : 'future';
    out.push({
      key: `invoice:${inv.id}`, kind: 'invoice', id: inv.id, day: inv.dueDate, time: '', status,
      label: `Scade fattura ${inv.number}`, sub: `${st.due.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })} da incassare`,
      aria: `Scadenza della fattura ${inv.number}`,
    });
  }
  return out;
}

/** Timed entries first by time, then project, task and invoice deadlines. */
const KIND_ORDER: Record<EntryKind, string> = { activity: '', project: '~0', task: '~1', invoice: '~2', google: '' };
export const entryOrder = (a: CalEntry, b: CalEntry) => {
  const x = a.time || KIND_ORDER[a.kind], y = b.time || KIND_ORDER[b.kind];
  return x < y ? -1 : x > y ? 1 : 0; // not localeCompare: it would ignore the "~"
};

/** When the entry falls: its time, or ALL_DAY_HOUR for an all-day deadline. */
export function entryAt(e: CalEntry): Date {
  const [y, m, d] = e.day.split('-').map(Number);
  const [h, min] = e.time ? e.time.split(':').map(Number) : [ALL_DAY_HOUR, 0];
  return new Date(y, m - 1, d, h, min);
}

/** Monday to Sunday of the week containing `d`. */
export function weekDays(d: Date): Date[] {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
}

// ---- Alerts ----

/** A personal reminder on a calendar entry, `offset` minutes before it. */
export interface Alert {
  id: string;
  key: string; // CalEntry.key
  offset: number; // minutes before the entry
  ownerId: string; // employee it is for
  firedAt?: number; // when it went off (browser notification sent)
  dismissed?: boolean; // closed from the banner
}

export const ALERT_OFFSETS: { minutes: number; label: string }[] = [
  { minutes: 0, label: "All'ora della scadenza" },
  { minutes: 15, label: '15 minuti prima' },
  { minutes: 60, label: '1 ora prima' },
  { minutes: 1440, label: '1 giorno prima' },
  { minutes: 4320, label: '3 giorni prima' },
  { minutes: 10080, label: '1 settimana prima' },
];
export const offsetLabel = (minutes: number) => ALERT_OFFSETS.find(o => o.minutes === minutes)?.label ?? `${minutes} minuti prima`;

export const alertAt = (e: CalEntry, offset: number) => new Date(+entryAt(e) - offset * 60000);

/** My alerts that have gone off and are still to be dealt with: not closed, and the entry is still open. */
export function dueAlerts(alerts: Alert[], entries: CalEntry[], meId: string, now: Date): { alert: Alert; entry: CalEntry }[] {
  const byKey = new Map(entries.map(e => [e.key, e]));
  const out: { alert: Alert; entry: CalEntry }[] = [];
  for (const alert of alerts) {
    const entry = byKey.get(alert.key);
    if (alert.ownerId !== meId || alert.dismissed || !entry || entry.status === 'done') continue;
    if (alertAt(entry, alert.offset) <= now) out.push({ alert, entry });
  }
  return out.sort((a, b) => +entryAt(a.entry) - +entryAt(b.entry));
}
