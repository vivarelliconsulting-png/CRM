import { useState } from 'react';
import { Trash2, Check, Plus, X, Lock } from 'lucide-react';
import { TASK_COLUMNS, TASK_BILLING_LABELS, newId, type Doc, type Employee, type Project, type Task, type TaskBilling, type TaskPriority, type TaskStatus, type ChecklistItem } from './logic.ts';
import { Attachments } from './Attachments.tsx';
import { Timeline } from './Timeline.tsx';
import { blockersOf, createsCycle, dependentsOf, type TimelineEntry } from './crm.ts';
import { Modal, Field, field, primaryBtn, ghostBtn } from './ui.tsx';

interface Props {
  task: Task;
  isNew: boolean;
  projects: Project[];
  tasks: Task[]; // all of them: the same project's are offered as dependencies
  workTypes: string[]; // ones already used, offered as suggestions
  employees: Employee[];
  docs: Doc[];
  onUpload: (files: File[]) => void;
  onOpenDoc: (doc: Doc) => void;
  onDeleteDoc: (doc: Doc) => void;
  timeline: TimelineEntry[]; // the task's chat: comments and changes
  onComment: (text: string) => void;
  onSave: (task: Task) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function TaskDialog({ task, isNew, projects, tasks, workTypes, employees, docs, timeline, onComment, onUpload, onOpenDoc, onDeleteDoc, onSave, onDelete, onClose }: Props) {
  const [draft, setDraft] = useState(task);
  const [newItem, setNewItem] = useState('');
  const set = <K extends keyof Task>(key: K, value: Task[K]) => setDraft(t => ({ ...t, [key]: value }));
  const checklist = draft.checklist ?? [];
  const setItems = (items: ChecklistItem[]) => set('checklist', items.length ? items : undefined);
  const addItem = () => {
    if (!newItem.trim()) return;
    setItems([...checklist, { id: newId(), text: newItem.trim(), done: false }]);
    setNewItem('');
  };
  const sorted = [...employees].sort((a, b) => a.name.localeCompare(b.name));
  const toggle = (key: 'participantIds' | 'observerIds', id: string, on: boolean) =>
    set(key, (on ? [...(draft[key] ?? []), id] : (draft[key] ?? []).filter(x => x !== id)) as Task[typeof key]);
  const save = (t: Task) => onSave({ ...t, title: t.title.trim() });

  return (
    <Modal title={isNew ? 'Nuovo incarico' : 'Incarico'} onClose={onClose} wide={!isNew}>
      <div className={isNew ? '' : 'grid lg:grid-cols-[1fr_22rem] gap-8'}>
      <div>
      <form
        onSubmit={e => {
          e.preventDefault();
          save(draft);
        }}
        className="space-y-5"
      >
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Titolo" className="sm:col-span-2">
            <input required autoFocus value={draft.title} onChange={e => set('title', e.target.value)} className={field} />
          </Field>
          <Field label="Descrizione" className="sm:col-span-2">
            <textarea rows={3} value={draft.description ?? ''} onChange={e => set('description', e.target.value || undefined)} className={`${field} h-auto py-2`} />
          </Field>
          <Field label="Progetto" className="sm:col-span-2">
            <select value={draft.projectId} onChange={e => set('projectId', e.target.value)} className={field}>
              <option value="">Nessun progetto</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          {(() => {
            const groups = projects.find(p => p.id === draft.projectId)?.groups ?? [];
            return groups.length > 0 && (
              <Field label="Gruppo" className="sm:col-span-2">
                <select value={groups.includes(draft.group ?? '') ? draft.group : ''} onChange={e => set('group', e.target.value || undefined)} className={field}>
                  <option value="">Senza gruppo</option>
                  {groups.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
              </Field>
            );
          })()}
          {draft.projectId && (() => {
            // Other tasks of the project, in work-breakdown order; one that already waits (even indirectly) on this would make a loop.
            const others = tasks
              .filter(t => t.projectId === draft.projectId && t.id !== draft.id)
              .sort((a, b) => (a.group ?? '').localeCompare(b.group ?? '') || (a.order ?? 1e9) - (b.order ?? 1e9) || a.createdAt - b.createdAt);
            const deps = draft.dependsOn ?? [];
            const withDraft = [...tasks.filter(t => t.id !== draft.id), draft];
            const waiting = blockersOf(draft, tasks);
            const blocks = dependentsOf(draft, tasks).filter(t => t.status !== 'fatto');
            const setDeps = (ids: string[]) => set('dependsOn', ids.length ? ids : undefined);
            return (
              <fieldset className="sm:col-span-2">
                <legend className="font-semibold mb-1">Dipende da</legend>
                <p className="text-sm text-ink-2 mb-2">
                  {waiting.length
                    ? <span className="inline-flex items-center gap-1 text-late font-semibold"><Lock className="w-4 h-4" aria-hidden />Bloccato: aspetta {waiting.map(t => `«${t.title}»`).join(', ')}.</span>
                    : 'Spunta gli incarichi che devono essere finiti prima di questo.'}
                  {blocks.length > 0 && <span className="block">Questo incarico blocca: {blocks.map(t => `«${t.title}»`).join(', ')}.</span>}
                </p>
                {others.length === 0 ? <p className="text-sm text-muted">Il progetto non ha altri incarichi.</p> : (
                  <div className="max-h-48 overflow-y-auto rounded border border-line divide-y divide-line">
                    {others.map(t => {
                      const on = deps.includes(t.id);
                      const loop = !on && createsCycle(withDraft, draft.id, t.id);
                      return (
                        <label key={t.id} className={`flex items-center gap-2 px-2 py-1.5 text-sm ${loop ? 'text-muted' : 'hover:bg-[#f6f7f4]'}`} title={loop ? `Non si può: «${t.title}» aspetta già questo incarico` : undefined}>
                          <input type="checkbox" checked={on} disabled={loop} onChange={e => setDeps(e.target.checked ? [...deps, t.id] : deps.filter(id => id !== t.id))} className="w-4 h-4 accent-[#2067b0]" />
                          <span className={`flex-1 ${t.status === 'fatto' ? 'line-through text-muted' : ''}`}>{t.title}</span>
                          {t.group && <span className="text-xs text-ink-2">{t.group}</span>}
                          {loop && <span className="text-xs">aspetta questo</span>}
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>
            );
          })()}
          <Field label="Stato">
            <select value={draft.status} onChange={e => set('status', e.target.value as TaskStatus)} className={field}>
              {TASK_COLUMNS.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Priorità">
            <select value={draft.priority ?? 'B'} onChange={e => set('priority', e.target.value as TaskPriority)} className={field}>
              <option value="A">A · alta</option>
              <option value="B">B · normale</option>
              <option value="C">C · bassa</option>
            </select>
          </Field>
          <Field label="Durata stimata (minuti)">
            <input type="number" min={0} step={5} value={draft.duration ?? ''} onChange={e => set('duration', e.target.value === '' ? undefined : Number(e.target.value))} className={field} />
          </Field>
          <Field label="Data d'inizio">
            <input type="date" value={draft.startDate ?? ''} max={draft.due || undefined} onChange={e => set('startDate', e.target.value || undefined)} className={field} />
          </Field>
          <Field label="Scadenza">
            <input type="date" value={draft.due} min={draft.startDate || undefined} onChange={e => set('due', e.target.value)} className={field} />
          </Field>
          <Field label="Responsabile" className="sm:col-span-2">
            <select value={draft.assigneeId} onChange={e => set('assigneeId', e.target.value)} className={field}>
              <option value="">Nessuno</option>
              {sorted.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          {([['participantIds', 'Partecipanti'], ['observerIds', 'Osservatori']] as const).map(([key, label]) => (
            <fieldset key={key} className="sm:col-span-2">
              <legend className="font-semibold mb-1">{label}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {sorted.filter(e => e.id !== draft.assigneeId).map(e => (
                  <label key={e.id} className="flex items-center gap-2">
                    <input type="checkbox" checked={draft[key]?.includes(e.id) ?? false} onChange={ev => toggle(key, e.id, ev.target.checked)} className="w-4 h-4 accent-[#2067b0]" />
                    {e.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <Field label="Tipo di lavoro">
            <input list="task-work-types" value={draft.workType ?? ''} onChange={e => set('workType', e.target.value || undefined)} className={field} />
            <datalist id="task-work-types">{workTypes.map(w => <option key={w} value={w} />)}</datalist>
          </Field>
          <Field label="Costo (€)">
            <input type="number" min={0} step="0.01" value={draft.cost ?? ''} onChange={e => set('cost', e.target.value === '' ? undefined : Number(e.target.value))} className={field} />
          </Field>
          <Field label="Metodo di fatturazione" className="sm:col-span-2">
            <select value={draft.billing ?? ''} onChange={e => set('billing', (e.target.value || undefined) as TaskBilling | undefined)} className={field}>
              <option value="">—</option>
              {Object.entries(TASK_BILLING_LABELS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </Field>
        </div>
        <fieldset>
          <legend className="font-semibold mb-1">
            Checklist{checklist.length > 0 && <span className="ml-2 text-ink-2 font-normal tabular-nums">{checklist.filter(i => i.done).length}/{checklist.length} fatte</span>}
          </legend>
          <ul className="space-y-1">
            {checklist.map(item => (
              <li key={item.id} className="flex items-center gap-2">
                <input type="checkbox" checked={item.done} aria-label={`Fatto: ${item.text}`} onChange={e => setItems(checklist.map(x => (x.id === item.id ? { ...x, done: e.target.checked } : x)))} className="w-4 h-4 accent-[#2067b0]" />
                <span className={`flex-1 ${item.done ? 'line-through text-ink-2' : ''}`}>{item.text}</span>
                <button type="button" onClick={() => setItems(checklist.filter(x => x.id !== item.id))} aria-label={`Togli «${item.text}»`} className="p-1 rounded text-ink-2 hover:bg-paper"><X className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <input
              value={newItem}
              onChange={e => setNewItem(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }}
              placeholder="Nuova voce della checklist"
              aria-label="Nuova voce della checklist"
              className={`${field} flex-1`}
            />
            <button type="button" onClick={addItem} disabled={!newItem.trim()} className={`${ghostBtn} disabled:opacity-50`}><Plus className="w-4 h-4" aria-hidden /> Aggiungi</button>
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>{isNew ? 'Crea incarico' : 'Salva incarico'}</button>
          {!isNew && draft.status !== 'fatto' && (
            <button type="button" onClick={() => draft.title.trim() && save({ ...draft, status: 'fatto' })} className="h-10 px-3 rounded bg-go text-white font-semibold flex items-center gap-1.5">
              <Check className="w-4 h-4" aria-hidden /> Completa
            </button>
          )}
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
          {!isNew && (
            <button
              type="button"
              onClick={() => confirm(`Eliminare l'incarico "${task.title}"?`) && onDelete(task.id)}
              className="ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" aria-hidden /> Elimina
            </button>
          )}
        </div>
      </form>
      {/* Files hang off the task's id, so they appear once it exists. */}
      {!isNew && <div className="mt-5"><Attachments docs={docs} onUpload={onUpload} onOpen={onOpenDoc} onDelete={onDeleteDoc} /></div>}
      </div>
      {!isNew && (
        <aside className="lg:border-l lg:border-line lg:pl-6">
          <Timeline entries={timeline} employees={employees} onComment={onComment} />
        </aside>
      )}
      </div>
    </Modal>
  );
}
