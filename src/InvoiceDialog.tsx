import { useState } from 'react';
import { Trash2, Printer, Send, Ban, Plus, Mail } from 'lucide-react';
import { newId, dateKey, formatEuroCents, type Client, type Deal, type Product, type Settings } from './logic.ts';
import type { Company } from './crm.ts';
import { invoiceState, invoiceMailto, INVOICE_STATE_LABELS, PAYMENT_METHODS, type Invoice, type InvoiceState } from './billing.ts';
import { ItemsEditor } from './ItemsEditor.tsx';
import { Modal, Field, field, primaryBtn, ghostBtn } from './ui.tsx';

export const STATE_STYLE: Record<InvoiceState, string> = {
  bozza: 'bg-paper text-ink-2',
  'da-incassare': 'bg-[#e6f1fb] text-link',
  parziale: 'bg-[#fff1c7] text-today',
  pagata: 'bg-[#e1f5e7] text-go',
  scaduta: 'bg-late text-white',
  annullata: 'bg-paper text-muted line-through',
};

interface Props {
  invoice: Invoice;
  isNew: boolean;
  deals: Deal[];
  companies: Company[];
  clients: Client[];
  products: Product[];
  now: Date;
  settings: Settings;
  signature: string; // of the person using the app
  onSave: (inv: Invoice) => void;
  onIssue: (inv: Invoice) => void;
  onPrint: (inv: Invoice) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function InvoiceDialog({ invoice, isNew, deals, companies, clients, products, now, settings, signature, onSave, onIssue, onPrint, onDelete, onClose }: Props) {
  const [d, setD] = useState(invoice);
  const set = <K extends keyof Invoice>(key: K, value: Invoice[K]) => setD(x => ({ ...x, [key]: value }));
  const st = invoiceState(d, now);
  const draft = d.status === 'bozza';
  const [pay, setPay] = useState({ date: dateKey(now), amount: '', method: 'Bonifico', note: '' });
  const contacts = d.companyId ? clients.filter(c => c.companyId === d.companyId) : clients;
  // Sent to the contact, or to the company when the contact has no email.
  const client = clients.find(c => c.id === d.clientId);
  const company = companies.find(c => c.id === d.companyId);
  const to = client?.email ? client : company?.email ? company : null;

  const addPayment = () => {
    const amount = Number(pay.amount || st.due);
    if (!amount || amount <= 0) return;
    setD(x => ({ ...x, payments: [...x.payments, { id: newId(), date: pay.date, amount: Math.round(amount * 100) / 100, method: pay.method, note: pay.note.trim() }] }));
    setPay(p => ({ ...p, amount: '', note: '' }));
  };

  return (
    <Modal
      wide
      onClose={onClose}
      title={
        <span className="flex items-center gap-3">
          {d.number ? `Fattura n. ${d.number}` : 'Fattura (bozza)'}
          <span className={`text-sm font-semibold px-2 py-0.5 rounded ${STATE_STYLE[st.state]}`}>{INVOICE_STATE_LABELS[st.state]}</span>
        </span>
      }
    >
      <div className="grid lg:grid-cols-[1fr_22rem] gap-8">
        <form onSubmit={e => { e.preventDefault(); onSave(d); }} className="space-y-5 min-w-0">
          <fieldset disabled={!draft} className="grid sm:grid-cols-2 gap-3">
            <Field label="Azienda">
              <select value={d.companyId} onChange={e => setD(x => ({ ...x, companyId: e.target.value, clientId: '' }))} className={field}>
                <option value="">Nessuna (privato)</option>
                {[...companies].sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Contatto">
              <select value={d.clientId} onChange={e => set('clientId', e.target.value)} className={field}>
                <option value="">Nessuno</option>
                {contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Affare collegato" className="sm:col-span-2">
              <select value={d.dealId} onChange={e => set('dealId', e.target.value)} className={field}>
                <option value="">Nessuno</option>
                {deals.filter(x => !d.companyId || x.companyId === d.companyId || x.id === d.dealId).map(x => <option key={x.id} value={x.id}>{x.title}</option>)}
              </select>
            </Field>
            <Field label="Data"><input type="date" required value={d.date} onChange={e => set('date', e.target.value)} className={field} /></Field>
            <Field label="Scadenza del pagamento"><input type="date" required value={d.dueDate} onChange={e => set('dueDate', e.target.value)} className={field} /></Field>
          </fieldset>
          <Field label="Note interne">
            <textarea rows={2} value={d.notes} onChange={e => set('notes', e.target.value)} className={`${field} h-auto py-2`} />
          </Field>

          <ItemsEditor items={d.items} products={products} onChange={items => set('items', items)} readOnly={!draft} empty="Aggiungi almeno una riga." />
          {!draft && <p className="text-sm text-muted -mt-2">Una fattura emessa non si modifica: per correggerla annullala e creane un'altra.</p>}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <button className={primaryBtn}>{draft ? 'Salva bozza' : 'Salva'}</button>
            {draft && (
              <button type="button" disabled={!d.items.length} onClick={() => onIssue(d)} className="h-10 px-3 rounded font-semibold text-link hover:bg-paper flex items-center gap-1.5 disabled:opacity-50">
                <Send className="w-4 h-4" aria-hidden /> Emetti fattura
              </button>
            )}
            {!draft && (
              <button type="button" onClick={() => onPrint(d)} className="h-10 px-3 rounded font-semibold text-link hover:bg-paper flex items-center gap-1.5">
                <Printer className="w-4 h-4" aria-hidden /> Stampa
              </button>
            )}
            {d.status === 'emessa' && (
              <a
                href={to ? invoiceMailto(d, to, settings, signature, now) : undefined}
                aria-disabled={!to}
                title={to ? `Scrive a ${to.email}: allega il PDF salvato da «Stampa»` : "Il contatto o l'azienda della fattura non ha un indirizzo email"}
                className={`h-10 px-3 rounded font-semibold text-link hover:bg-paper flex items-center gap-1.5 ${to ? '' : 'opacity-50 pointer-events-none'}`}
              >
                <Mail className="w-4 h-4" aria-hidden /> Invia per email
              </a>
            )}
            <button type="button" onClick={onClose} className={ghostBtn}>Chiudi</button>
            {d.status === 'emessa' && (
              <button
                type="button"
                onClick={() => confirm(`Annullare la fattura n. ${d.number}? Resta nell'elenco come annullata.`) && onSave({ ...d, status: 'annullata' })}
                className="ml-auto h-10 px-3 rounded text-ink-2 font-semibold hover:bg-paper flex items-center gap-1.5"
              >
                <Ban className="w-4 h-4" aria-hidden /> Annulla fattura
              </button>
            )}
            {draft && !isNew && (
              <button type="button" onClick={() => confirm('Eliminare questa bozza?') && onDelete(d.id)} className="ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5">
                <Trash2 className="w-4 h-4" aria-hidden /> Elimina bozza
              </button>
            )}
          </div>
        </form>

        <aside className="lg:border-l lg:border-line lg:pl-6 space-y-4" aria-labelledby="payments-title">
          <h3 id="payments-title" className="font-semibold text-lg">Pagamenti</h3>
          <dl className="space-y-1">
            <div className="flex justify-between"><dt className="text-ink-2">Totale fattura</dt><dd className="tabular-nums font-semibold">{formatEuroCents(st.gross)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-2">Incassato</dt><dd className="tabular-nums">{formatEuroCents(st.paid)}</dd></div>
            <div className="flex justify-between text-lg"><dt>Da incassare</dt><dd className={`tabular-nums font-semibold ${st.state === 'scaduta' ? 'text-late' : ''}`}>{formatEuroCents(st.due)}</dd></div>
          </dl>
          {d.payments.length > 0 && (
            <ul className="divide-y divide-line border-y border-line">
              {d.payments.map(p => (
                <li key={p.id} className="py-2 flex items-center gap-2">
                  <span className="flex-1 min-w-0">
                    <span className="block tabular-nums font-semibold">{formatEuroCents(p.amount)}</span>
                    <span className="block text-sm text-ink-2 truncate">{new Date(`${p.date}T12:00`).toLocaleDateString('it-IT')} · {p.method}{p.note ? ` · ${p.note}` : ''}</span>
                  </span>
                  <button type="button" onClick={() => set('payments', d.payments.filter(x => x.id !== p.id))} className="p-1.5 rounded text-muted hover:text-late" aria-label="Elimina pagamento">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {d.status === 'emessa' && st.due > 0 ? (
            <div className="space-y-2">
              <p className="font-semibold">Registra un incasso</p>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Data"><input type="date" value={pay.date} onChange={e => setPay({ ...pay, date: e.target.value })} className={field} /></Field>
                <Field label="Importo (€)"><input type="number" min="0" step="0.01" placeholder={st.due.toFixed(2)} value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} className={field} /></Field>
                <Field label="Metodo">
                  <select value={pay.method} onChange={e => setPay({ ...pay, method: e.target.value })} className={field}>
                    {PAYMENT_METHODS.map(m => <option key={m}>{m}</option>)}
                  </select>
                </Field>
                <Field label="Nota"><input value={pay.note} onChange={e => setPay({ ...pay, note: e.target.value })} className={field} /></Field>
              </div>
              <button type="button" onClick={addPayment} className="h-10 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
                <Plus className="w-4 h-4" aria-hidden /> Aggiungi incasso
              </button>
              <p className="text-sm text-muted">Lascia vuoto l'importo per registrare tutto il residuo. Poi premi «Salva».</p>
            </div>
          ) : (
            <p className="text-muted text-sm">{draft ? 'Gli incassi si registrano dopo aver emesso la fattura.' : st.state === 'pagata' ? 'Fattura pagata per intero.' : ''}</p>
          )}
        </aside>
      </div>
    </Modal>
  );
}
