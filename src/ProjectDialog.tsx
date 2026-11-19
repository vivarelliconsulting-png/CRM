import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { PROJECT_STATUS_LABELS, PROJECT_BILLING_LABELS, type ProjectBilling, type Client, type Deal, type Project, type ProjectStatus, type Doc, type Employee } from './logic.ts';
import { Attachments } from './Attachments.tsx';
import { Modal, Field, field, primaryBtn, ghostBtn } from './ui.tsx';

interface Props {
  project: Project;
  isNew: boolean;
  taskCount: number;
  clients: Client[];
  deals: Deal[];
  employees: Employee[];
  templates: Project[];
  templateId?: string; // model already chosen (from Modelli › Crea progetto)
  /** `templateId`: the model whose groups and tasks the new project gets. */
  onSave: (project: Project, templateId?: string) => void;
  onDelete: (id: string) => void;
  docs: Doc[];
  onUpload: (files: File[]) => void;
  onOpenDoc: (doc: Doc) => void;
  onDeleteDoc: (doc: Doc) => void;
  onClose: () => void;
}

export function ProjectDialog({ project, isNew, taskCount, clients, deals, employees, templates, templateId: chosenTemplate, docs, onUpload, onOpenDoc, onDeleteDoc, onSave, onDelete, onClose }: Props) {
  const [draft, setDraft] = useState(project);
  const [templateId, setTemplateId] = useState(chosenTemplate ?? '');
  const set = <K extends keyof Project>(key: K, value: Project[K]) => setDraft(p => ({ ...p, [key]: value }));
  // With a client chosen, offer only that client's deals.
  const dealOptions = draft.clientId ? deals.filter(d => d.clientId === draft.clientId) : deals;

  return (
    <Modal title={isNew ? 'Nuovo progetto' : draft.name || 'Progetto'} onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          onSave({ ...draft, name: draft.name.trim() }, templateId || undefined);
        }}
        className="space-y-5"
      >
        <div className="grid sm:grid-cols-2 gap-3">
          {isNew && templates.length > 0 && (
            <Field label="Parti da un modello" className="sm:col-span-2">
              <select
                value={templateId}
                onChange={e => {
                  const t = templates.find(x => x.id === e.target.value);
                  setTemplateId(e.target.value);
                  if (t) setDraft(p => ({ ...p, name: p.name || t.name, description: p.description || t.description, billing: t.billing, price: t.price, participantIds: t.participantIds }));
                }}
                className={field}
              >
                <option value="">Nessun modello</option>
                {[...templates].sort((a, b) => a.name.localeCompare(b.name)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Nome del progetto" className="sm:col-span-2">
            <input required autoFocus value={draft.name} onChange={e => set('name', e.target.value)} className={field} />
          </Field>
          <Field label="Cliente">
            <select
              value={draft.clientId}
              onChange={e => setDraft(p => ({ ...p, clientId: e.target.value, dealId: '' }))}
              className={field}
            >
              <option value="">Nessun cliente</option>
              {[...clients].sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Affare collegato">
            <select value={draft.dealId} onChange={e => set('dealId', e.target.value)} className={field}>
              <option value="">Nessun affare</option>
              {dealOptions.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          </Field>
          <Field label="Responsabile">
            <select value={draft.ownerId ?? ''} onChange={e => set('ownerId', e.target.value)} className={field}>
              <option value="">Nessuno</option>
              {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="Stato del progetto">
            <select value={draft.status ?? 'aperto'} onChange={e => set('status', e.target.value as ProjectStatus)} className={field}>
              {Object.entries(PROJECT_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Data d'inizio">
            <input type="date" value={draft.startDate ?? ''} onChange={e => set('startDate', e.target.value)} className={field} />
          </Field>
          <Field label="Data di fine (scadenza)">
            <input type="date" value={draft.deadline} onChange={e => set('deadline', e.target.value)} className={field} />
          </Field>
          <Field label="Metodo di fatturazione">
            <select value={draft.billing ?? ''} onChange={e => set('billing', (e.target.value || undefined) as ProjectBilling | undefined)} className={field}>
              <option value="">—</option>
              {Object.entries(PROJECT_BILLING_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Prezzo (€)">
            <input type="number" min={0} step="0.01" value={draft.price ?? ''} onChange={e => set('price', e.target.value === '' ? undefined : Number(e.target.value))} className={field} />
          </Field>
          <label className="sm:col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={draft.template ?? false} onChange={e => set('template', e.target.checked || undefined)} className="w-4 h-4 accent-[#2067b0]" />
            È un modello: non compare tra i progetti, si usa con «Parti da un modello»
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="font-semibold mb-1">Partecipanti</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {employees.map(e => (
                <label key={e.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.participantIds?.includes(e.id) ?? false}
                    onChange={ev => set('participantIds', ev.target.checked ? [...(draft.participantIds ?? []), e.id] : (draft.participantIds ?? []).filter(id => id !== e.id))}
                    className="w-4 h-4 accent-[#2067b0]"
                  />
                  {e.name}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Descrizione" className="sm:col-span-2">
            <textarea rows={3} value={draft.description} onChange={e => set('description', e.target.value)} className={`${field} h-auto py-2`} />
          </Field>
        </div>
        {!isNew && <Attachments docs={docs} onUpload={onUpload} onOpen={onOpenDoc} onDelete={onDeleteDoc} />}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>{isNew ? 'Crea progetto' : 'Salva progetto'}</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
          {!isNew && (
            <button
              type="button"
              onClick={() =>
                confirm(`Eliminare il progetto "${project.name}"${taskCount ? ` e i suoi ${taskCount} incarichi` : ''}?`) && onDelete(project.id)
              }
              className="ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" aria-hidden /> Elimina
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
