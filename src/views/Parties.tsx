import { useRef, useState } from 'react';
import { Plus, Phone, Mail, FileText } from 'lucide-react';
import { formatEuro, type Client, type Deal, type Employee } from '../logic.ts';
import type { Company } from '../crm.ts';
import { useConfig } from '../config.tsx';
import { CONTACT_FIELDS, COMPANY_FIELDS } from '../csvFields.ts';
import { useSelection, SelectAll, BulkBar, bulkBtn, bulkSelect, downloadCsv, ExportButton, ImportButton } from '../Bulk.tsx';
import { primaryBtn, panel, pageHeader, pageTitle, GlassSearch, Avatar, glassBtn } from '../ui.tsx';
import { companyFromVisura, parseVisura, pdfText } from '../visura.ts';

const th = 'px-3 py-2 font-semibold';
const td = 'px-3 py-2.5';

interface Common {
  deals: Deal[];
  employees: Employee[];
  onBulkDelete: (ids: string[]) => void;
  onImport: (rows: Record<string, string>[]) => number;
}

function dealStats(deals: Deal[]) {
  return {
    open: deals.filter(d => d.outcome === 'aperto').length,
    won: deals.filter(d => d.outcome === 'vinto').reduce((s, d) => s + d.amount, 0),
  };
}

function Contacts({ cell }: { cell: React.ReactNode }) {
  return <div className="flex flex-col gap-0.5 text-sm text-ink-2">{cell}</div>;
}

function Owner({ employees, id }: { employees: Employee[]; id?: string }) {
  const e = employees.find(x => x.id === id);
  return e ? <span className="inline-flex items-center gap-2"><Avatar name={e.name} size={24} />{e.name}</span> : <span className="text-muted">—</span>;
}

function Empty({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return (
    <div className={`${panel} p-10 text-center`}>
      <p className="text-lg font-semibold">{title}</p>
      <p className="text-ink-2 mt-1">{text}</p>
      <button onClick={onAction} className={`${primaryBtn} mx-auto mt-4`}><Plus className="w-4 h-4" aria-hidden /> {action}</button>
    </div>
  );
}

export function ContactsView(p: Common & {
  clients: Client[];
  companies: Company[];
  onOpen: (c: Client) => void;
  onNew: () => void;
  onOpenCompany: (c: Company) => void;
  onBulkUpdate: (ids: string[], patch: Partial<Client>) => void;
}) {
  const [query, setQuery] = useState('');
  const { lists } = useConfig();
  const companyById = new Map(p.companies.map(c => [c.id, c]));
  const q = query.trim().toLowerCase();
  const rows = p.clients
    .filter(c => !q || [c.name, c.email, c.phone, c.vat, companyById.get(c.companyId ?? '')?.name ?? c.company].some(v => v?.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const sel = useSelection(rows.map(r => r.id));
  const hasDeals = (id: string) => p.deals.some(d => d.clientId === id);

  const exportRows = (list: Client[]) =>
    downloadCsv('contatti.csv', [
      ['Formula di apertura', 'Nome', 'Azienda', 'Posizione', 'Telefono', 'E-mail', 'Tipo contatto', 'Origine', 'Responsabile', 'Partita IVA', 'Note'],
      ...list.map(c => [c.title ?? '', c.name, companyById.get(c.companyId ?? '')?.name ?? c.company, c.position ?? '', c.phone, c.email, c.type ?? '', c.source ?? '', p.employees.find(e => e.id === c.ownerId)?.name ?? '', c.vat, c.notes]),
    ]);

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Contatti</h1>
        <button onClick={p.onNew} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Crea</button>
        <GlassSearch value={query} onChange={setQuery} placeholder="Nome, azienda, email, telefono" label="Cerca contatti" />
        <div className="ml-auto flex gap-2">
          <ImportButton what="contatti" fields={CONTACT_FIELDS} onImport={p.onImport} />
          <ExportButton onClick={() => exportRows(rows)} />
        </div>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {p.clients.length === 0 ? (
          <Empty title="Ancora nessun contatto" text="Aggiungi le persone con cui lavori, oppure importale da un file CSV (Excel o export di Bitrix24)." action="Nuovo contatto" onAction={p.onNew} />
        ) : (
          <>
            <BulkBar count={sel.selected.length} onClear={sel.clear}>
              <select aria-label="Assegna a" value="" onChange={e => { p.onBulkUpdate(sel.selected, { ownerId: e.target.value }); sel.clear(); }} className={bulkSelect}>
                <option value="" disabled>Assegna a…</option>
                {p.employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
              <select aria-label="Cambia tipo" value="" onChange={e => { p.onBulkUpdate(sel.selected, { type: e.target.value }); sel.clear(); }} className={bulkSelect}>
                <option value="" disabled>Cambia tipo…</option>
                {lists.contactType.map(t => <option key={t}>{t}</option>)}
              </select>
              <button className={bulkBtn} onClick={() => exportRows(p.clients.filter(c => sel.selected.includes(c.id)))}>Esporta</button>
              <button
                className={bulkBtn}
                onClick={() => {
                  const free = sel.selected.filter(id => !hasDeals(id));
                  const blocked = sel.selected.length - free.length;
                  if (!confirm(`Eliminare ${free.length} contatti?${blocked ? ` ${blocked} hanno affari collegati e non verranno eliminati.` : ''}`)) return;
                  p.onBulkDelete(free);
                  sel.clear();
                }}
              >
                Elimina
              </button>
            </BulkBar>
            <div className={`${panel} overflow-x-auto`}>
              <table className="w-full min-w-[900px] text-left">
                <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                  <tr>
                    <th className="px-3 py-2 w-10"><SelectAll sel={sel} label="Seleziona tutti i contatti" /></th>
                    <th className={th}>Contatto</th><th className={th}>Azienda</th><th className={th}>Recapiti</th><th className={th}>Tipo</th>
                    <th className={th}>Responsabile</th><th className={`${th} text-right`}>Affari aperti</th><th className={`${th} text-right`}>Vinto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map(c => {
                    const co = companyById.get(c.companyId ?? '');
                    const st = dealStats(p.deals.filter(d => d.clientId === c.id));
                    return (
                      <tr key={c.id} className={sel.has(c.id) ? 'bg-[#eef5fd]' : 'hover:bg-[#f6f7f9]'}>
                        <td className={td}><input type="checkbox" checked={sel.has(c.id)} onChange={() => sel.toggle(c.id)} aria-label={`Seleziona ${c.name}`} className="w-4 h-4 accent-[#2067b0]" /></td>
                        <td className={td}>
                          <button onClick={() => p.onOpen(c)} className="font-semibold text-link text-left hover:underline">{c.title ? `${c.title} ` : ''}{c.name}</button>
                          {c.position && <span className="block text-sm text-ink-2">{c.position}</span>}
                        </td>
                        <td className={td}>{co ? <button onClick={() => p.onOpenCompany(co)} className="text-left hover:underline">{co.name}</button> : <span className="text-muted">{c.company || '—'}</span>}</td>
                        <td className={td}>
                          <Contacts cell={<>
                            {c.phone && <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 hover:text-ink"><Phone className="w-3.5 h-3.5" aria-hidden />{c.phone}</a>}
                            {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 hover:text-ink"><Mail className="w-3.5 h-3.5" aria-hidden />{c.email}</a>}
                            {!c.phone && !c.email && '—'}
                          </>} />
                        </td>
                        <td className={`${td} text-ink-2`}>{c.type || '—'}</td>
                        <td className={td}><Owner employees={p.employees} id={c.ownerId} /></td>
                        <td className={`${td} text-right tabular-nums`}>{st.open}</td>
                        <td className={`${td} text-right tabular-nums text-ink-2`}>{formatEuro(st.won)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessun contatto corrisponde alla ricerca.</p>}
            </div>
          </>
        )}
      </main>
    </>
  );
}

export function CompaniesView(p: Common & {
  companies: Company[];
  clients: Client[];
  onOpen: (c: Company) => void;
  onNew: () => void;
  /** A new company filled in from its visura camerale (the PDF is kept to attach on save). */
  onVisura: (data: Partial<Company>, file: File) => void;
  onBulkUpdate: (ids: string[], patch: Partial<Company>) => void;
}) {
  const [query, setQuery] = useState('');
  const { lists } = useConfig();
  const q = query.trim().toLowerCase();
  const rows = p.companies
    .filter(c => !q || [c.name, c.vat, c.email, c.phone, c.address].some(v => v.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const sel = useSelection(rows.map(r => r.id));
  const linked = (id: string) => p.deals.some(d => d.companyId === id) || p.clients.some(c => c.companyId === id);

  const exportRows = (list: Company[]) =>
    downloadCsv('aziende.csv', [
      ['Nome azienda', 'Partita IVA', 'Indirizzo', 'Telefono', 'E-mail', 'Sito web', 'Tipo azienda', 'Origine', 'Responsabile', 'Note'],
      ...list.map(c => [c.name, c.vat, c.address, c.phone, c.email, c.website, c.type, c.source, p.employees.find(e => e.id === c.ownerId)?.name ?? '', c.notes]),
    ]);

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Aziende</h1>
        <button onClick={p.onNew} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Crea</button>
        <VisuraButton onVisura={p.onVisura} />
        <GlassSearch value={query} onChange={setQuery} placeholder="Nome, partita IVA, email, indirizzo" label="Cerca aziende" />
        <div className="ml-auto flex gap-2">
          <ImportButton what="aziende" fields={COMPANY_FIELDS} onImport={p.onImport} />
          <ExportButton onClick={() => exportRows(rows)} />
        </div>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {p.companies.length === 0 ? (
          <Empty title="Ancora nessuna azienda" text="Le aziende raccolgono le persone che ci lavorano e i loro affari." action="Nuova azienda" onAction={p.onNew} />
        ) : (
          <>
            <BulkBar count={sel.selected.length} onClear={sel.clear}>
              <select aria-label="Assegna a" value="" onChange={e => { p.onBulkUpdate(sel.selected, { ownerId: e.target.value }); sel.clear(); }} className={bulkSelect}>
                <option value="" disabled>Assegna a…</option>
                {p.employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
              <select aria-label="Cambia tipo" value="" onChange={e => { p.onBulkUpdate(sel.selected, { type: e.target.value }); sel.clear(); }} className={bulkSelect}>
                <option value="" disabled>Cambia tipo…</option>
                {lists.contactType.map(t => <option key={t}>{t}</option>)}
              </select>
              <button className={bulkBtn} onClick={() => exportRows(p.companies.filter(c => sel.selected.includes(c.id)))}>Esporta</button>
              <button
                className={bulkBtn}
                onClick={() => {
                  const free = sel.selected.filter(id => !linked(id));
                  const blocked = sel.selected.length - free.length;
                  if (!confirm(`Eliminare ${free.length} aziende?${blocked ? ` ${blocked} hanno contatti o affari collegati e non verranno eliminate.` : ''}`)) return;
                  p.onBulkDelete(free);
                  sel.clear();
                }}
              >
                Elimina
              </button>
            </BulkBar>
            <div className={`${panel} overflow-x-auto`}>
              <table className="w-full min-w-[900px] text-left">
                <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                  <tr>
                    <th className="px-3 py-2 w-10"><SelectAll sel={sel} label="Seleziona tutte le aziende" /></th>
                    <th className={th}>Azienda</th><th className={th}>Recapiti</th><th className={th}>Tipo</th><th className={`${th} text-right`}>Persone</th>
                    <th className={th}>Responsabile</th><th className={`${th} text-right`}>Affari aperti</th><th className={`${th} text-right`}>Vinto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map(c => {
                    const st = dealStats(p.deals.filter(d => d.companyId === c.id));
                    return (
                      <tr key={c.id} className={sel.has(c.id) ? 'bg-[#eef5fd]' : 'hover:bg-[#f6f7f9]'}>
                        <td className={td}><input type="checkbox" checked={sel.has(c.id)} onChange={() => sel.toggle(c.id)} aria-label={`Seleziona ${c.name}`} className="w-4 h-4 accent-[#2067b0]" /></td>
                        <td className={td}>
                          <button onClick={() => p.onOpen(c)} className="font-semibold text-link text-left hover:underline">{c.name}</button>
                          {c.vat && <span className="block text-sm text-ink-2">P.IVA {c.vat}</span>}
                        </td>
                        <td className={td}>
                          <Contacts cell={<>
                            {c.phone && <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 hover:text-ink"><Phone className="w-3.5 h-3.5" aria-hidden />{c.phone}</a>}
                            {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 hover:text-ink"><Mail className="w-3.5 h-3.5" aria-hidden />{c.email}</a>}
                            {!c.phone && !c.email && '—'}
                          </>} />
                        </td>
                        <td className={`${td} text-ink-2`}>{c.type || '—'}</td>
                        <td className={`${td} text-right tabular-nums`}>{p.clients.filter(x => x.companyId === c.id).length}</td>
                        <td className={td}><Owner employees={p.employees} id={c.ownerId} /></td>
                        <td className={`${td} text-right tabular-nums`}>{st.open}</td>
                        <td className={`${td} text-right tabular-nums text-ink-2`}>{formatEuro(st.won)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessuna azienda corrisponde alla ricerca.</p>}
            </div>
          </>
        )}
      </main>
    </>
  );
}

/** Reads a visura camerale (PDF from the Registro Imprese) and hands over what it found. */
function VisuraButton({ onVisura }: { onVisura: (data: Partial<Company>, file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button onClick={() => input.current?.click()} disabled={busy} className={glassBtn} title="Crea l'azienda caricando la visura camerale in PDF: i dati si compilano da soli">
        <FileText className="w-4 h-4" aria-hidden /> {busy ? 'Leggo la visura…' : 'Da visura'}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={async e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setBusy(true);
          try {
            const text = await pdfText(file);
            if (!text.trim()) throw new Error('il PDF non contiene testo (probabilmente è una scansione): scarica la visura originale dal Registro Imprese');
            const data = companyFromVisura(parseVisura(text));
            if (!data.name && !data.vat) throw new Error('non trovo né la denominazione né la partita IVA: è una visura camerale?');
            onVisura(data, file);
          } catch (err) {
            alert(`Non riesco a leggere «${file.name}»: ${(err as Error).message}`);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}
