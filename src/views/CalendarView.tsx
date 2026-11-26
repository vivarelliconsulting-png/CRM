import { useEffect, useState, type FormEvent } from 'react';
import { Bell, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { field, ghostBtn, glassBtn, pageHeader, pageTitle, panel, primaryBtn } from '../ui.tsx';
import { api } from '../api.ts';
import { type GEvent } from '../gcal.ts';
import { dateKey, load, monthGrid, newId, save, type Activity, type Deal, type DueStatus, type Project, type Task } from '../logic.ts';
import { type Invoice } from '../billing.ts';
import { ALERT_OFFSETS, calendarEntries, entryOrder, offsetLabel, weekDays, type Alert, type CalEntry } from '../calendar.ts';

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
  /** Reminders: left out where they can't be set (embedded, read-only access). */
  alerts?: { list: Alert[]; meId: string; onChange: (next: Alert[]) => void };
}

type Mode = 'giorno' | 'settimana' | 'mese';
const MODES: [Mode, string][] = [['giorno', 'Giorno'], ['settimana', 'Settimana'], ['mese', 'Mese']];
const STEP_LABEL: Record<Mode, [string, string]> = {
  giorno: ['Giorno precedente', 'Giorno successivo'],
  settimana: ['Settimana precedente', 'Settimana successiva'],
  mese: ['Mese precedente', 'Mese successivo'],
};

type Source = 'crm' | 'google';
const SOURCES: [Source, string][] = [['crm', 'Scadenze CRM'], ['google', 'Il mio Google']];

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const CHIP: Record<DueStatus, string> = {
  overdue: 'border-late text-late font-semibold',
  today: 'border-today text-today font-semibold',
  future: 'border-ink-2 text-ink',
  done: 'border-line text-muted line-through',
};
const STATUS_WORD: Record<DueStatus, string> = { overdue: 'in ritardo', today: 'oggi', future: '', done: 'fatto' };

/** Notifications are asked for once, when someone sets their first reminder. */
function askNotifications() {
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
}

export function CalendarView({ activities, deals, tasks, projects, now, onOpenDeal, onOpenTask, onOpenProject, invoices, onOpenInvoice, embedded = false, alerts: crmAlerts }: Props) {
  const [mode, setMode] = useState<Mode>(() => (embedded ? 'mese' : load<Mode>('affari.calVista', 'mese')));
  useEffect(() => { if (!embedded) save('affari.calVista', mode); }, [mode, embedded]);
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const [showDone, setShowDone] = useState(false);
  const [source, setSource] = useState<Source>(() => (embedded ? 'crm' : load<Source>('affari.calFonte', 'crm')));
  useEffect(() => { if (!embedded) save('affari.calFonte', source); }, [source, embedded]);
  const alerts = source === 'crm' ? crmAlerts : undefined; // reminders are for the CRM's own deadlines

  const dealById = new Map(deals.map(d => [d.id, d]));
  const open = (e: CalEntry) => {
    if (e.kind === 'activity') {
      const a = activities.find(x => x.id === e.id);
      const deal = a && dealById.get(a.dealId);
      if (deal) onOpenDeal(deal, true);
    } else if (e.kind === 'task') {
      const t = tasks.find(x => x.id === e.id);
      if (t) onOpenTask(t);
    } else if (e.kind === 'project') onOpenProject(e.id);
    else if (e.kind === 'google') window.open(`https://calendar.google.com/calendar/r/day/${e.day.replaceAll('-', '/')}`, '_blank', 'noopener');
    else {
      const inv = invoices.find(x => x.id === e.id);
      if (inv) onOpenInvoice(inv);
    }
  };

  const today = dateKey(now);
  const week = weekDays(cursor);
  const grid = monthGrid(cursor.getFullYear(), cursor.getMonth());
  const [from, to] = (mode === 'mese' ? [grid[0], grid[grid.length - 1]] : mode === 'settimana' ? [week[0], week[6]] : [cursor, cursor]).map(dateKey);
  const [gcal, setGcal] = useState<{ connected: boolean; events: GEvent[]; error?: string } | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (source !== 'google') return;
    let live = true;
    api<{ connected: boolean; events: GEvent[] }>(`/api/me/gcal/events?from=${from}&to=${to}`)
      .then(r => live && setGcal(r))
      .catch((err: Error) => live && setGcal({ connected: true, events: [], error: err.message }));
    return () => { live = false; };
  }, [source, from, to, reload]);
  const disconnect = async () => {
    await api('/api/me/gcal', { method: 'DELETE' }).catch(() => {});
    setReload(n => n + 1);
  };
  const googleEntries = (gcal?.events ?? []).map((g): CalEntry => ({
    key: `google:${g.id}`, kind: 'google', id: g.id, day: g.day, time: g.time, status: g.day === today ? 'today' : 'future',
    label: g.time ? `${g.time} ${g.title}` : g.title, sub: g.where || (g.time ? `fino alle ${g.end}` : 'Tutto il giorno'),
    aria: `${g.title}${g.time ? `, dalle ${g.time} alle ${g.end}` : ', tutto il giorno'}${g.where ? `, ${g.where}` : ''}, apre Google Calendar`,
  }));

  const byDay = new Map<string, CalEntry[]>();
  for (const e of source === 'google' ? googleEntries : calendarEntries({ activities, deals, tasks, projects, invoices }, now)) {
    if (!showDone && e.status === 'done') continue;
    byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  }
  for (const list of byDay.values()) list.sort(entryOrder);

  const myAlerts = alerts ? alerts.list.filter(a => a.ownerId === alerts.meId) : [];
  const alertsOf = (key: string) => myAlerts.filter(a => a.key === key).sort((a, b) => a.offset - b.offset);
  const addAlert = (key: string, offset: number) => {
    if (!alerts) return;
    askNotifications();
    alerts.onChange([...alerts.list, { id: newId(), key, offset, ownerId: alerts.meId }]);
  };
  const removeAlert = (id: string) => alerts?.onChange(alerts.list.filter(a => a.id !== id));

  const title =
    mode === 'giorno'
      ? cursor.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : mode === 'settimana'
        ? weekTitle(week[0], week[6])
        : cursor.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const shift = (n: number) =>
    setCursor(c =>
      mode === 'giorno' ? new Date(c.getFullYear(), c.getMonth(), c.getDate() + n)
      : mode === 'settimana' ? new Date(c.getFullYear(), c.getMonth(), c.getDate() + 7 * n)
      : new Date(c.getFullYear(), c.getMonth() + n, 1),
    );
  const goToDay = (d: Date) => {
    setCursor(d);
    setMode('giorno');
  };

  const chip = (e: CalEntry) => (
    <button
      key={e.key}
      onClick={() => open(e)}
      aria-label={`${e.aria}${STATUS_WORD[e.status] ? `, ${STATUS_WORD[e.status]}` : ''}${alertsOf(e.key).length ? ', con avviso' : ''}`}
      className={`w-full text-left text-sm leading-tight px-1.5 py-1 rounded bg-surface border-l-4 hover:bg-paper ${CHIP[e.status]}`}
    >
      <span className="flex items-center gap-1">
        <span className="truncate">{e.label}</span>
        {alertsOf(e.key).length > 0 && <Bell className="w-3.5 h-3.5 shrink-0 text-ink-2" aria-hidden />}
      </span>
      <span className="block truncate font-normal text-ink-2">{e.sub}</span>
    </button>
  );

  const dayNumber = (d: Date, inMonth = true) => {
    const k = dateKey(d);
    return (
      <button
        onClick={() => goToDay(d)}
        aria-label={`Apri ${d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        className={`self-start text-sm tabular-nums w-7 h-7 rounded-full flex items-center justify-center hover:ring-2 hover:ring-[#2fc6f6] ${
          k === today ? 'bg-[#2fc6f6] text-on-stage font-bold' : inMonth ? 'text-ink' : 'text-muted'
        }`}
      >
        {d.getDate()}
      </button>
    );
  };

  /** Days listed one under the other: the month and week on phones. */
  const agenda = (days: Date[], empty: string) => {
    const withItems = days.filter(d => byDay.has(dateKey(d)));
    return (
      <div className="space-y-4">
        {withItems.length === 0 && <p className="text-white/80">{empty}</p>}
        {withItems.map(d => {
          const k = dateKey(d);
          return (
            <section key={k} aria-label={d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}>
              <h3 className="mb-1.5">
                <button onClick={() => goToDay(d)} className={`font-semibold capitalize text-white hover:underline ${k === today ? 'underline underline-offset-4' : ''}`}>
                  {d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric' })}
                  {k === today && ', oggi'}
                </button>
              </h3>
              <div className="space-y-1.5">{byDay.get(k)!.map(chip)}</div>
            </section>
          );
        })}
      </div>
    );
  };

  const dayList = byDay.get(dateKey(cursor)) ?? [];

  return (
    <>
      <header className={embedded ? pageHeader.replace('pt-5', 'pt-0') : pageHeader}>
        {!embedded && <h1 className={pageTitle}>Calendario</h1>}
        <div className="flex items-center gap-1">
          <button onClick={() => shift(-1)} className={`${glassBtn} w-10 justify-center px-0`} aria-label={STEP_LABEL[mode][0]}>
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button onClick={() => setCursor(new Date(now.getFullYear(), now.getMonth(), now.getDate()))} className={glassBtn}>
            Oggi
          </button>
          <button onClick={() => shift(1)} className={`${glassBtn} w-10 justify-center px-0`} aria-label={STEP_LABEL[mode][1]}>
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
        {!embedded && (
          <div role="group" aria-label="Calendario da mostrare" className="glass rounded p-1 flex gap-1">
            {SOURCES.map(([s, label]) => (
              <button
                key={s}
                onClick={() => setSource(s)}
                aria-pressed={source === s}
                className={`h-8 px-3 rounded font-semibold ${source === s ? 'bg-white text-ink shadow-sm' : 'text-white hover:bg-white/15'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div role="group" aria-label="Vista del calendario" className="glass rounded p-1 flex gap-1">
          {MODES.map(([m, label]) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              className={`h-8 px-3 rounded font-semibold ${mode === m ? 'bg-white text-ink shadow-sm' : 'text-white hover:bg-white/15'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <h2 className="text-xl font-semibold capitalize" aria-live="polite">{title}</h2>
        {source === 'crm' && <label className="ml-auto flex items-center gap-2">
          <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} className="w-5 h-5 accent-[#2fc6f6]" />
          Mostra anche le cose fatte
        </label>}
      </header>

      {source === 'google' && gcal?.connected === false ? (
        <main className="flex-1 px-4 sm:px-6 pb-6">
          <GoogleConnect onDone={() => setReload(n => n + 1)} />
        </main>
      ) : (
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {source === 'google' && gcal?.error && <p role="alert" className={`${panel} mb-4 p-3 text-late font-semibold`}>{gcal.error}</p>}
        {mode === 'mese' && (
          <>
            <div className="hidden md:grid grid-cols-7 rounded-md bg-line gap-px overflow-hidden shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
              {WEEKDAYS.map(d => (
                <div key={d} className="bg-[#f6f7f4] px-2 py-1.5 text-sm font-semibold text-ink-2">{d}</div>
              ))}
              {grid.map(d => {
                const k = dateKey(d);
                const inMonth = d.getMonth() === cursor.getMonth();
                return (
                  <div key={k} className={`min-h-28 p-1.5 flex flex-col gap-1 ${inMonth ? 'bg-surface' : 'bg-[#f6f7f4]'}`}>
                    {dayNumber(d, inMonth)}
                    {(byDay.get(k) ?? []).map(chip)}
                  </div>
                );
              })}
            </div>
            <div className="md:hidden">{agenda(grid.filter(d => d.getMonth() === cursor.getMonth()), 'Nessuna attività in questo mese.')}</div>
          </>
        )}

        {mode === 'settimana' && (
          <>
            <div className="hidden md:grid grid-cols-7 rounded-md bg-line gap-px overflow-hidden shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
              {week.map((d, i) => {
                const k = dateKey(d);
                return (
                  <div key={k} className={`min-h-[60vh] flex flex-col ${k === today ? 'bg-[#eefaff]' : 'bg-surface'}`}>
                    <div className="bg-[#f6f7f4] px-2 py-1.5 flex items-center gap-2 border-b border-line">
                      <span className="text-sm font-semibold text-ink-2">{WEEKDAYS[i]}</span>
                      {dayNumber(d)}
                    </div>
                    <div className="p-1.5 flex flex-col gap-1">{(byDay.get(k) ?? []).map(chip)}</div>
                  </div>
                );
              })}
            </div>
            <div className="md:hidden">{agenda(week, 'Nessuna attività in questa settimana.')}</div>
          </>
        )}

        {mode === 'giorno' && (
          <div className={`${panel} divide-y divide-line`}>
            {dayList.length === 0 && <p className="p-8 text-center text-ink-2">Nessuna attività o scadenza in questo giorno.</p>}
            {dayList.map(e => (
              <div key={e.key} className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-start gap-3">
                <span className="sm:w-28 shrink-0 text-sm font-semibold text-ink-2 tabular-nums">{e.time || 'Tutto il giorno'}</span>
                <div className="flex-1 min-w-0">{chip(e)}</div>
                {alerts && e.status !== 'done' && (
                  <div className="sm:w-64 shrink-0 space-y-1.5">
                    <ul className="flex flex-wrap gap-1.5" aria-label="Avvisi">
                      {alertsOf(e.key).map(a => (
                        <li key={a.id} className="inline-flex items-center gap-1 rounded-full bg-paper pl-2 pr-1 py-0.5 text-sm text-ink">
                          <Bell className="w-3.5 h-3.5 text-ink-2" aria-hidden />
                          {offsetLabel(a.offset)}
                          <button onClick={() => removeAlert(a.id)} aria-label={`Togli l'avviso ${offsetLabel(a.offset)}`} className="p-0.5 rounded-full hover:bg-line">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <select
                      value=""
                      onChange={ev => { if (ev.target.value !== '') addAlert(e.key, Number(ev.target.value)); }}
                      aria-label={`Aggiungi un avviso per ${e.aria}`}
                      className="w-full h-9 px-2 rounded border border-line bg-surface text-ink text-sm"
                    >
                      <option value="">+ Aggiungi avviso…</option>
                      {ALERT_OFFSETS.filter(o => !alertsOf(e.key).some(a => a.offset === o.minutes)).map(o => (
                        <option key={o.minutes} value={o.minutes}>{o.label}{o.minutes === 0 && !e.time ? ' (ore 9:00)' : ''}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {source === 'google' && gcal?.connected && (
          <p className="mt-4 text-sm text-white/85 flex flex-wrap items-center gap-2">
            Il tuo Google Calendar, in sola lettura: per cambiare un evento cliccalo e si apre Google.
            <button onClick={() => void disconnect()} className="underline font-semibold hover:no-underline">Scollega</button>
          </p>
        )}
        {byDay.size === 0 && mode !== 'giorno' && source === 'crm' && (
          <p className="hidden md:block mt-4 text-white/85">
            Niente da mostrare in calendario: qui compaiono le attività degli affari e le scadenze di incarichi e progetti.
          </p>
        )}
        {alerts && mode !== 'giorno' && (
          <p className="mt-4 text-sm text-white/80">Per impostare un avviso su una scadenza, apri il giorno cliccando sul suo numero.</p>
        )}
      </main>
      )}
    </>
  );
}

/** Linking someone's own Google Calendar through its secret iCal address: no Google account setup needed. */
function GoogleConnect({ onDone }: { onDone: () => void }) {
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/me/gcal', { method: 'PUT', body: { address: address.trim() } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={e => void submit(e)} className={`${panel} p-4 sm:p-6 max-w-2xl space-y-4 text-ink`}>
      <h2 className="text-xl font-semibold">Collega il tuo Google Calendar</h2>
      <ol className="list-decimal pl-5 space-y-1 text-ink-2">
        <li>Apri <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noopener noreferrer" className="underline text-ink">le impostazioni di Google Calendar</a> dal computer.</li>
        <li>A sinistra, sotto «Impostazioni dei miei calendari», scegli il tuo calendario.</li>
        <li>In «Integra calendario» copia l'«Indirizzo segreto in formato iCal» e incollalo qui.</li>
      </ol>
      <label className="block space-y-1">
        <span className="font-semibold">Indirizzo segreto in formato iCal</span>
        <input
          value={address}
          onChange={e => setAddress(e.target.value)}
          required
          type="url"
          autoComplete="off"
          placeholder="https://calendar.google.com/calendar/ical/…/private-…/basic.ics"
          className={field}
        />
      </label>
      <p className="text-sm text-ink-2">Lo vedi solo tu e resta sul server del CRM. Gli eventi si leggono, non si modificano da qui.</p>
      {error && <p role="alert" className="text-late font-semibold">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Collego…' : 'Collega'}</button>
        <a href="https://support.google.com/calendar/answer/37648" target="_blank" rel="noopener noreferrer" className={`${ghostBtn} flex items-center`}>Aiuto di Google</a>
      </div>
    </form>
  );
}

function weekTitle(first: Date, last: Date) {
  const sameMonth = first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear();
  const start = first.toLocaleDateString('it-IT', sameMonth ? { day: 'numeric' } : first.getFullYear() === last.getFullYear() ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
  return `${start} – ${last.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
