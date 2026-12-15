import { useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Eye, Receipt } from 'lucide-react';
import { QUOTE_STATUS_LABELS, dateKey, formatEuro, itemTotals, type Client, type Deal, type Employee, type QuoteStatus } from '../logic.ts';
import type { Company } from '../crm.ts';
import type { Invoice } from '../billing.ts';
import { panel, pageHeader, pageTitle, Avatar, GlassSearch } from '../ui.tsx';
import { ImportButton } from '../Bulk.tsx';
import { QUOTE_FIELDS } from '../csvFields.ts';
import { TeamleaderQuotesButton } from '../TeamleaderImport.tsx';
import type { teamleaderQuoteRows } from '../teamleader.ts';

interface Props {
  deals: Deal[];
  clients: Client[];
  companies: Company[];
  employees: Employee[];
  invoices: Invoice[];
  now: Date;
  onOpenDeal: (deal: Deal) => void;
  onPreview: (dealId: string) => void;
  onToInvoice: (deal: Deal) => void;
  onDuplicate?: (deal: Deal) => void; // missing for read-only users
  onSetStatus: (dealId: string, status: QuoteStatus) => void;
  onImport: (rows: Record<string, string>[]) => number;
  onImportTeamleader: (data: ReturnType<typeof teamleaderQuoteRows>) => string;
  canFetchTeamleader: boolean;
}

// Teamleader's pills; 'scaduto' is shown, never stored: a quote not yet accepted or refused past its validity.
const STATUS_STYLE: Record<QuoteStatus | 'scaduto', string> = {
  emesso: 'border-line text-ink-2',
  inviato: 'border-[#9cc6f0] bg-[#e3f0fc] text-link',
  accettato: 'border-[#8fd3a6] bg-[#e1f5e7] text-go',
  rifiutato: 'border-[#f2b0a6] bg-[#fbe5e1] text-late',
  scaduto: 'border-[#f2b0a6] bg-[#fbe5e1] text-late',
};
const day = (d?: string) => (d ? new Date(`${d}T12:00`).toLocaleDateString('it-IT') : '—');

/** Teamleader's "Preventivi": every issued quote (one per deal), searchable, filterable by status and owner, in pages. */
export function Quotes({ deals, clients, companies, employees, invoices, now, onOpenDeal, onPreview, onToInvoice, onDuplicate, onSetStatus, onImport, onImportTeamleader, canFetchTeamleader }: Props) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<QuoteStatus | 'scaduto' | 'tutti'>('tutti');
  const [owners, setOwners] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(0);
  const today = dateKey(now);
  const invoiced = new Set(invoices.filter(i => i.status !== 'annullata').map(i => i.dealId));
  const who = (d: Deal) => companies.find(c => c.id === d.companyId)?.name ?? clients.find(c => c.id === d.clientId)?.name ?? '';
  const shownStatus = (d: Deal) => {
    const st = d.quoteStatus ?? 'emesso';
    return d.quoteValidUntil && d.quoteValidUntil < today && (st === 'emesso' || st === 'inviato') ? 'scaduto' : st;
  };
  const quoted = deals.filter(d => d.quoteNumber);
  const ownerList = employees.filter(e => quoted.some(d => d.ownerId === e.id));
  const q = query.trim().toLowerCase();
  const rows = quoted
    .filter(d => status === 'tutti' || shownStatus(d) === status)
    .filter(d => !owners.length || owners.includes(d.ownerId))
    .filter(d => !q || [d.title, d.quoteNumber, who(d)].some(v => v?.toLowerCase().includes(q)))
    .sort((a, b) => (b.quoteDate ?? '').localeCompare(a.quoteDate ?? '') || (b.quoteNumber ?? '').localeCompare(a.quoteNumber ?? ''));
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1); // filters can shrink the list under the page being shown
  const shown = rows.slice(current * pageSize, (current + 1) * pageSize);
  const filter = (f: () => void) => { f(); setPage(0); };

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Preventivi</h1>
        <GlassSearch value={query} onChange={v => filter(() => setQuery(v))} placeholder="Nome, numero o cliente" label="Cerca preventivi" />
        <select aria-label="Stato del preventivo" value={status} onChange={e => filter(() => setStatus(e.target.value as QuoteStatus | 'scaduto' | 'tutti'))} className="glass h-10 px-2 rounded font-semibold [&>option]:text-ink">
          <option value="tutti">Tutti gli stati</option>
          {Object.entries(QUOTE_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          <option value="scaduto">Scaduto</option>
        </select>
        {ownerList.length > 1 && (
          <div className="flex gap-1" role="group" aria-label="Filtra per responsabile">
            {ownerList.map(e => (
              <button key={e.id} onClick={() => filter(() => setOwners(o => (o.includes(e.id) ? o.filter(x => x !== e.id) : [...o, e.id])))}
                aria-pressed={owners.includes(e.id)} title={e.name}
                className={`rounded-full ${owners.includes(e.id) ? 'ring-2 ring-white' : owners.length ? 'opacity-50' : ''}`}>
                <Avatar name={e.name} size={32} />
              </button>
            ))}
          </div>
        )}
        <span className="ml-auto flex gap-2"><ImportButton what="preventivi" fields={QUOTE_FIELDS} onImport={onImport} /><TeamleaderQuotesButton canFetch={canFetchTeamleader} onImport={onImportTeamleader} /></span>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[1000px] text-left">
            <thead className="border-b border-line bg-[#f6f7f4] text-ink-2">
              <tr>
                {['Nome preventivo', 'Cliente', 'Stato preventivo', 'Importo totale', 'Data creata', 'N° opportunità', ''].map(h => (
                  <th key={h} scope="col" className={`px-3 py-2 font-semibold ${h === 'Importo totale' ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map(d => {
                const st = shownStatus(d);
                const billed = invoiced.has(d.id);
                return (
                  <tr key={d.id} className="hover:bg-[#f6f7f4]">
                    <td className="px-3 py-2.5 max-w-72">
                      <button onClick={() => onOpenDeal(d)} title={d.title} className="block max-w-full truncate text-left text-ink hover:underline">{d.title}</button>
                      <span className="block text-xs text-muted tabular-nums">n. {d.quoteNumber}{d.quoteValidUntil ? ` · valido fino al ${day(d.quoteValidUntil)}` : ''}</span>
                    </td>
                    <td className="px-3 py-2.5 max-w-60 truncate" title={who(d)}>{who(d) || '—'}</td>
                    <td className="px-3 py-2.5">
                      <select
                        aria-label={`Stato del preventivo ${d.quoteNumber}`}
                        value={st}
                        onChange={e => onSetStatus(d.id, e.target.value as QuoteStatus)}
                        className={`h-7 px-2 rounded-full border font-semibold ${STATUS_STYLE[st]}`}
                      >
                        {st === 'scaduto' && <option value="scaduto" hidden>Scaduto</option>}
                        {Object.entries(QUOTE_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                      {st === 'accettato' && d.quoteAcceptedAt && <span className="block text-xs text-ink-2 mt-0.5">il {day(d.quoteAcceptedAt)}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatEuro(d.items.length ? itemTotals(d.items).net : d.amount)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{day(d.quoteDate)}</td>
                    <td className="px-3 py-2.5 tabular-nums">{d.number ?? '—'}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end items-center gap-1">
                        <button onClick={() => onPreview(d.id)} className="h-8 px-2 rounded hover:bg-paper inline-flex items-center gap-1 text-ink-2" aria-label={`Anteprima del preventivo ${d.quoteNumber}`}>
                          <Eye className="w-4 h-4" aria-hidden /> Anteprima
                        </button>
                        {onDuplicate && (
                          <button onClick={() => onDuplicate(d)} className="h-8 px-2 rounded hover:bg-paper inline-flex items-center gap-1 text-ink-2" aria-label={`Duplica il preventivo ${d.quoteNumber}`}>
                            <Copy className="w-4 h-4" aria-hidden /> Duplica
                          </button>
                        )}
                        {billed ? (
                          <span className="px-2 text-go font-semibold">Fatturato</span>
                        ) : (
                          <button onClick={() => onToInvoice(d)} className="h-8 px-2 rounded hover:bg-paper inline-flex items-center gap-1 text-go font-semibold whitespace-nowrap">
                            <Receipt className="w-4 h-4" aria-hidden /> Converti in fattura
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-muted">
              {quoted.length ? 'Nessun preventivo con questi filtri.' : 'Ancora nessun preventivo: si emette dalla scheda di un affare, con il pulsante Preventivo.'}
            </p>
          ) : (
            <nav aria-label="Pagine" className="flex flex-wrap items-center gap-1 px-3 py-2 border-t border-line">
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
              <span className="ml-2 text-ink-2">{rows.length} risultati</span>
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
