import { useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { ACTIVITY_LABELS, TASK_COLUMNS, formatDue, dueStatus, formatEuro, PROJECT_STATUS_LABELS, type Client, type Deal, type Stage, type Doc, type Employee, type Activity, type Project, type Task } from './logic.ts';
import { INVOICE_STATE_LABELS, invoiceState, type Invoice } from './billing.ts';
import { type Company, type TimelineEntry } from './crm.ts';
import { Attachments } from './Attachments.tsx';
import { Timeline } from './Timeline.tsx';
import { useConfig, CustomFieldsEditor } from './config.tsx';
import { RelatedDeals } from './ClientDialog.tsx';
import { Modal, Field, field, primaryBtn, ghostBtn, Avatar, DUE_STYLE } from './ui.tsx';
import type { ReactNode } from 'react';

interface Props {
  company: Company;
  isNew: boolean;
  contacts: Client[];
  deals: Deal[];
  stages: Stage[];
  employees: Employee[];
  timeline: TimelineEntry[];
  onComment: (text: string) => void;
  onSave: (company: Company) => void;
  onDelete: (id: string) => void;
  onOpenContact: (c: Client) => void;
  onNewContact: (companyId: string) => void;
  onOpenDeal: (d: Deal) => void;
  onNewDeal: (companyId: string) => void;
  docs: Doc[];
  onUpload: (files: File[]) => void;
  onOpenDoc: (doc: Doc) => void;
  onDeleteDoc: (doc: Doc) => void;
  onClose: () => void;
  companies: Company[]; // all of them, to link related companies
  activities: Activity[]; // open calls/meetings of the company's deals
  projects: Project[];
  tasks: Task[]; // open tasks of those projects
  invoices: Invoice[];
  now: Date;
  onOpenCompany: (c: Company) => void;
  onOpenProject: (id: string) => void;
  onOpenTask: (t: Task) => void;
  onOpenInvoice: (inv: Invoice) => void;
}

/** One collapsible block of linked records, as in Teamleader's company page; open when it has something. */
function Linked({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <details open={count > 0} className="border-t border-line pt-3 group">
      <summary className="cursor-pointer font-semibold text-lg list-none flex items-center gap-2">
        <span className="text-ink-2 group-open:rotate-90 transition-transform" aria-hidden>›</span>
        {title} <span className="font-normal text-ink-2">({count})</span>
      </summary>
      {count === 0 ? <p className="text-muted mt-1">Niente da mostrare.</p> : <ul className="mt-2 divide-y divide-line">{children}</ul>}
    </details>
  );
}
const row = 'w-full py-2 px-1 flex items-center gap-3 text-left hover:bg-paper rounded';

/** A company: its data, the people who work there, its deals, files and history. */
export function CompanyDialog(p: Props) {
  const { company, isNew, contacts, deals, employees, onSave, onDelete, onClose } = p;
  const [d, setD] = useState(company);
  const set = (key: keyof Company, value: string) => setD(x => ({ ...x, [key]: value }));
  const { lists } = useConfig();
  const linked = contacts.length + deals.length;
  const related = p.companies.filter(c => c.id !== company.id && (d.relatedIds?.includes(c.id) || c.relatedIds?.includes(company.id)));
  const linkable = p.companies.filter(c => c.id !== company.id && !related.includes(c)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Modal title={isNew ? 'Nuova azienda' : d.name || 'Azienda'} onClose={onClose} wide={!isNew}>
      <div className={isNew ? '' : 'grid lg:grid-cols-[1fr_22rem] gap-8'}>
        <form onSubmit={e => { e.preventDefault(); onSave({ ...d, name: d.name.trim() }); }} className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Ragione sociale" className="sm:col-span-2"><input required autoFocus value={d.name} onChange={e => set('name', e.target.value)} className={field} /></Field>
            <Field label="Partita IVA"><input value={d.vat} onChange={e => set('vat', e.target.value)} className={field} /></Field>
            <Field label="Sito web"><input value={d.website} onChange={e => set('website', e.target.value)} placeholder="www.esempio.it" className={field} /></Field>
            <Field label="Codice fiscale"><input value={d.taxCode ?? ''} onChange={e => set('taxCode', e.target.value)} className={field} /></Field>
            <Field label="PEC"><input type="email" value={d.pec ?? ''} onChange={e => set('pec', e.target.value)} className={field} /></Field>
            <Field label="Codici ATECO"><input value={d.ateco ?? ''} onChange={e => set('ateco', e.target.value)} placeholder="01.13.1, 01.13" className={field} /></Field>
            <Field label="Etichette" className="sm:col-span-2"><input value={d.tags ?? ''} onChange={e => set('tags', e.target.value)} placeholder="Finanza agevolata, Cliente VIP" className={field} /></Field>
            <Field label="Telefono"><input type="tel" value={d.phone} onChange={e => set('phone', e.target.value)} className={field} /></Field>
            <Field label="E-mail"><input type="email" value={d.email} onChange={e => set('email', e.target.value)} className={field} /></Field>
            <Field label="Indirizzo" className="sm:col-span-2"><input value={d.address} onChange={e => set('address', e.target.value)} className={field} /></Field>
            <Field label="Tipo">
              <select value={d.type} onChange={e => set('type', e.target.value)} className={field}>
                <option value="">—</option>
                {[...lists.contactType, ...(d.type && !lists.contactType.includes(d.type) ? [d.type] : [])].map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Origine">
              <select value={d.source} onChange={e => set('source', e.target.value)} className={field}>
                <option value="">—</option>
                {[...lists.source, ...(d.source && !lists.source.includes(d.source) ? [d.source] : [])].map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Responsabile">
              <select value={d.ownerId} onChange={e => set('ownerId', e.target.value)} className={field}>
                <option value="">Nessuno</option>
                {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </Field>
            <Field label="Considerazioni (note)" className="sm:col-span-2"><textarea rows={2} value={d.notes} onChange={e => set('notes', e.target.value)} className={`${field} h-auto py-2`} /></Field>
          </div>

          <CustomFieldsEditor entity="company" values={d.custom} onChange={v => setD(x => ({ ...x, custom: v }))} />

          {!isNew && (
            <section aria-labelledby="company-contacts" className="border-t border-line pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 id="company-contacts" className="font-semibold text-lg">Contatti ({contacts.length})</h3>
                <button type="button" onClick={() => p.onNewContact(company.id)} className="h-9 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4" aria-hidden /> Aggiungi persona
                </button>
              </div>
              {contacts.length === 0 ? (
                <p className="text-muted mt-1">Nessuna persona collegata.</p>
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {contacts.map(c => (
                    <li key={c.id}>
                      <button type="button" onClick={() => p.onOpenContact(c)} className="w-full py-2 flex items-center gap-3 text-left hover:bg-paper rounded px-1">
                        <Avatar name={c.name} size={30} />
                        <span className="flex-1 min-w-0">
                          <span className="block font-semibold text-link">{c.title ? `${c.title} ` : ''}{c.name}</span>
                          <span className="block text-sm text-ink-2 truncate">{[c.position, c.phone, c.email].filter(Boolean).join(' · ') || '—'}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {!isNew && <RelatedDeals deals={deals} stages={p.stages} onOpenDeal={p.onOpenDeal} onNewDeal={() => p.onNewDeal(company.id)} />}
          {!isNew && (
            <>
              <Linked title="Società collegate" count={related.length}>
                {related.map(c => (
                  <li key={c.id} className="flex items-center">
                    <button type="button" onClick={() => p.onOpenCompany(c)} className={`${row} font-semibold text-link`}>{c.name}</button>
                    {d.relatedIds?.includes(c.id) && (
                      <button type="button" onClick={() => setD(x => ({ ...x, relatedIds: x.relatedIds?.filter(id => id !== c.id) }))} className="h-8 px-2 rounded text-sm text-ink-2 hover:bg-paper">Scollega</button>
                    )}
                  </li>
                ))}
              </Linked>
              {linkable.length > 0 && (
                <select aria-label="Collega un'altra società" value="" onChange={e => setD(x => ({ ...x, relatedIds: [...(x.relatedIds ?? []), e.target.value] }))} className={`${field} mt-2`}>
                  <option value="">Collega un'altra società…</option>
                  {linkable.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
              <Linked title="Chiamate e incontri aperti" count={p.activities.length}>
                {p.activities.map(a => {
                  const deal = deals.find(x => x.id === a.dealId)!;
                  return (
                    <li key={a.id}>
                      <button type="button" onClick={() => p.onOpenDeal(deal)} className={row}>
                        <span className={`text-sm px-2 py-0.5 rounded font-semibold whitespace-nowrap ${DUE_STYLE[dueStatus(a, p.now)]}`}>{formatDue(a.due, p.now)}</span>
                        <span className="flex-1 min-w-0 truncate">{ACTIVITY_LABELS[a.type]}{a.note ? `: ${a.note}` : ''}</span>
                        <span className="text-sm text-ink-2 truncate">{deal.title}</span>
                      </button>
                    </li>
                  );
                })}
              </Linked>
              <Linked title="Progetti" count={p.projects.length}>
                {p.projects.map(pr => (
                  <li key={pr.id}>
                    <button type="button" onClick={() => p.onOpenProject(pr.id)} className={row}>
                      <span className="w-10 text-ink-2 tabular-nums">{pr.number ?? ''}</span>
                      <span className="flex-1 min-w-0 font-semibold text-link truncate">{pr.name}</span>
                      <span className="text-sm">{PROJECT_STATUS_LABELS[pr.status ?? 'aperto']}</span>
                      <span className="w-24 text-right tabular-nums">{pr.price != null ? formatEuro(pr.price) : '—'}</span>
                    </button>
                  </li>
                ))}
              </Linked>
              <Linked title="Incarichi aperti" count={p.tasks.length}>
                {p.tasks.map(t => (
                  <li key={t.id}>
                    <button type="button" onClick={() => p.onOpenTask(t)} className={row}>
                      <span className="flex-1 min-w-0 truncate">{t.title}</span>
                      <span className="text-sm text-ink-2">{TASK_COLUMNS.find(c => c.id === t.status)?.name}</span>
                      <span className="text-sm text-ink-2 w-40 truncate">{employees.find(e => e.id === t.assigneeId)?.name ?? 'Non assegnato'}</span>
                    </button>
                  </li>
                ))}
              </Linked>
              <Linked title="Fatture" count={p.invoices.length}>
                {p.invoices.map(inv => {
                  const st = invoiceState(inv, p.now);
                  return (
                    <li key={inv.id}>
                      <button type="button" onClick={() => p.onOpenInvoice(inv)} className={row}>
                        <span className="flex-1 font-semibold text-link">{inv.number || 'Bozza'}</span>
                        <span className="text-sm">{INVOICE_STATE_LABELS[st.state]}</span>
                        <span className="w-24 text-right tabular-nums">{formatEuro(st.gross)}</span>
                      </button>
                    </li>
                  );
                })}
              </Linked>
            </>
          )}
          {!isNew && <Attachments docs={p.docs} onUpload={p.onUpload} onOpen={p.onOpenDoc} onDelete={p.onDeleteDoc} />}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <button className={primaryBtn}>{isNew ? 'Crea azienda' : 'Salva'}</button>
            <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
            {!isNew && (
              <button
                type="button"
                disabled={linked > 0}
                title={linked ? 'Ci sono contatti o affari collegati: scollegali prima' : undefined}
                onClick={() => confirm(`Eliminare l'azienda "${company.name}"?`) && onDelete(company.id)}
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
