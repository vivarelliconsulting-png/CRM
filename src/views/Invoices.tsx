import { useState } from 'react';
import { Plus } from 'lucide-react';
import { formatEuro, formatEuroCents, dateKey, type Client } from '../logic.ts';
import type { Company } from '../crm.ts';
import { invoiceState, INVOICE_STATE_LABELS, type Invoice, type InvoiceState } from '../billing.ts';
import { STATE_STYLE } from '../InvoiceDialog.tsx';
import { useSelection, SelectAll, BulkBar, bulkBtn, downloadCsv, ExportButton } from '../Bulk.tsx';
import { primaryBtn, panel, pageHeader, pageTitle, GlassSearch } from '../ui.tsx';

interface Props {
  invoices: Invoice[];
  companies: Company[];
  clients: Client[];
  now: Date;
  onOpen: (inv: Invoice) => void;
  onNew: () => void;
}

type Filter = 'tutte' | 'aperte' | InvoiceState;
const FILTERS: [Filter, string][] = [['tutte', 'Tutte'], ['aperte', 'Da incassare'], ['scaduta', 'Scadute'], ['pagata', 'Pagate'], ['bozza', 'Bozze'], ['annullata', 'Annullate']];
const OPEN: InvoiceState[] = ['da-incassare', 'parziale', 'scaduta'];
const day = (d: string) => (d ? new Date(`${d}T12:00`).toLocaleDateString('it-IT') : '—');

export function Invoices({ invoices, companies, clients, now, onOpen, onNew }: Props) {
  const [filter, setFilter] = useState<Filter>('aperte');
  const [query, setQuery] = useState('');
  const who = (inv: Invoice) => companies.find(c => c.id === inv.companyId)?.name ?? clients.find(c => c.id === inv.clientId)?.name ?? '';
  const withState = invoices.map(inv => ({ inv, st: invoiceState(inv, now) }));
  const matches = (s: InvoiceState, f: Filter) => f === 'tutte' || (f === 'aperte' ? OPEN.includes(s) : s === f);
  const q = query.trim().toLowerCase();
  const rows = withState
    .filter(r => matches(r.st.state, filter) && (!q || r.inv.number.toLowerCase().includes(q) || who(r.inv).toLowerCase().includes(q)))
    .sort((a, b) => (b.inv.date || '').localeCompare(a.inv.date || '') || b.inv.createdAt - a.inv.createdAt);
  const sel = useSelection(rows.map(r => r.inv.id));

  const open = withState.filter(r => OPEN.includes(r.st.state));
  const toCollect = open.reduce((s, r) => s + r.st.due, 0);
  const overdue = open.filter(r => r.st.state === 'scaduta').reduce((s, r) => s + r.st.due, 0);
  const monthPrefix = dateKey(now).slice(0, 7);
  const collected = invoices.flatMap(i => i.payments).filter(p => p.date.startsWith(monthPrefix)).reduce((s, p) => s + p.amount, 0);

  const exportRows = (list: typeof rows) =>
    downloadCsv('fatture.csv', [
      ['Numero', 'Cliente', 'Data', 'Scadenza', 'Imponibile', 'IVA', 'Totale', 'Incassato', 'Da incassare', 'Stato'],
      ...list.map(({ inv, st }) => [inv.number || 'bozza', who(inv), inv.date, inv.dueDate, st.net, st.vat, st.gross, st.paid, st.due, INVOICE_STATE_LABELS[st.state]]),
    ]);

  const tile = (label: string, value: number, tone = '') => (
    <div className={`${panel} p-4`}>
      <p className="text-ink-2 font-semibold">{label}</p>
      <p className={`text-3xl font-semibold tabular-nums mt-1 ${tone}`}>{formatEuro(value)}</p>
    </div>
  );

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Fatture</h1>
        <button onClick={onNew} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Crea</button>
        <GlassSearch value={query} onChange={setQuery} placeholder="Numero o cliente" label="Cerca fatture" />
        <div className="ml-auto"><ExportButton onClick={() => exportRows(rows)} /></div>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6 space-y-4">
        <div className="grid sm:grid-cols-3 gap-4">
          {tile('Da incassare', toCollect)}
          {tile('Di cui scaduto', overdue, overdue ? 'text-late' : '')}
          {tile('Incassato questo mese', collected, 'text-go')}
        </div>
        <div className="glass inline-flex flex-wrap rounded p-0.5 text-white" role="group" aria-label="Quali fatture">
          {FILTERS.map(([key, label]) => (
            <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key} className={`h-8 px-3 rounded font-semibold flex items-center gap-1.5 ${filter === key ? 'glass-on' : 'hover:bg-white/10'}`}>
              {label}
              <span className={`min-w-5 h-5 px-1 rounded-full text-xs flex items-center justify-center ${key === 'scaduta' && withState.some(r => r.st.state === 'scaduta') ? 'bg-[#ff5752]' : 'bg-white/25'}`}>
                {withState.filter(r => matches(r.st.state, key)).length}
              </span>
            </button>
          ))}
        </div>
        <BulkBar count={sel.selected.length} onClear={sel.clear}>
          <button className={bulkBtn} onClick={() => exportRows(rows.filter(r => sel.selected.includes(r.inv.id)))}>Esporta</button>
        </BulkBar>
        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[860px] text-left">
            <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
              <tr>
                <th className="px-3 py-2 w-10"><SelectAll sel={sel} label="Seleziona tutte le fatture" /></th>
                <th className="px-3 py-2 font-semibold">Numero</th><th className="px-3 py-2 font-semibold">Cliente</th>
                <th className="px-3 py-2 font-semibold">Data</th><th className="px-3 py-2 font-semibold">Scadenza</th>
                <th className="px-3 py-2 font-semibold text-right">Totale</th><th className="px-3 py-2 font-semibold text-right">Da incassare</th>
                <th className="px-3 py-2 font-semibold">Stato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ inv, st }) => (
                <tr key={inv.id} className={sel.has(inv.id) ? 'bg-[#eef5fd]' : 'hover:bg-[#f6f7f9]'}>
                  <td className="px-3 py-2.5"><input type="checkbox" checked={sel.has(inv.id)} onChange={() => sel.toggle(inv.id)} aria-label={`Seleziona fattura ${inv.number || 'bozza'}`} className="w-4 h-4 accent-[#2067b0]" /></td>
                  <td className="px-3 py-2.5"><button onClick={() => onOpen(inv)} className="font-semibold text-link hover:underline">{inv.number || 'Bozza'}</button></td>
                  <td className="px-3 py-2.5">{who(inv) || <span className="text-muted">—</span>}</td>
                  <td className="px-3 py-2.5 text-ink-2 whitespace-nowrap">{day(inv.date)}</td>
                  <td className={`px-3 py-2.5 whitespace-nowrap ${st.state === 'scaduta' ? 'text-late font-semibold' : 'text-ink-2'}`}>{day(inv.dueDate)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatEuroCents(st.gross)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{OPEN.includes(st.state) ? formatEuroCents(st.due) : '—'}</td>
                  <td className="px-3 py-2.5"><span className={`text-sm font-semibold px-2 py-0.5 rounded whitespace-nowrap ${STATE_STYLE[st.state]}`}>{INVOICE_STATE_LABELS[st.state]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="px-4 py-8 text-center text-muted">{invoices.length ? 'Nessuna fattura in questa vista.' : 'Nessuna fattura. Creala da qui o da un affare con «Crea fattura».'}</p>
          )}
        </div>
      </main>
    </>
  );
}
