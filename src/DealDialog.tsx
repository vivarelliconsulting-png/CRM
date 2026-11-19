import { useEffect, useRef, useState } from 'react';
import { Trash2, Trophy, XCircle, RotateCcw, Plus, FileText, Building2, User } from 'lucide-react';
import {
  OUTCOME_LABELS, VAT_RATES, dealProbability, formatEuro, blankClient, dateKey, itemTotals, formatEuroCents,
  type Deal, type DealItem, type Activity, type Client, type Outcome, type Employee, type Product, type Doc,
} from './logic.ts';
import { RECURRENCE_LABELS, blankCompany, pipelineOf, type Company, type Pipeline, type Recurrence, type TimelineEntry } from './crm.ts';
import { Modal, Field, field, primaryBtn, ghostBtn, OUTCOME_STYLE } from './ui.tsx';
import { Attachments } from './Attachments.tsx';
import { Timeline } from './Timeline.tsx';
import { ItemsEditor } from './ItemsEditor.tsx';
import { ActivitiesEditor } from './ActivitiesEditor.tsx';
import { invoiceState, INVOICE_STATE_LABELS, type Invoice } from './billing.ts';
import { STATE_STYLE } from './InvoiceDialog.tsx';
import { useConfig, CustomFieldsEditor } from './config.tsx';

interface Props {
  deal: Deal;
  isNew: boolean;
  focusActivity: boolean;
  activities: Activity[];
  clients: Client[];
  companies: Company[];
  employees: Employee[];
  products: Product[];
  pipelines: Pipeline[];
  docs: Doc[];
  timeline: TimelineEntry[];
  now: Date;
  onSave: (deal: Deal, activities: Activity[], created: { client?: Client; company?: Company }, openQuote: boolean) => void;
  onComment: (text: string) => void;
  invoices: Invoice[];
  onNewInvoice: (deal: Deal) => void;
  onOpenInvoice: (inv: Invoice) => void;
  onDelete: (id: string) => void;
  onOpenClient: (c: Client) => void;
  onOpenCompany: (c: Company) => void;
  onUpload: (files: File[]) => void;
  onOpenDoc: (doc: Doc) => void;
  onDeleteDoc: (doc: Doc) => void;
  onClose: () => void;
}

const NEW = '__new__';


export function DealDialog(props: Props) {
  const { deal, isNew, focusActivity, activities, clients, companies, employees, products, pipelines, docs, now, onSave, onDelete, onClose } = props;
  const activityNote = useRef<HTMLInputElement>(null);
  const { lists } = useConfig();
  const [draft, setDraft] = useState<Deal>({
    ...deal,
    pipelineId: pipelineOf(deal),
    companyId: deal.companyId ?? '',
    startDate: deal.startDate || dateKey(new Date(deal.createdAt)),
    closeDate: deal.closeDate ?? '',
    recurrence: deal.recurrence ?? 'none',
  });
  const [newClientName, setNewClientName] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');
  const [closing, setClosing] = useState(false);
  const [lostReason, setLostReason] = useState(deal.lostReason ?? '');
  const [acts, setActs] = useState(activities);

  useEffect(() => {
    if (focusActivity) activityNote.current?.focus();
  }, [focusActivity]);

  const set = <K extends keyof Deal>(key: K, value: Deal[K]) => setDraft(d => ({ ...d, [key]: value }));
  const pipeline = pipelines.find(p => p.id === draft.pipelineId) ?? pipelines[0];
  const stages = pipeline?.stages ?? [];
  const stageIndex = stages.findIndex(s => s.id === draft.stageId);
  // With product lines, the deal amount is their net total.
  const setItems = (items: DealItem[]) => setDraft(d => ({ ...d, items, amount: items.length ? itemTotals(items).net : d.amount }));
  const companyContacts = draft.companyId && draft.companyId !== NEW ? clients.filter(c => c.companyId === draft.companyId) : clients;
  const company = companies.find(c => c.id === draft.companyId);
  const contact = clients.find(c => c.id === draft.clientId);

  const commit = (outcome: Outcome = draft.outcome, openQuote = false, reason = draft.lostReason ?? '') => {
    const title = draft.title.trim();
    if (!title) return;
    const company = draft.companyId === NEW && newCompanyName.trim() ? blankCompany(newCompanyName.trim()) : undefined;
    const companyId = company ? company.id : draft.companyId === NEW ? '' : draft.companyId;
    const client = draft.clientId === NEW && newClientName.trim() ? { ...blankClient(newClientName.trim()), companyId: companyId ?? '' } : undefined;
    const closedAt = outcome === 'aperto' ? undefined : outcome === deal.outcome ? deal.closedAt ?? Date.now() : Date.now();
    const items = draft.items.filter(it => it.name.trim()).map(it => ({ ...it, name: it.name.trim() }));
    onSave(
      {
        ...draft, title, outcome, closedAt, items, companyId,
        lostReason: outcome === 'perso' ? reason : '',
        clientId: client ? client.id : draft.clientId === NEW ? '' : draft.clientId,
      },
      acts,
      { client, company },
      openQuote
    );
  };

  return (
    <Modal
      onClose={onClose}
      wide
      title={
        <span className="flex items-center gap-3">
          {isNew ? 'Nuovo affare' : `${deal.number ? `Affare ${deal.number}: ` : ''}${draft.title || 'Affare'}`}
          {!isNew && draft.outcome !== 'aperto' && (
            <span className={`text-sm font-semibold px-2 py-0.5 rounded ${OUTCOME_STYLE[draft.outcome]}`}>
              {OUTCOME_LABELS[draft.outcome]}{draft.outcome === 'perso' && draft.lostReason ? `: ${draft.lostReason}` : ''}
            </span>
          )}
        </span>
      }
    >
      {/* Stage bar, as in the original: click a stage to move the deal there, or close it. */}
      <div className="mb-5">
        <div className="flex gap-1 overflow-x-auto pb-1" role="group" aria-label="Fase dell'affare">
          {stages.map((s, i) => {
            const reached = draft.outcome === 'vinto' || i <= stageIndex;
            return (
              <button
                key={s.id}
                type="button"
                disabled={draft.outcome !== 'aperto'}
                onClick={() => set('stageId', s.id)}
                aria-pressed={s.id === draft.stageId}
                className="stage-head min-w-28 flex-1 h-9 pl-3 pr-5 text-left text-sm font-semibold truncate disabled:cursor-default"
                style={{ background: reached ? s.color : '#e5e8ec', color: reached ? undefined : '#6a737f' }}
              >
                {s.name}
              </button>
            );
          })}
          {!isNew && draft.outcome === 'aperto' && (
            <button type="button" onClick={() => setClosing(c => !c)} aria-expanded={closing} className="stage-head min-w-32 h-9 pl-3 pr-5 text-sm font-semibold bg-[#e5e8ec] text-ink-2 hover:bg-[#d5dae0]">
              Chiudi affare
            </button>
          )}
        </div>
        {closing && (
          <div className="mt-2 rounded border border-line bg-paper p-3 flex flex-wrap items-end gap-3">
            <button type="button" onClick={() => commit('vinto')} className="h-10 px-4 rounded bg-go text-white font-semibold flex items-center gap-1.5">
              <Trophy className="w-4 h-4" aria-hidden /> Affare vinto
            </button>
            <span className="text-ink-2 pb-2">oppure</span>
            <Field label="Motivo della perdita">
              <select value={lostReason} onChange={e => setLostReason(e.target.value)} className={field}>
                <option value="">Scegli…</option>
                {lists.lostReason.map(r => <option key={r}>{r}</option>)}
              </select>
            </Field>
            <button type="button" disabled={!lostReason} onClick={() => commit('perso', false, lostReason)} className="h-10 px-4 rounded bg-late text-white font-semibold flex items-center gap-1.5 disabled:opacity-50">
              <XCircle className="w-4 h-4" aria-hidden /> Affare perso
            </button>
          </div>
        )}
        {draft.recurrence && draft.recurrence !== 'none' && draft.outcome === 'aperto' && (
          <p className="mt-2 text-sm text-ink-2">Ricorrente ({RECURRENCE_LABELS[draft.recurrence].toLowerCase()}): quando lo segni vinto, il CRM crea da solo l'affare del periodo successivo.</p>
        )}
      </div>

      <div className="grid lg:grid-cols-[1fr_22rem] gap-8">
        <form
          onSubmit={e => {
            e.preventDefault();
            commit();
          }}
          className="space-y-5 min-w-0"
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Titolo" className="sm:col-span-2">
              <input required autoFocus={!focusActivity} value={draft.title} onChange={e => set('title', e.target.value)} className={field} />
            </Field>
            <Field label={draft.items.length ? 'Importo netto (dalle righe prodotto)' : 'Importo (€)'}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={draft.amount || ''}
                readOnly={draft.items.length > 0}
                onChange={e => set('amount', Math.max(0, Number(e.target.value) || 0))}
                className={`${field} read-only:bg-paper`}
              />
            </Field>
            <Field label="Pipeline">
              <select
                value={draft.pipelineId}
                onChange={e => {
                  const p = pipelines.find(x => x.id === e.target.value);
                  setDraft(d => ({ ...d, pipelineId: e.target.value, stageId: p?.stages[0]?.id ?? d.stageId }));
                }}
                className={field}
              >
                {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Azienda">
              <div className="flex gap-1">
                <select value={draft.companyId} onChange={e => set('companyId', e.target.value)} className={field}>
                  <option value="">Nessuna (privato)</option>
                  {[...companies].sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value={NEW}>+ Nuova azienda…</option>
                </select>
                {company && (
                  <button type="button" onClick={() => props.onOpenCompany(company)} className="px-2 rounded border border-line text-ink-2 hover:bg-paper" aria-label={`Apri ${company.name}`} title="Apri l'azienda">
                    <Building2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </Field>
            <Field label="Contatto">
              <div className="flex gap-1">
                <select value={draft.clientId} onChange={e => set('clientId', e.target.value)} className={field}>
                  <option value="">Nessuno</option>
                  {[...companyContacts].sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value={NEW}>+ Nuovo contatto…</option>
                </select>
                {contact && (
                  <button type="button" onClick={() => props.onOpenClient(contact)} className="px-2 rounded border border-line text-ink-2 hover:bg-paper" aria-label={`Apri ${contact.name}`} title="Apri il contatto">
                    <User className="w-4 h-4" />
                  </button>
                )}
              </div>
            </Field>
            {draft.companyId === NEW && (
              <Field label="Nome della nuova azienda">
                <input required value={newCompanyName} onChange={e => setNewCompanyName(e.target.value)} className={field} />
              </Field>
            )}
            {draft.clientId === NEW && (
              <Field label="Nome del nuovo contatto">
                <input required value={newClientName} onChange={e => setNewClientName(e.target.value)} className={field} />
              </Field>
            )}
            <Field label="Responsabile">
              <select value={draft.ownerId} onChange={e => set('ownerId', e.target.value)} className={field}>
                <option value="">Nessuno</option>
                {[...employees].sort((a, b) => a.name.localeCompare(b.name)).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </Field>
            <Field label="Tipo affare">
              <select value={draft.dealType ?? ''} onChange={e => set('dealType', e.target.value)} className={field}>
                <option value="">—</option>
                {lists.dealType.map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Data di inizio">
              <input type="date" value={draft.startDate} onChange={e => set('startDate', e.target.value)} className={field} />
            </Field>
            <Field label="Chiusura prevista">
              <input type="date" value={draft.closeDate} onChange={e => set('closeDate', e.target.value)} className={field} />
            </Field>
            <Field label="Probabilità (%)">
              <input
                type="number"
                min="0"
                max="100"
                value={draft.probability ?? ''}
                placeholder={`${dealProbability({ ...draft, probability: undefined }, stages)} (dalla fase)`}
                onChange={e => set('probability', e.target.value === '' ? undefined : Math.min(100, Math.max(0, Number(e.target.value))))}
                className={field}
              />
            </Field>
            <Field label="Costi previsti (€)">
              <input type="number" min="0" step="0.01" value={draft.cost ?? ''} onChange={e => set('cost', e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)))} className={field} />
            </Field>
            {draft.cost != null && (
              <p className="sm:col-span-2 -mt-1 text-ink-2">
                Margine: <strong className="text-ink">{formatEuro(draft.amount - draft.cost)}</strong>
                {draft.amount > 0 && ` (${Math.round(((draft.amount - draft.cost) / draft.amount) * 100)}%)`}
              </p>
            )}
            <Field label="Origine">
              <select value={draft.source ?? ''} onChange={e => set('source', e.target.value)} className={field}>
                <option value="">—</option>
                {lists.source.map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Affare ricorrente">
              <select value={draft.recurrence} onChange={e => set('recurrence', e.target.value as Recurrence)} className={field}>
                {Object.entries(RECURRENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
          </div>

          <CustomFieldsEditor entity="deal" values={draft.custom} onChange={v => set('custom', v)} />

          <ItemsEditor items={draft.items} products={products} onChange={setItems} empty="Nessuna riga: l'importo si inserisce a mano. Aggiungi righe dal catalogo per calcolarlo e fare il preventivo." />

          {!isNew && (
            <section aria-labelledby="deal-invoices" className="border-t border-line pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 id="deal-invoices" className="font-semibold text-lg">Fatture ({props.invoices.length})</h3>
                <button type="button" onClick={() => props.onNewInvoice({ ...deal, ...draft })} className="h-9 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
                  <Plus className="w-4 h-4" aria-hidden /> Crea fattura
                </button>
              </div>
              {props.invoices.length > 0 && (
                <ul className="mt-2 divide-y divide-line">
                  {props.invoices.map(inv => {
                    const st = invoiceState(inv, now);
                    return (
                      <li key={inv.id}>
                        <button type="button" onClick={() => props.onOpenInvoice(inv)} className="w-full py-2 flex items-center gap-3 text-left hover:bg-paper rounded px-1">
                          <span className="flex-1 font-semibold text-link">{inv.number ? `Fattura n. ${inv.number}` : 'Bozza di fattura'}</span>
                          <span className={`text-sm font-semibold px-2 py-0.5 rounded ${STATE_STYLE[st.state]}`}>{INVOICE_STATE_LABELS[st.state]}</span>
                          <span className="tabular-nums w-28 text-right">{formatEuroCents(st.gross)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          <ActivitiesEditor acts={acts} setActs={setActs} link={{ dealId: draft.id }} now={now} noteRef={activityNote} />

          {!isNew && <Attachments docs={docs} onUpload={props.onUpload} onOpen={props.onOpenDoc} onDelete={props.onDeleteDoc} />}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <button className={primaryBtn}>{isNew ? 'Crea affare' : 'Salva'}</button>
            {draft.items.length > 0 && (
              <button type="button" onClick={() => commit(draft.outcome, true)} className="h-10 px-3 rounded font-semibold text-link hover:bg-paper flex items-center gap-1.5">
                <FileText className="w-4 h-4" aria-hidden /> Salva e fai preventivo
              </button>
            )}
            {!isNew && draft.outcome !== 'aperto' && (
              <button type="button" onClick={() => commit('aperto')} className="h-10 px-3 rounded font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4" aria-hidden /> Riapri
              </button>
            )}
            <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
            {!isNew && (
              <button
                type="button"
                onClick={() => confirm(`Eliminare l'affare "${deal.title}", le sue attività e i suoi documenti?`) && onDelete(deal.id)}
                className="ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" aria-hidden /> Elimina
              </button>
            )}
          </div>
        </form>

        <aside className="lg:border-l lg:border-line lg:pl-6 min-w-0">
          {isNew ? (
            <p className="text-muted">La cronologia comincia quando crei l'affare.</p>
          ) : (
            <Timeline entries={props.timeline} employees={employees} onComment={props.onComment} />
          )}
        </aside>
      </div>
    </Modal>
  );
}
