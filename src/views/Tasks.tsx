import { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, Lock, Plus } from 'lucide-react';
import { TASK_COLUMNS, deadlineStatus, weekRange, dateKey, formatMinutes, relativeTime, type Employee, type Project, type Task } from '../logic.ts';
import { blockersOf, type TimelineEntry } from '../crm.ts';
import { primaryBtn, panel, pageHeader, pageTitle, GlassSearch, DUE_STYLE } from '../ui.tsx';
import { BulkBar, ExportButton, ImportButton, SelectAll, bulkBtn, downloadCsv, useSelection } from '../Bulk.tsx';
import { TASK_FIELDS, notTaskFile } from '../csvFields.ts';

interface Props {
  tasks: Task[];
  projects: Project[];
  employees: Employee[];
  meId: string;
  now: Date;
  onOpenTask: (task: Task) => void;
  onNewTask: () => void;
  onImport: (rows: Record<string, string>[]) => number;
  onToggleDone: (task: Task) => void;
  onBulkDone: (ids: string[]) => void;
  onOpenProject: (id: string) => void;
  /** The tasks you follow (assigned or observed): newest history entry and updates by others you have not opened yet. */
  news: Map<string, { last?: TimelineEntry; unread: number }>;
  timelineNames: (employeeId: string) => string;
  onFollowTask: (taskId: string, on: boolean) => void;
}

type Scope = 'tutti' | 'scaduti' | 'oggi' | 'settimana' | 'seguiti';
const SCOPES: [Scope, string][] = [['tutti', 'Tutti'], ['scaduti', 'Scaduti'], ['oggi', 'Oggi'], ['settimana', 'Questa settimana'], ['seguiti', 'Che seguo']];
const PRIORITY_STYLE = { A: 'text-late', B: 'text-ink-2', C: 'text-muted' };
const formatDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('it-IT');

/** Teamleader's "Task": every task, with or without a project, filtered by person, in pages, with the total planned time. */
export function Tasks({ tasks, projects, employees, meId, now, onOpenTask, onNewTask, onImport, onToggleDone, onBulkDone, onOpenProject, news, timelineNames, onFollowTask }: Props) {
  const [scope, setScope] = useState<Scope>('tutti');
  const [person, setPerson] = useState(meId); // like Teamleader, opens on your own tasks
  const [showDone, setShowDone] = useState(false);
  const [query, setQuery] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(0);
  const projectById = new Map(projects.map(p => [p.id, p]));
  const nameOf = (id?: string) => employees.find(e => e.id === id)?.name ?? '';
  const today = dateKey(now);
  const [weekStart, weekEnd] = weekRange(now);

  const matches = (s: Scope, t: Task) => {
    switch (s) {
      case 'scaduti': return deadlineStatus(t.due, t.status === 'fatto', now) === 'overdue';
      case 'oggi': return t.due === today;
      case 'settimana': return t.due >= weekStart && t.due <= weekEnd;
      case 'seguiti': return news.has(t.id) && t.assigneeId !== meId; // the ones you gave to or watch for others
      default: return true;
    }
  };
  const mineOrAll = tasks.filter(t => !person || t.assigneeId === person);
  const following = scope === 'seguiti'; // whoever they are assigned to: the person filter does not apply
  const q = query.trim().toLowerCase();
  const lastAt = (t: Task) => news.get(t.id)?.last?.at ?? 0;
  const rows = (following ? tasks : mineOrAll)
    .filter(t => (showDone || t.status !== 'fatto') && matches(scope, t))
    .filter(t => !q || [t.title, t.workType, projectById.get(t.projectId)?.name].some(v => v?.toLowerCase().includes(q)))
    .sort(following
      ? (a, b) => lastAt(b) - lastAt(a) // newest news first
      : (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.priority ?? 'B').localeCompare(b.priority ?? 'B'));
  // Counters show the work still open in each scope, for the chosen person; "Che seguo" shows its unread updates.
  const followedNews = tasks.filter(t => matches('seguiti', t)).reduce((n, t) => n + (news.get(t.id)?.unread ?? 0), 0);
  const count = (s: Scope) => (s === 'seguiti' ? followedNews : mineOrAll.filter(t => t.status !== 'fatto' && matches(s, t)).length);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1); // filters can shrink the list under the page being shown
  const shown = rows.slice(current * pageSize, (current + 1) * pageSize);
  const sel = useSelection(shown.map(t => t.id));
  const filter = (f: () => void) => { f(); setPage(0); };
  const minutes = rows.reduce((s, t) => s + (t.duration ?? 0), 0);

  const exportTasks = () =>
    downloadCsv('task.csv', [
      ['Priorità', 'Titolo', 'Progetto', 'Assegnato a', 'Creatore', 'Tipo di lavoro', 'Data di scadenza', 'Durata (min)', 'Stato'],
      ...rows.map(t => [
        t.priority ?? 'B', t.title, projectById.get(t.projectId)?.name ?? '', nameOf(t.assigneeId), nameOf(t.creatorId), t.workType ?? '',
        t.due ? formatDay(t.due) : '', t.duration ?? '', TASK_COLUMNS.find(c => c.id === t.status)!.name,
      ]),
    ]);

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Task</h1>
        <button onClick={onNewTask} className={primaryBtn}>
          <Plus className="w-4 h-4" aria-hidden /> Aggiungi task
        </button>
        <GlassSearch value={query} onChange={v => filter(() => setQuery(v))} placeholder="Titolo, tipo di lavoro o progetto" label="Cerca task" />
        <select aria-label="Assegnato a" value={person} disabled={following} title={following ? 'In «Che seguo» compaiono gli incarichi di tutti quelli che segui' : undefined} onChange={e => filter(() => setPerson(e.target.value))} className="glass h-10 px-2 rounded font-semibold [&>option]:text-ink">
          <option value="">Tutte le persone</option>
          {[...employees].sort((a, b) => a.name.localeCompare(b.name)).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <span className="ml-auto flex gap-2"><ImportButton what="task" fields={TASK_FIELDS} onImport={onImport} wrongFile={notTaskFile} /><ExportButton onClick={exportTasks} /></span>
      </header>

      <div className="px-4 sm:px-6 pb-4 flex flex-wrap items-center gap-2 text-white">
        <div className="glass flex flex-wrap rounded p-0.5" role="group" aria-label="Quali task">
          {SCOPES.map(([key, label]) => (
            <button
              key={key}
              onClick={() => filter(() => setScope(key))}
              aria-pressed={scope === key}
              className={`h-8 px-3 rounded font-semibold flex items-center gap-1.5 ${scope === key ? 'glass-on' : 'hover:bg-white/10'}`}
            >
              {label}
              <span
                className={`min-w-5 h-5 px-1 rounded-full text-xs flex items-center justify-center ${(key === 'scaduti' || key === 'seguiti') && count(key) ? 'bg-[#ff5752]' : 'bg-white/25'}`}
                aria-label={key === 'seguiti' ? `${count(key)} aggiornamenti da leggere` : undefined}
              >
                {count(key)}
              </span>
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 ml-auto">
          <input type="checkbox" checked={showDone} onChange={e => filter(() => setShowDone(e.target.checked))} className="w-5 h-5 accent-[#2fc6f6]" />
          Mostra quelli fatti
        </label>
      </div>

      <main className="flex-1 px-4 sm:px-6 pb-6">
        <BulkBar count={sel.selected.length} onClear={sel.clear}>
          <button onClick={() => { onBulkDone(sel.selected); sel.clear(); }} className={bulkBtn}>Segna come fatto</button>
        </BulkBar>
        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[980px] text-left">
            <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
              <tr>
                <th scope="col" className="px-3 py-2 w-10"><SelectAll sel={sel} label="Seleziona tutti i task della pagina" /></th>
                <th scope="col" className="px-2 py-2 font-semibold w-10" title="Priorità">P</th>
                <th scope="col" className="px-3 py-2 font-semibold">Titolo</th>
                <th scope="col" className="px-3 py-2 font-semibold">Assegnato a</th>
                <th scope="col" className="px-3 py-2 font-semibold">Creatore</th>
                <th scope="col" className="px-3 py-2 font-semibold">Tipo di lavoro</th>
                <th scope="col" className="px-3 py-2 font-semibold">Data di scadenza</th>
                <th scope="col" className="px-3 py-2 font-semibold">Stato</th>
                <th scope="col" className="px-3 py-2 font-semibold text-center">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map(t => {
                const done = t.status === 'fatto';
                const status = deadlineStatus(t.due, done, now);
                const col = TASK_COLUMNS.find(c => c.id === t.status)!;
                const project = projectById.get(t.projectId);
                const p = t.priority ?? 'B';
                return (
                  <tr key={t.id} className={sel.has(t.id) ? 'bg-[#eef5fc]' : 'hover:bg-[#f6f7f9]'}>
                    <td className="px-3 py-2.5">
                      <input type="checkbox" checked={sel.has(t.id)} onChange={() => sel.toggle(t.id)} aria-label={`Seleziona ${t.title}`} className="w-4 h-4 accent-[#2067b0]" />
                    </td>
                    <td className={`px-2 py-2.5 font-semibold ${PRIORITY_STYLE[p]}`}>{p}</td>
                    <td className="px-3 py-2.5">
                      <button onClick={() => onOpenTask(t)} className={`text-left hover:underline ${done ? 'text-muted line-through' : 'text-ink'}`}>{t.title}</button>
                      {project && <button onClick={() => onOpenProject(project.id)} className="block text-left text-xs text-ink-2 hover:underline">{project.name}</button>}
                      {!done && (() => {
                        const waiting = blockersOf(t, tasks);
                        return waiting.length > 0 && (
                          <span className="flex items-center gap-1 text-xs text-late font-semibold"><Lock className="w-3 h-3" aria-hidden />Aspetta {waiting.map(w => `«${w.title}»`).join(', ')}</span>
                        );
                      })()}
                      {following && (() => {
                        const u = news.get(t.id);
                        if (!u?.last) return <span className="block text-xs text-muted">Nessun aggiornamento</span>;
                        return (
                          <span className={`block text-xs ${u.unread ? 'text-ink font-semibold' : 'text-ink-2'}`}>
                            {u.unread > 0 && <span className="mr-1 px-1.5 rounded-full bg-[#ff5752] text-white">{u.unread} {u.unread === 1 ? 'nuovo' : 'nuovi'}</span>}
                            {timelineNames(u.last.by) || 'Qualcuno'}: {u.last.text.length > 90 ? `${u.last.text.slice(0, 90)}…` : u.last.text} · {relativeTime(u.last.at, now.getTime())}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2.5">{nameOf(t.assigneeId) || <span className="text-muted">—</span>}</td>
                    <td className="px-3 py-2.5">{nameOf(t.creatorId) || <span className="text-muted">—</span>}</td>
                    <td className="px-3 py-2.5">{t.workType || <span className="text-muted">—</span>}</td>
                    <td className="px-3 py-2.5">
                      {status ? (
                        <span className={`text-sm px-2 py-0.5 rounded font-semibold whitespace-nowrap ${DUE_STYLE[status]}`}>
                          {status === 'overdue' && <span className="sr-only">Scaduto: </span>}
                          {formatDay(t.due)}
                        </span>
                      ) : <span className="text-muted">—</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-2 whitespace-nowrap"><span className="w-2.5 h-2.5 rounded-full" style={{ background: col.color }} aria-hidden />{col.name}</span>
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      {t.assigneeId !== meId && (() => {
                        const on = t.observerIds?.includes(meId) ?? false;
                        return (
                          <button onClick={() => onFollowTask(t.id, !on)} aria-pressed={on} aria-label={on ? `Smetti di seguire ${t.title}` : `Segui ${t.title}`} title={on ? 'Smetti di seguire' : "Segui l'andamento"}
                            className={`w-8 h-8 rounded inline-flex items-center justify-center hover:bg-paper ${on ? 'text-link' : 'text-ink-2 hover:text-link'}`}>
                            <Eye className="w-4 h-4" aria-hidden />
                          </button>
                        );
                      })()}
                      <button onClick={() => onToggleDone(t)} aria-pressed={done} aria-label={done ? `Riapri ${t.title}` : `Segna come fatto: ${t.title}`} title={done ? 'Riapri' : 'Segna come fatto'}
                        className={`w-8 h-8 rounded inline-flex items-center justify-center ${done ? 'bg-go text-white' : 'text-ink-2 hover:bg-paper hover:text-go'}`}>
                        <Check className="w-4 h-4" aria-hidden />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-muted">
              {following
                ? 'Non segui ancora nessun incarico di altri. Affidane uno a un collega, o premi l\'occhio accanto a un incarico, per vederne qui l\'andamento.'
                : tasks.length ? 'Nessun task con questi filtri.' : 'Nessun task. Aggiungine uno con «Aggiungi task», anche senza progetto.'}
            </p>
          ) : (
            <nav aria-label="Pagine" className="flex flex-wrap items-center gap-1 px-3 py-2 border-t border-line">
              <span className="mr-4 text-ink-2">Totale: {rows.length}</span>
              <span className="mr-4 text-ink-2">Durata totale: {formatMinutes(minutes)}</span>
              {pages > 1 && (
                <>
                  <button onClick={() => setPage(current - 1)} disabled={current === 0} aria-label="Pagina precedente" className="h-8 w-8 rounded flex items-center justify-center hover:bg-paper disabled:opacity-30">
                    <ChevronLeft className="w-4 h-4" aria-hidden />
                  </button>
                  {Array.from({ length: pages }, (_, i) => (
                    <button key={i} onClick={() => setPage(i)} aria-current={i === current ? 'page' : undefined}
                      className={`h-8 min-w-8 px-2 rounded tabular-nums ${i === current ? 'bg-paper font-semibold' : 'text-link hover:bg-paper'}`}>
                      {i + 1}
                    </button>
                  ))}
                  <button onClick={() => setPage(current + 1)} disabled={current === pages - 1} aria-label="Pagina successiva" className="h-8 w-8 rounded flex items-center justify-center hover:bg-paper disabled:opacity-30">
                    <ChevronRight className="w-4 h-4" aria-hidden />
                  </button>
                </>
              )}
              <div className="ml-auto flex rounded border border-line overflow-hidden" role="group" aria-label="Righe per pagina">
                {[10, 20, 50].map(n => (
                  <button key={n} onClick={() => filter(() => setPageSize(n))} aria-pressed={pageSize === n}
                    className={`h-8 px-3 tabular-nums ${pageSize === n ? 'bg-ink-2 text-white' : 'hover:bg-paper'}`}>
                    {n}
                  </button>
                ))}
              </div>
            </nav>
          )}
        </div>
      </main>
    </>
  );
}
