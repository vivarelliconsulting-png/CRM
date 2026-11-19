import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { itemTotals, formatEuroCents, type Client, type DealItem, type Employee, type Settings } from './logic.ts';

/** What gets printed: a quote or an invoice. */
export interface PrintDoc {
  kind: 'Preventivo' | 'Fattura';
  number: string;
  date: string; // "YYYY-MM-DD"
  dueDate?: string;
  subject: string;
  items: DealItem[];
  paid?: number; // invoices: what has been collected so far
}

interface Props {
  doc: PrintDoc;
  client?: Client;
  owner?: Employee;
  settings: Settings;
  onEditSettings: () => void;
  onClose: () => void;
}

export const DEFAULT_INVOICE_NOTE = 'Copia di cortesia. La fattura con valore fiscale è quella elettronica trasmessa tramite il Sistema di Interscambio.';
const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('it-IT');

/** Printable quote or invoice. Rendered outside #root so printing hides the app and keeps only this sheet. */
export function QuoteView({ doc, client, owner, settings, onEditSettings, onClose }: Props) {
  const missingCompany = !settings.companyName.trim();

  useEffect(() => {
    // Escape closes the sheet, unless it is closing a dialog opened on top of it.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="print-root fixed inset-0 z-50 overflow-auto bg-[#1b1550]/60 print:static print:bg-white" role="dialog" aria-modal="true" aria-label={`${doc.kind} ${doc.number}`}>
      <div className="no-print sticky top-0 flex flex-wrap items-center gap-2 px-4 py-3 bg-[#1b1550]/80 text-white">
        <strong className="mr-auto">{doc.kind} n. {doc.number}</strong>
        {missingCompany && (
          <button onClick={onEditSettings} className="h-9 px-3 rounded bg-[#ffd35c] text-on-stage font-semibold">
            Mancano i dati della tua azienda: inseriscili
          </button>
        )}
        <button onClick={() => window.print()} autoFocus className="h-9 px-3 rounded bg-go font-semibold flex items-center gap-1.5">
          <Printer className="w-4 h-4" aria-hidden /> Stampa o salva PDF
        </button>
        <button onClick={onClose} className="h-9 w-9 rounded hover:bg-white/15 flex items-center justify-center" aria-label="Chiudi">
          <X className="w-5 h-5" />
        </button>
      </div>

      <DocSheet doc={doc} client={client} owner={owner} settings={settings} />
    </div>,
    document.body
  );
}

const FONT_SERIF = 'Georgia, "Times New Roman", serif';

/** The printed sheet itself, shared by the print view and the layout preview in Impostazioni. */
export function DocSheet({ doc, client, owner, settings }: Omit<Props, 'onEditSettings' | 'onClose'>) {
  const t = itemTotals(doc.items);
  const invoice = doc.kind === 'Fattura';
  const notes = invoice ? settings.invoiceNotes ?? DEFAULT_INVOICE_NOTE : settings.quoteNotes;
  const layout = settings.layout ?? {};
  const accent = layout.color || '#1f2329';
  return (
  <article className="mx-auto my-6 print:my-0 w-[min(100%-2rem,210mm)] print:w-full bg-white text-ink p-[14mm] print:p-0 shadow-xl print:shadow-none text-[14px] leading-relaxed flex flex-col min-h-[297mm] print:min-h-0" style={{ fontFamily: layout.font === 'serif' ? FONT_SERIF : undefined }}>
    <header className="flex flex-wrap justify-between gap-6">
      <div>
        {layout.logo && <img src={layout.logo} alt={settings.companyName || 'Logo'} className="max-h-[22mm] max-w-[70mm] object-contain mb-3" />}
          <p className="text-xl font-semibold">{settings.companyName || 'La tua azienda'}</p>
        {settings.address && <p className="whitespace-pre-line text-ink-2">{settings.address}</p>}
        {settings.vat && <p className="text-ink-2">P.IVA {settings.vat}</p>}
        {(settings.email || settings.phone) && <p className="text-ink-2">{[settings.email, settings.phone].filter(Boolean).join(', ')}</p>}
      </div>
      <div className="text-right">
        <p className="text-2xl font-semibold" style={{ color: accent }}>{doc.kind}</p>
        <p>n. <strong>{doc.number}</strong></p>
        <p>del {day(doc.date)}</p>
        {doc.dueDate && <p>{invoice ? 'scadenza' : 'valido fino al'} {day(doc.dueDate)}</p>}
      </div>
    </header>

    <section className="mt-8">
      <p className="text-sm text-ink-2">Spett.le</p>
      {client ? (
        <>
          <p className="font-semibold">{client.company || client.name}</p>
          {client.company && client.name !== client.company && <p>Alla c.a. di {client.name}</p>}
          {client.vat && <p>P.IVA / C.F. {client.vat}</p>}
          {client.email && <p>{client.email}</p>}
        </>
      ) : (
        <p className="text-muted">Nessun cliente indicato</p>
      )}
    </section>

    {doc.subject && <p className="mt-6">Oggetto: <strong>{doc.subject}</strong></p>}

    <table className="mt-4 w-full border-collapse">
      <thead>
        <tr className="border-b-2 text-left" style={{ borderColor: accent }}>
          <th className="py-1.5 font-semibold">Descrizione</th>
          <th className="py-1.5 font-semibold text-right w-16">Q.tà</th>
          <th className="py-1.5 font-semibold text-right w-28">Prezzo</th>
          <th className="py-1.5 font-semibold text-right w-14">IVA</th>
          <th className="py-1.5 font-semibold text-right w-28">Importo</th>
        </tr>
      </thead>
      <tbody>
        {doc.items.map((it, i) => (
          <tr key={i} className="border-b border-line">
            <td className="py-1.5 pr-2">{it.name}</td>
            <td className="py-1.5 text-right tabular-nums">{it.qty.toLocaleString('it-IT')}</td>
            <td className="py-1.5 text-right tabular-nums">{formatEuroCents(it.price)}</td>
            <td className="py-1.5 text-right tabular-nums">{it.vat}%</td>
            <td className="py-1.5 text-right tabular-nums">{formatEuroCents(it.qty * it.price)}</td>
          </tr>
        ))}
      </tbody>
    </table>

    <dl className="mt-4 ml-auto w-72 space-y-0.5">
      <div className="flex justify-between"><dt>Imponibile</dt><dd className="tabular-nums">{formatEuroCents(t.net)}</dd></div>
      {t.rates.map(r => (
        <div key={r.rate} className="flex justify-between">
          <dt>IVA {r.rate}% su {formatEuroCents(r.base)}</dt>
          <dd className="tabular-nums">{formatEuroCents(r.tax)}</dd>
        </div>
      ))}
      <div className="flex justify-between border-t-2 pt-1 text-lg font-semibold" style={{ borderColor: accent }}><dt>Totale</dt><dd className="tabular-nums">{formatEuroCents(t.gross)}</dd></div>
      {invoice && !!doc.paid && (
        <>
          <div className="flex justify-between"><dt>Già pagato</dt><dd className="tabular-nums">{formatEuroCents(doc.paid)}</dd></div>
          <div className="flex justify-between font-semibold"><dt>Da pagare</dt><dd className="tabular-nums">{formatEuroCents(Math.max(0, t.gross - doc.paid))}</dd></div>
        </>
      )}
    </dl>

    <footer className="mt-10 text-sm text-ink-2 space-y-1">
      {notes && <p className="whitespace-pre-line">{notes}</p>}
      {settings.iban && <p>Pagamento tramite bonifico: IBAN {settings.iban}</p>}
      {owner && <p>Referente: {owner.name}{owner.email ? `, ${owner.email}` : ''}</p>}
    </footer>
    {layout.footer && <p className="mt-auto pt-6 border-t border-line text-xs text-ink-2 text-center whitespace-pre-line">{layout.footer}</p>}
  </article>
  );
}
