import { useState } from 'react';
import { Plus, Phone, Mail } from 'lucide-react';
import { formatEuroCents, type Deal, type Employee, type Product, type Task } from '../logic.ts';
import { primaryBtn, panel, pageHeader, pageTitle, GlassSearch, Avatar } from '../ui.tsx';
import { downloadCsv, ExportButton, ImportButton } from '../Bulk.tsx';
import { PRODUCT_FIELDS } from '../csvFields.ts';

const th = 'px-3 py-2 font-semibold';
const td = 'px-3 py-2.5';

function Empty({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return (
    <div className={`${panel} p-10 text-center`}>
      <p className="text-lg font-semibold">{title}</p>
      <p className="text-ink-2 mt-1">{text}</p>
      <button onClick={onAction} className={`${primaryBtn} mx-auto mt-4`}>
        <Plus className="w-4 h-4" aria-hidden /> {action}
      </button>
    </div>
  );
}

export function Products({ products, deals, onOpen, onNew, onImport }: { products: Product[]; deals: Deal[]; onOpen: (p: Product) => void; onNew: () => void; onImport: (rows: Record<string, string>[]) => number }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = products.filter(p => !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  const usedIn = (id: string) => deals.filter(d => d.items.some(it => it.productId === id)).length;

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Prodotti</h1>
        <button onClick={onNew} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Crea</button>
        <GlassSearch value={query} onChange={setQuery} placeholder="Cerca nel catalogo" label="Cerca prodotti" />
        <div className="ml-auto flex items-center gap-2">
          <ImportButton what="prodotti" fields={PRODUCT_FIELDS} onImport={onImport} />
          <ExportButton onClick={() => downloadCsv('prodotti.csv', [['Nome', 'Prezzo', 'IVA', 'Unità', 'Descrizione', 'Disponibile'], ...rows.map(p => [p.name, p.price.toFixed(2).replace('.', ','), p.vat, p.unit, p.description, p.active ? 'Sì' : 'No'])])} />
        </div>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {products.length === 0 ? (
          <Empty title="Catalogo vuoto" text="Aggiungi i prodotti e i servizi che vendi: li sceglierai nelle righe degli affari e nei preventivi." action="Crea prodotto" onAction={onNew} />
        ) : (
          <div className={`${panel} overflow-x-auto`}>
            <table className="w-full min-w-[640px] text-left">
              <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                <tr><th className={th}>Prodotto</th><th className={`${th} text-right`}>Prezzo netto</th><th className={`${th} text-right`}>IVA</th><th className={th}>Unità</th><th className={`${th} text-right`}>In affari</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(p => (
                  <tr key={p.id} className={`hover:bg-[#f6f7f9] ${p.active ? '' : 'text-muted'}`}>
                    <td className={td}>
                      <button onClick={() => onOpen(p)} className="font-semibold text-link text-left hover:underline">{p.name}</button>
                      {!p.active && <span className="ml-2 text-sm">(non disponibile)</span>}
                      {p.description && <span className="block text-sm text-ink-2 line-clamp-1">{p.description}</span>}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{formatEuroCents(p.price)}</td>
                    <td className={`${td} text-right tabular-nums`}>{p.vat}%</td>
                    <td className={td}>{p.unit || '—'}</td>
                    <td className={`${td} text-right tabular-nums`}>{usedIn(p.id)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessun prodotto corrisponde alla ricerca.</p>}
          </div>
        )}
      </main>
    </>
  );
}

export function Employees({ employees, deals, tasks, meId, onOpen, onNew }: {
  employees: Employee[]; deals: Deal[]; tasks: Task[]; meId: string; onOpen: (e: Employee) => void; onNew: () => void;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = employees.filter(e => !q || [e.name, e.role, e.email, e.department ?? ''].some(v => v.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Dipendenti</h1>
        <button onClick={onNew} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Aggiungi</button>
        <GlassSearch value={query} onChange={setQuery} placeholder="Nome, ruolo, reparto o email" label="Cerca dipendenti" />
        <p className="ml-auto">{employees.length} persone</p>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {employees.length === 0 ? (
          <Empty title="Nessun dipendente" text="Aggiungi le persone del team per assegnare affari e incarichi." action="Aggiungi dipendente" onAction={onNew} />
        ) : (
          <div className={`${panel} overflow-x-auto`}>
            <table className="w-full min-w-[680px] text-left">
              <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                <tr><th className={th}>Persona</th><th className={th}>Reparto</th><th className={th}>Contatti</th><th className={`${th} text-right`}>Affari aperti</th><th className={`${th} text-right`}>Incarichi da fare</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(e => (
                  <tr key={e.id} className="hover:bg-[#f6f7f9]">
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <Avatar name={e.name} size={36} />
                        <div>
                          <button onClick={() => onOpen(e)} className="font-semibold text-link text-left hover:underline">{e.name}</button>
                          {e.id === meId && <span className="ml-2 text-sm text-muted">(tu)</span>}
                          {e.role && <span className="block text-sm text-ink-2">{e.role}</span>}
                        </div>
                      </div>
                    </td>
                    <td className={`${td} text-ink-2`}>{e.department || '—'}</td>
                    <td className={`${td} text-sm text-ink-2`}>
                      <div className="flex flex-col gap-0.5">
                        {e.phone && <a href={`tel:${e.phone}`} className="inline-flex items-center gap-1.5 hover:text-ink"><Phone className="w-3.5 h-3.5" aria-hidden />{e.phone}</a>}
                        {e.email && <a href={`mailto:${e.email}`} className="inline-flex items-center gap-1.5 hover:text-ink"><Mail className="w-3.5 h-3.5" aria-hidden />{e.email}</a>}
                        {!e.phone && !e.email && '—'}
                      </div>
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{deals.filter(d => d.ownerId === e.id && d.outcome === 'aperto').length}</td>
                    <td className={`${td} text-right tabular-nums`}>{tasks.filter(t => t.assigneeId === e.id && t.status !== 'fatto').length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessuna persona corrisponde alla ricerca.</p>}
          </div>
        )}
      </main>
    </>
  );
}
