// Incarichi › Efficienza, Modelli, Cestino.
import { useState } from 'react';
import { Plus, RotateCcw, Trash2, Pencil, Play } from 'lucide-react';
import { newId, type Employee, type Project, type Task } from '../logic.ts';
import { efficiency, TRASH_DAYS, type TaskTemplate, type TrashItem } from '../crm.ts';
import { Modal, Field, panel, pageHeader, pageTitle, field, primaryBtn, ghostBtn, Avatar } from '../ui.tsx';

const th = 'px-3 py-2 font-semibold';
const td = 'px-3 py-2.5';
const effStyle = (e: number) => (e >= 80 ? 'text-go' : e >= 50 ? 'text-[#b26b00]' : 'text-late');

export function Efficiency({ tasks, employees, meId, now }: { tasks: Task[]; employees: Employee[]; meId: string; now: Date }) {
  const rows = employees
    .map(e => ({ e, s: efficiency(tasks.filter(t => t.assigneeId === e.id), now) }))
    .filter(r => r.s.done.length || r.s.open.length)
    .sort((a, b) => a.s.percent - b.s.percent || a.e.name.localeCompare(b.e.name));
  const mine = efficiency(tasks.filter(t => t.assigneeId === meId), now);
  const team = efficiency(tasks.filter(t => t.assigneeId), now);
  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Efficienza</h1>
        <p>La mia <strong className="text-2xl">{mine.percent}%</strong></p>
        <p>Ufficio <strong className="text-2xl">{team.percent}%</strong></p>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6 space-y-3">
        <p className="text-white/85">Incarichi completati entro la scadenza, sul totale di quelli completati e di quelli ancora aperti ma già scaduti.</p>
        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[620px] text-left">
            <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
              <tr><th className={th}>Persona</th><th className={`${th} text-right`}>Aperti</th><th className={`${th} text-right`}>Scaduti</th><th className={`${th} text-right`}>Completati</th><th className={`${th} text-right`}>Di cui in ritardo</th><th className={`${th} text-right`}>Efficienza</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ e, s }) => (
                <tr key={e.id} className={e.id === meId ? 'bg-[#f2f9ff]' : ''}>
                  <td className={td}><span className="flex items-center gap-2"><Avatar name={e.name} size={26} />{e.name}</span></td>
                  <td className={`${td} text-right tabular-nums`}>{s.open.length}</td>
                  <td className={`${td} text-right tabular-nums ${s.overdue.length ? 'text-late font-semibold' : ''}`}>{s.overdue.length}</td>
                  <td className={`${td} text-right tabular-nums`}>{s.done.length}</td>
                  <td className={`${td} text-right tabular-nums`}>{s.late.length}</td>
                  <td className={`${td} text-right tabular-nums text-lg font-semibold ${effStyle(s.percent)}`}>{s.percent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessun incarico assegnato.</p>}
        </div>
      </main>
    </>
  );
}

export function Templates({ templates, projects, projectTemplates, tasks, employees, onSave, onDelete, onUse, onOpenProject, onUseProjectTemplate }: {
  templates: TaskTemplate[]; projects: Project[]; employees: Employee[];
  projectTemplates: Project[]; tasks: Task[]; // project models (Teamleader's templates) and every task, to count theirs
  onSave: (t: TaskTemplate) => void; onDelete: (id: string) => void; onUse: (t: TaskTemplate) => void;
  onOpenProject: (id: string) => void; onUseProjectTemplate: (t: Project) => void;
}) {
  const [edit, setEdit] = useState<{ t: TaskTemplate; isNew: boolean } | null>(null);
  const [used, setUsed] = useState('');
  const nameOf = (id: string) => employees.find(e => e.id === id)?.name;
  const projectName = (id: string) => projects.find(p => p.id === id)?.name ?? '—';
  const set = <K extends keyof TaskTemplate>(k: K, v: TaskTemplate[K]) => setEdit(x => (x ? { ...x, t: { ...x.t, [k]: v } } : x));
  const blank = (): TaskTemplate => ({ id: newId(), title: '', projectId: projects[0]?.id ?? '', assigneeId: '', days: 3 });
  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Modelli</h1>
        <button onClick={() => setEdit({ t: blank(), isNew: true })} disabled={!projects.length} className={`${primaryBtn} disabled:opacity-50`}><Plus className="w-4 h-4" aria-hidden /> Nuovo modello</button>
        {used && <p role="status" className="ml-auto rounded-full px-3 py-1 bg-go font-semibold">{used}</p>}
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6 space-y-6">
        {projectTemplates.length > 0 && (
          <section aria-labelledby="modelli-progetto">
            <h2 id="modelli-progetto" className="text-lg font-semibold mb-2">Modelli di progetto</h2>
            <div className={`${panel} overflow-x-auto`}>
              <table className="w-full min-w-[640px] text-left">
                <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                  <tr><th className={th}>Progetto</th><th className={th}>Gruppi</th><th className={th}>Task</th><th className={th}><span className="sr-only">Azioni</span></th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[...projectTemplates].sort((a, b) => a.name.localeCompare(b.name)).map(p => (
                    <tr key={p.id}>
                      <td className={`${td} font-semibold`}>{p.name}</td>
                      <td className={td}>{p.groups?.length ? p.groups.join(', ') : '—'}</td>
                      <td className={td}>{tasks.filter(t => t.projectId === p.id).length}</td>
                      <td className={`${td} text-right whitespace-nowrap`}>
                        <button onClick={() => onUseProjectTemplate(p)} className="h-8 px-3 rounded-full bg-go text-white text-sm font-semibold inline-flex items-center gap-1">
                          <Play className="w-3.5 h-3.5" aria-hidden /> Crea progetto
                        </button>
                        <button onClick={() => onOpenProject(p.id)} aria-label={`Apri il modello ${p.name}`} className="ml-1 p-2 rounded hover:bg-paper"><Pencil className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <section aria-labelledby="modelli-incarico">
        <h2 id="modelli-incarico" className="text-lg font-semibold mb-2">Modelli di incarico</h2>
        {!projects.length ? (
          <div className={`${panel} p-10 text-center`}>Crea prima un progetto: ogni incarico appartiene a un progetto.</div>
        ) : templates.length === 0 ? (
          <div className={`${panel} p-10 text-center`}>
            <p className="text-lg font-semibold">Nessun modello di incarico</p>
            <p className="text-ink-2 mt-1">Un modello è un incarico che fate spesso (es. «Chiusura mensile», «Inserimento nuovo cliente»): lo crei con un clic, con progetto, responsabile e scadenza già impostati.</p>
          </div>
        ) : (
          <div className={`${panel} overflow-x-auto`}>
            <table className="w-full min-w-[640px] text-left">
              <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                <tr><th className={th}>Incarico</th><th className={th}>Progetto</th><th className={th}>Responsabile</th><th className={th}>Scadenza</th><th className={th}><span className="sr-only">Azioni</span></th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[...templates].sort((a, b) => a.title.localeCompare(b.title)).map(t => (
                  <tr key={t.id}>
                    <td className={`${td} font-semibold`}>{t.title}</td>
                    <td className={td}>{projectName(t.projectId)}</td>
                    <td className={td}>{nameOf(t.assigneeId) ?? 'Chi lo crea'}</td>
                    <td className={td}>{t.days ? `dopo ${t.days} giorni` : 'nessuna'}</td>
                    <td className={`${td} text-right whitespace-nowrap`}>
                      <button
                        onClick={() => {
                          onUse(t);
                          setUsed(`Creato l'incarico «${t.title}»`);
                        }}
                        className="h-8 px-3 rounded-full bg-go text-white text-sm font-semibold inline-flex items-center gap-1"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden /> Crea incarico
                      </button>
                      <button onClick={() => setEdit({ t, isNew: false })} aria-label={`Modifica ${t.title}`} className="ml-1 p-2 rounded hover:bg-paper"><Pencil className="w-4 h-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </section>
      </main>
      {edit && (
        <Modal title={edit.isNew ? 'Nuovo modello' : 'Modello'} onClose={() => setEdit(null)}>
          <form onSubmit={e => { e.preventDefault(); onSave({ ...edit.t, title: edit.t.title.trim() }); setEdit(null); }} className="space-y-4">
            <Field label="Titolo dell'incarico"><input required autoFocus value={edit.t.title} onChange={e => set('title', e.target.value)} className={field} /></Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Progetto">
                <select required value={edit.t.projectId} onChange={e => set('projectId', e.target.value)} className={field}>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
              <Field label="Responsabile">
                <select value={edit.t.assigneeId} onChange={e => set('assigneeId', e.target.value)} className={field}>
                  <option value="">Chi lo crea</option>
                  {[...employees].sort((a, b) => a.name.localeCompare(b.name)).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </Field>
              <Field label="Scadenza dopo (giorni, 0 = nessuna)"><input type="number" min="0" max="365" value={edit.t.days} onChange={e => set('days', Math.max(0, Math.min(365, Number(e.target.value) || 0)))} className={field} /></Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={primaryBtn}>{edit.isNew ? 'Crea modello' : 'Salva'}</button>
              <button type="button" onClick={() => setEdit(null)} className={ghostBtn}>Annulla</button>
              {!edit.isNew && (
                <button type="button" onClick={() => { if (confirm(`Eliminare il modello «${edit.t.title}»?`)) { onDelete(edit.t.id); setEdit(null); } }} className="ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4" aria-hidden /> Elimina
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Trash({ trash, projects, employees, now, onRestore, onPurge }: {
  trash: TrashItem[]; projects: Project[]; employees: Employee[]; now: Date; onRestore: (item: TrashItem) => void; onPurge: (id: string) => void;
}) {
  const nameOf = (id: string) => employees.find(e => e.id === id)?.name ?? '';
  const projectName = (id: string) => projects.find(p => p.id === id)?.name;
  const daysLeft = (t: TrashItem) => Math.max(0, TRASH_DAYS - Math.floor((now.getTime() - t.deletedAt) / 86_400_000));
  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Cestino</h1>
        <p className="text-white/85">Gli incarichi eliminati restano qui {TRASH_DAYS} giorni, poi vengono cancellati del tutto.</p>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {trash.length === 0 ? (
          <div className={`${panel} p-10 text-center text-ink-2`}>Il cestino è vuoto.</div>
        ) : (
          <div className={`${panel} overflow-x-auto`}>
            <table className="w-full min-w-[640px] text-left">
              <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                <tr><th className={th}>Incarico</th><th className={th}>Progetto</th><th className={th}>Eliminato</th><th className={th}>Resta ancora</th><th className={th}><span className="sr-only">Azioni</span></th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[...trash].sort((a, b) => b.deletedAt - a.deletedAt).map(t => {
                  const gone = t.task.projectId !== '' && !projectName(t.task.projectId); // standalone tasks have no project to lose
                  return (
                  <tr key={t.id}>
                    <td className={`${td} font-semibold`}>{t.task.title}</td>
                    <td className={td}>{gone ? <span className="text-late">progetto eliminato</span> : projectName(t.task.projectId) ?? '—'}</td>
                    <td className={`${td} text-sm`}>{new Date(t.deletedAt).toLocaleDateString('it-IT')}{nameOf(t.by) ? ` da ${nameOf(t.by)}` : ''}</td>
                    <td className={`${td} text-sm`}>{daysLeft(t)} giorni</td>
                    <td className={`${td} text-right whitespace-nowrap`}>
                      <button onClick={() => onRestore(t)} disabled={gone} title={gone ? 'Il suo progetto non esiste più' : ''} className="h-8 px-3 rounded text-link font-semibold hover:bg-paper inline-flex items-center gap-1 disabled:opacity-40">
                        <RotateCcw className="w-4 h-4" aria-hidden /> Ripristina
                      </button>
                      <button onClick={() => confirm(`Cancellare per sempre «${t.task.title}»?`) && onPurge(t.id)} className="h-8 px-3 rounded text-late hover:bg-[#fbe5e1] inline-flex items-center gap-1">
                        <Trash2 className="w-4 h-4" aria-hidden /> Cancella per sempre
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}
