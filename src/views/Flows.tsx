import { useState } from 'react';
import { Plus, ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { newId, deadlineStatus, relativeTime, type Employee, type Project, type Task } from '../logic.ts';
import { DISTRIBUTION_LABELS, flowStats, flowTask, type Distribution, type Flow } from '../crm.ts';
import { Modal, Field, panel, pageHeader, pageTitle, field, primaryBtn, ghostBtn, glassBtn, GlassSearch, Avatar, DUE_STYLE } from '../ui.tsx';

/** A flow whose project is still to be created gets this projectId; App creates the project on save. */
export const NEW_PROJECT = '__nuovo__';

interface Props {
  flows: Flow[];
  tasks: Task[];
  projects: Project[];
  employees: Employee[];
  meId: string;
  now: Date;
  onSaveFlow: (f: Flow) => void;
  onDeleteFlow: (id: string) => void;
  onSaveTask: (t: Task) => void;
  onOpenTask: (t: Task) => void;
}

const th = 'px-3 py-2 font-semibold';
const td = 'px-3 py-3 align-top';
const formatDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });

export function Flows({ flows, tasks, projects, employees, meId, now, onSaveFlow, onDeleteFlow, onSaveTask, onOpenTask }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ flow: Flow; isNew: boolean } | null>(null);
  const [creatingIn, setCreatingIn] = useState<Flow | null>(null);
  const [query, setQuery] = useState('');
  const nameOf = (id: string) => employees.find(e => e.id === id)?.name ?? '';
  const projectName = (id: string) => projects.find(p => p.id === id)?.name ?? '—';
  const q = query.trim().toLowerCase();
  const shown = flows.filter(f => !q || f.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  const overdueTotal = flows.reduce((n, f) => n + flowStats(f, tasks, meId, now).overdue.length, 0);
  const open = flows.find(f => f.id === openId);
  const blank = (): Flow => ({ id: newId(), name: '', description: '', adminId: meId, team: meId ? [meId] : [], projectId: NEW_PROJECT, distribution: 'coda', days: 3, createdAt: Date.now() });

  const effStyle = (e: number) => (e >= 80 ? 'text-go' : e >= 50 ? 'text-[#b26b00]' : 'text-late');
  const people = (list: Task[]) =>
    list.length ? (
      <span className="inline-flex -space-x-1.5">{[...new Set(list.map(t => t.assigneeId))].slice(0, 3).map(id => <Avatar key={id || 'nessuno'} name={nameOf(id) || '?'} size={24} />)}</span>
    ) : (
      <span className="text-sm text-muted">Nessuno</span>
    );

  if (open) {
    const s = flowStats(open, tasks, meId, now);
    const isAdmin = open.adminId === meId;
    const inTeam = open.team.includes(meId);
    const card = (t: Task) => {
      const ds = deadlineStatus(t.due, t.status === 'fatto', now);
      return (
        <li key={t.id} className="rounded bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.15)] p-3 space-y-2">
          <button onClick={() => onOpenTask(t)} className="block text-left font-semibold hover:underline">{t.title}</button>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {t.due && <span className={`px-1.5 py-0.5 rounded ${ds ? DUE_STYLE[ds] : ''}`}>{t.status === 'fatto' ? 'Scadeva' : 'Entro'} {formatDay(t.due)}</span>}
            {t.assigneeId ? (
              <span className="ml-auto flex items-center gap-1.5"><Avatar name={nameOf(t.assigneeId)} size={22} />{nameOf(t.assigneeId)}</span>
            ) : open.distribution === 'manuale' && isAdmin ? (
              <select aria-label={`Assegna ${t.title}`} value="" onChange={e => onSaveTask({ ...t, assigneeId: e.target.value })} className="ml-auto h-8 px-1 rounded border border-line">
                <option value="">Assegna a…</option>
                {open.team.map(id => <option key={id} value={id}>{nameOf(id)}</option>)}
              </select>
            ) : open.distribution === 'autonomo' && inTeam ? (
              <button onClick={() => onSaveTask({ ...t, assigneeId: meId, status: 'in-corso' })} className="ml-auto px-2 py-1 rounded bg-go text-white font-semibold">Lo prendo io</button>
            ) : (
              <span className="ml-auto text-muted">Da assegnare</span>
            )}
          </div>
        </li>
      );
    };
    const column = (title: string, list: Task[], color: string) => (
      <section aria-label={title} className="flex-1 min-w-[240px]">
        <h2 className="stage-head h-9 pl-3 pr-5 flex items-center gap-1.5 font-semibold" style={{ background: color }}>{title} <span className="font-normal opacity-80">{list.length}</span></h2>
        <ul className="mt-3 space-y-2">{list.map(card)}</ul>
        {list.length === 0 && <p className="mt-3 text-sm text-white/75 text-center">Nessun incarico</p>}
      </section>
    );
    return (
      <>
        <header className={pageHeader}>
          <button onClick={() => setOpenId(null)} aria-label="Torna ai flussi" className="glass glass-hover h-10 w-10 rounded flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className={pageTitle}>{open.name}</h1>
          <button onClick={() => setCreatingIn(open)} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Crea incarico</button>
          <button onClick={() => setEditing({ flow: open, isNew: false })} className={glassBtn}><Pencil className="w-4 h-4" aria-hidden /> Modifica flusso</button>
          <p className="ml-auto">Efficienza <strong className="text-lg">{s.efficiency}%</strong></p>
        </header>
        <div className="px-4 sm:px-6 pb-3 text-white/85 text-sm flex flex-wrap gap-x-5 gap-y-1">
          <span>Tempo stabilito: {open.days ? `${open.days} giorni` : 'nessuno'}</span>
          <span>Progetto: {projectName(open.projectId)}</span>
          <span>{DISTRIBUTION_LABELS[open.distribution]}</span>
          <span>Amministratore: {nameOf(open.adminId) || '—'}</span>
          <span>Team: {open.team.map(nameOf).filter(Boolean).join(', ') || '—'}</span>
        </div>
        {open.description && <p className="px-4 sm:px-6 pb-3 text-white">{open.description}</p>}
        <main className="flex-1 px-4 sm:px-6 pb-6 flex gap-4 overflow-x-auto">
          {column('In sospeso', s.pending, '#39a8ef')}
          {column('In corso', s.active, '#ffa900')}
          {column('Completato', s.done, '#47e4c2')}
        </main>
        {creatingIn && <NewTaskDialog flow={creatingIn} onCreate={title => { onSaveTask(flowTask(creatingIn, title, tasks, new Date())); setCreatingIn(null); }} onClose={() => setCreatingIn(null)} />}
        {editing && <FlowDialog {...editing} projects={projects} employees={employees} onSave={f => { onSaveFlow(f); setEditing(null); }} onDelete={id => { onDeleteFlow(id); setEditing(null); setOpenId(null); }} onClose={() => setEditing(null)} />}
      </>
    );
  }

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Flussi</h1>
        <button onClick={() => setEditing({ flow: blank(), isNew: true })} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Nuovo flusso</button>
        <GlassSearch value={query} onChange={setQuery} placeholder="Filtra e cerca" label="Cerca flussi" />
        <span className="glass h-9 px-3 rounded font-semibold flex items-center gap-1.5">
          <span className={`min-w-5 h-5 px-1 rounded-full text-xs flex items-center justify-center ${overdueTotal ? 'bg-[#ff5752] text-white' : 'bg-white/25'}`}>{overdueTotal}</span> Scaduto
        </span>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {flows.length === 0 ? (
          <div className={`${panel} p-10 text-center max-w-2xl mx-auto`}>
            <p className="text-lg font-semibold">Nessun flusso</p>
            <p className="text-ink-2 mt-1">
              Un flusso è un canale per chiedere lavoro a un reparto (es. «Reparto IT», «Amministrazione»): chiunque crea un incarico nel flusso,
              il team lo riceve con una scadenza fissa e lo assegna a turno, a mano o lo prende chi è libero. Per ogni flusso vedi quanti incarichi
              sono in sospeso, in corso e completati, e l'efficienza: quanti sono chiusi in tempo.
            </p>
            <button onClick={() => setEditing({ flow: blank(), isNew: true })} className={`${primaryBtn} mx-auto mt-4`}><Plus className="w-4 h-4" aria-hidden /> Nuovo flusso</button>
          </div>
        ) : (
          <div className={`${panel} overflow-x-auto`}>
            <table className="w-full min-w-[980px] text-left">
              <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                <tr>
                  <th className={th}>Nome</th><th className={th}>Ultima attività</th><th className={`${th} text-center`}>I miei incarichi</th><th className={th}>Azione</th>
                  <th className={`${th} text-center`}>In sospeso</th><th className={`${th} text-center`}>In corso</th><th className={`${th} text-center`}>Efficienza</th>
                  <th className={`${th} text-center`}>Completato</th><th className={th}>Amministratore del flusso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map(f => {
                  const s = flowStats(f, tasks, meId, now);
                  return (
                    <tr key={f.id} className="hover:bg-[#f6f7f9]">
                      <td className={td}>
                        <button onClick={() => setOpenId(f.id)} className="font-semibold text-link text-left hover:underline">{f.name}</button>
                        <span className="block text-sm text-ink-2">Tempo stabilito: {f.days ? `${f.days} giorni` : 'nessuno'}</span>
                        <span className="block text-sm text-ink-2">Progetto: {projectName(f.projectId)}</span>
                      </td>
                      <td className={`${td} text-sm whitespace-nowrap`}>{relativeTime(s.lastActivity, now.getTime())}</td>
                      <td className={`${td} text-center tabular-nums`}>{s.mine || <span className="text-muted">Nessuno</span>}</td>
                      <td className={td}><button onClick={() => setCreatingIn(f)} className="h-8 px-3 rounded-full bg-go text-white text-sm font-semibold whitespace-nowrap">Crea incarico</button></td>
                      <td className={`${td} text-center`}><span className="block tabular-nums font-semibold">{s.pending.length}</span>{people(s.pending)}</td>
                      <td className={`${td} text-center`}><span className="block tabular-nums font-semibold">{s.active.length}</span>{people(s.active)}</td>
                      <td className={`${td} text-center`}>
                        <span className={`text-lg font-semibold tabular-nums ${effStyle(s.efficiency)}`}>{s.efficiency}%</span>
                        {s.overdue.length > 0 && <span className="block text-xs text-late">{s.overdue.length} scaduti</span>}
                      </td>
                      <td className={`${td} text-center`}><span className="block tabular-nums font-semibold">{s.done.length}</span>{people(s.done)}</td>
                      <td className={td}>{f.adminId ? <span className="flex items-center gap-1.5"><Avatar name={nameOf(f.adminId)} size={24} />{nameOf(f.adminId)}</span> : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {shown.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessun flusso corrisponde alla ricerca.</p>}
          </div>
        )}
      </main>
      {creatingIn && <NewTaskDialog flow={creatingIn} onCreate={title => { onSaveTask(flowTask(creatingIn, title, tasks, new Date())); setCreatingIn(null); }} onClose={() => setCreatingIn(null)} />}
      {editing && <FlowDialog {...editing} projects={projects} employees={employees} onSave={f => { onSaveFlow(f); setEditing(null); }} onDelete={id => { onDeleteFlow(id); setEditing(null); }} onClose={() => setEditing(null)} />}
    </>
  );
}

function NewTaskDialog({ flow, onCreate, onClose }: { flow: Flow; onCreate: (title: string) => void; onClose: () => void }) {
  const [title, setTitle] = useState('');
  return (
    <Modal title={`Nuovo incarico in «${flow.name}»`} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (title.trim()) onCreate(title.trim()); }} className="space-y-4">
        <Field label="Cosa serve"><input required autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="Es. Configurare il PC del nuovo collega" className={field} /></Field>
        <p className="text-sm text-ink-2">
          {flow.days ? `Scadenza fra ${flow.days} giorni. ` : ''}
          {flow.distribution === 'coda' ? 'Va al prossimo membro del team, a turno.' : flow.distribution === 'manuale' ? "Lo assegna l'amministratore del flusso." : 'Lo prende chi è libero nel team.'}
        </p>
        <div className="flex gap-2">
          <button className={primaryBtn}>Crea incarico</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
        </div>
      </form>
    </Modal>
  );
}

function FlowDialog({ flow, isNew, projects, employees, onSave, onDelete, onClose }: {
  flow: Flow; isNew: boolean; projects: Project[]; employees: Employee[]; onSave: (f: Flow) => void; onDelete: (id: string) => void; onClose: () => void;
}) {
  const [d, setD] = useState(flow);
  const set = <K extends keyof Flow>(k: K, v: Flow[K]) => setD(x => ({ ...x, [k]: v }));
  const sorted = [...employees].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Modal title={isNew ? 'Nuovo flusso' : `Flusso «${flow.name}»`} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); onSave({ ...d, name: d.name.trim(), description: d.description.trim() }); }} className="space-y-4">
        <Field label="Nome"><input required autoFocus value={d.name} onChange={e => set('name', e.target.value)} placeholder="Es. Reparto IT" className={field} /></Field>
        <Field label="A cosa serve (facoltativo)"><textarea rows={2} value={d.description} onChange={e => set('description', e.target.value)} className={`${field} h-auto py-2`} /></Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Amministratore del flusso">
            <select value={d.adminId} onChange={e => set('adminId', e.target.value)} className={field}>
              <option value="">Nessuno</option>
              {sorted.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="Tempo stabilito per incarico (giorni)">
            <input type="number" min="0" max="365" value={d.days} onChange={e => set('days', Math.max(0, Math.min(365, Number(e.target.value) || 0)))} className={field} />
          </Field>
          <Field label="Progetto degli incarichi">
            <select value={d.projectId} onChange={e => set('projectId', e.target.value)} className={field}>
              <option value={NEW_PROJECT}>Nuovo progetto con il nome del flusso</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Distribuzione">
            <select value={d.distribution} onChange={e => set('distribution', e.target.value as Distribution)} className={field}>
              {(Object.keys(DISTRIBUTION_LABELS) as Distribution[]).map(k => <option key={k} value={k}>{DISTRIBUTION_LABELS[k]}</option>)}
            </select>
          </Field>
        </div>
        <fieldset>
          <legend className="text-sm text-ink-2 mb-1">Team che riceve gli incarichi</legend>
          <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1">
            {sorted.map(e => (
              <label key={e.id} className="flex items-center gap-2">
                <input type="checkbox" checked={d.team.includes(e.id)} onChange={ev => set('team', ev.target.checked ? [...d.team, e.id] : d.team.filter(x => x !== e.id))} className="w-4 h-4 accent-[#2067b0]" />
                {e.name}
              </label>
            ))}
          </div>
          {d.distribution === 'coda' && d.team.length === 0 && <p className="text-sm text-late mt-1">Con la distribuzione in coda serve almeno una persona nel team.</p>}
        </fieldset>
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <button disabled={d.distribution === 'coda' && d.team.length === 0} className={`${primaryBtn} disabled:opacity-50`}>{isNew ? 'Crea flusso' : 'Salva'}</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
          {!isNew && (
            <button type="button" onClick={() => confirm(`Eliminare il flusso «${flow.name}»? Gli incarichi restano nel loro progetto.`) && onDelete(flow.id)} className="ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" aria-hidden /> Elimina
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
