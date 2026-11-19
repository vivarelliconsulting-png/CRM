import { useState } from 'react';
import { Plus, Trash2, Building2 } from 'lucide-react';
import { formatEuro, OUTCOME_LABELS, type Client, type Deal, type Stage, type Doc, type Employee } from './logic.ts';
import { blankCompany, type Company, type TimelineEntry } from './crm.ts';
import { Attachments } from './Attachments.tsx';
import { Timeline } from './Timeline.tsx';
import { useConfig, CustomFieldsEditor } from './config.tsx';
import { Modal, Field, field, primaryBtn, ghostBtn, OUTCOME_STYLE } from './ui.tsx';

/** Deals linked to a contact or company, with a button to start a new one. */
export function RelatedDeals({ deals, stages, onOpenDeal, onNewDeal }: { deals: Deal[]; stages: Stage[]; onOpenDeal: (d: Deal) => void; onNewDeal: () => void }) {
  const stageName = (id: string) => stages.find(s => s.id === id)?.name ?? '—';
  return (
    <section aria-labelledby="related-deals" className="border-t border-line pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id="related-deals" className="font-semibold text-lg">Affari ({deals.length})</h3>
        <button type="button" onClick={onNewDeal} className="h-9 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
          <Plus className="w-4 h-4" aria-hidden /> Nuovo affare
        </button>
      </div>
      {deals.length === 0 ? (
        <p className="text-muted mt-1">Nessun affare.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {deals.map(d => (
            <li key={d.id}>
              <button type="button" onClick={() => onOpenDeal(d)} className="w-full py-2 flex items-center gap-3 text-left hover:bg-paper rounded px-1">
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-link truncate">{d.title}</span>
                  <span className="block text-sm text-ink-2">{stageName(d.stageId)}</span>
                </span>
                <span className={`text-sm font-semibold px-2 py-0.5 rounded ${OUTCOME_STYLE[d.outcome]}`}>{OUTCOME_LABELS[d.outcome]}</span>
                <span className="font-semibold tabular-nums w-24 text-right">{formatEuro(d.amount)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const NEW = '__new__';

interface Props {
  client: Client;
  isNew: boolean;
  deals: Deal[];
  stages: Stage[];
  companies: Company[];
  employees: Employee[];
  timeline: TimelineEntry[];
  onComment: (text: string) => void;
  onSave: (client: Client, newCompany?: Company) => void;
  onDelete: (id: string) => void;
  onOpenDeal: (deal: Deal) => void;
  onNewDeal: (clientId: string, companyId: string) => void;
  onOpenCompany: (company: Company) => void;
  docs: Doc[];
  onUpload: (files: File[]) => void;
  onOpenDoc: (doc: Doc) => void;
  onDeleteDoc: (doc: Doc) => void;
  onClose: () => void;
}

/** A person: who they are, which company they belong to, their deals, files and history. */
export function ClientDialog(p: Props) {
  const { client, isNew, deals, companies, employees, onSave, onDelete, onClose } = p;
  const [draft, setDraft] = useState({ ...client, companyId: client.companyId ?? '' });
  const [newCompanyName, setNewCompanyName] = useState(client.company ?? '');
  const { lists } = useConfig();
  const set = (key: keyof Client, value: string) => setDraft(c => ({ ...c, [key]: value }));
  const company = companies.find(c => c.id === draft.companyId);

  return (
    <Modal title={isNew ? 'Nuovo contatto' : draft.name || 'Contatto'} onClose={onClose} wide={!isNew}>
      <div className={isNew ? '' : 'grid lg:grid-cols-[1fr_22rem] gap-8'}>
        <form
          onSubmit={e => {
            e.preventDefault();
            const created = draft.companyId === NEW && newCompanyName.trim() ? blankCompany(newCompanyName.trim()) : undefined;
            onSave({ ...draft, name: draft.name.trim(), company: '', companyId: created ? created.id : draft.companyId === NEW ? '' : draft.companyId }, created);
          }}
          className="space-y-5"
        >
          <div className="grid sm:grid-cols-[7rem_1fr] gap-3">
            <Field label="Formula">
              <select value={draft.title ?? ''} onChange={e => set('title', e.target.value)} className={field}>
                <option value="">—</option>
                {['Sig.', 'Sig.ra', 'Dott.', 'Dott.ssa', 'Ing.', 'Avv.'].map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Nome e cognome">
              <input required autoFocus value={draft.name} onChange={e => set('name', e.target.value)} className={field} />
            </Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Azienda">
              <div className="flex gap-1">
                <select value={draft.companyId} onChange={e => set('companyId', e.target.value)} className={field}>
                  <option value="">Nessuna (privato)</option>
                  {[...companies].sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value={NEW}>+ Nuova azienda…</option>
                </select>
                {company && (
                  <button type="button" onClick={() => p.onOpenCompany(company)} className="px-2 rounded border border-line text-ink-2 hover:bg-paper" aria-label={`Apri ${company.name}`} title="Apri l'azienda">
                    <Building2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </Field>
            {draft.companyId === NEW ? (
              <Field label="Nome della nuova azienda">
                <input required value={newCompanyName} onChange={e => setNewCompanyName(e.target.value)} className={field} />
              </Field>
            ) : (
              <Field label="Posizione in azienda">
                <input value={draft.position ?? ''} onChange={e => set('position', e.target.value)} placeholder="Es. Titolare, Marketing" className={field} />
              </Field>
            )}
            <Field label="Telefono"><input type="tel" value={draft.phone} onChange={e => set('phone', e.target.value)} className={field} /></Field>
            <Field label="E-mail"><input type="email" value={draft.email} onChange={e => set('email', e.target.value)} className={field} /></Field>
            <Field label="Tipo contatto">
              <select value={draft.type ?? ''} onChange={e => set('type', e.target.value)} className={field}>
                <option value="">—</option>
                {lists.contactType.map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Origine">
              <select value={draft.source ?? ''} onChange={e => set('source', e.target.value)} className={field}>
                <option value="">—</option>
                {lists.source.map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Responsabile">
              <select value={draft.ownerId ?? ''} onChange={e => set('ownerId', e.target.value)} className={field}>
                <option value="">Nessuno</option>
                {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </Field>
            <label className="sm:col-span-2 flex items-center gap-2">
              <input type="checkbox" checked={Boolean(draft.newsletter)} onChange={e => setDraft(c => ({ ...c, newsletter: e.target.checked }))} className="w-5 h-5 accent-[#2067b0]" />
              Ha dato il consenso a ricevere email di marketing
            </label>
            <Field label="Codice fiscale / P.IVA (privati)"><input value={draft.vat} onChange={e => set('vat', e.target.value)} className={field} /></Field>
            <Field label="Note" className="sm:col-span-2">
              <textarea rows={2} value={draft.notes} onChange={e => set('notes', e.target.value)} className={`${field} h-auto py-2`} />
            </Field>
          </div>

          <CustomFieldsEditor entity="client" values={draft.custom} onChange={v => setDraft(c => ({ ...c, custom: v }))} />

          {!isNew && <RelatedDeals deals={deals} stages={p.stages} onOpenDeal={p.onOpenDeal} onNewDeal={() => p.onNewDeal(client.id, draft.companyId === NEW ? '' : draft.companyId)} />}
          {!isNew && <Attachments docs={p.docs} onUpload={p.onUpload} onOpen={p.onOpenDoc} onDelete={p.onDeleteDoc} />}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <button className={primaryBtn}>{isNew ? 'Crea contatto' : 'Salva'}</button>
            <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
            {!isNew && (
              <button
                type="button"
                disabled={deals.length > 0}
                title={deals.length ? 'Il contatto ha degli affari: eliminali o collegali a un altro contatto prima' : undefined}
                onClick={() => confirm(`Eliminare il contatto "${client.name}"?`) && onDelete(client.id)}
                className="ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5 disabled:text-muted disabled:hover:bg-transparent disabled:cursor-not-allowed"
              >
                <Trash2 className="w-4 h-4" aria-hidden /> Elimina
              </button>
            )}
          </div>
        </form>
        {!isNew && (
          <aside className="lg:border-l lg:border-line lg:pl-6">
            <Timeline entries={p.timeline} employees={employees} onComment={p.onComment} />
          </aside>
        )}
      </div>
    </Modal>
  );
}
