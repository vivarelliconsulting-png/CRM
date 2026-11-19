import { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { newId, dateKey, type Deal, type Employee, type Product } from '../logic.ts';
import { stockLevels, type StockMove } from '../crm.ts';
import { Modal, Field, panel, pageHeader, pageTitle, field, primaryBtn, ghostBtn, glassBtn } from '../ui.tsx';

interface Props {
  products: Product[];
  moves: StockMove[];
  deals: Deal[];
  employees: Employee[];
  meId: string;
  onAdd: (m: StockMove) => void;
  onOpenDeal: (deal: Deal) => void;
  onOpenProduct: (p: Product) => void;
}

const th = 'px-3 py-2 font-semibold';
const td = 'px-3 py-2.5';

export function Inventory({ products, moves, deals, employees, meId, onAdd, onOpenDeal, onOpenProduct }: Props) {
  const [moving, setMoving] = useState<{ kind: 'in' | 'out'; productId: string } | null>(null);
  const stocked = products.filter(p => p.stocked).sort((a, b) => a.name.localeCompare(b.name));
  const levels = stockLevels(moves);
  const low = stocked.filter(p => (levels.get(p.id) ?? 0) < (p.minStock ?? 0));
  const recent = [...moves].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 50);
  const productName = (id: string) => products.find(p => p.id === id)?.name ?? 'Prodotto eliminato';
  const unitOf = (id: string) => products.find(p => p.id === id)?.unit ?? '';

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const qty = Number(f.get('qty'));
    if (!moving || !(qty > 0)) return;
    onAdd({
      id: newId(), productId: String(f.get('productId')), qty: moving.kind === 'in' ? qty : -qty, date: String(f.get('date')),
      note: String(f.get('note')).trim(), by: meId, createdAt: Date.now(),
    });
    setMoving(null);
  };

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Inventario</h1>
        {stocked.length > 0 && (
          <>
            <button onClick={() => setMoving({ kind: 'in', productId: stocked[0].id })} className={glassBtn}><ArrowDownToLine className="w-4 h-4" aria-hidden /> Carico</button>
            <button onClick={() => setMoving({ kind: 'out', productId: stocked[0].id })} className={glassBtn}><ArrowUpFromLine className="w-4 h-4" aria-hidden /> Scarico</button>
          </>
        )}
        {low.length > 0 && <p className="ml-auto rounded-full px-3 py-1 bg-[#ff5752] font-semibold">{low.length} sotto scorta</p>}
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6 space-y-4">
        {stocked.length === 0 ? (
          <div className={`${panel} p-10 text-center`}>
            <p className="text-lg font-semibold">Nessun prodotto a magazzino</p>
            <p className="text-ink-2 mt-1">Apri un prodotto in Prodotti e spunta «Gestisci la giacenza in magazzino». Quando un affare con quel prodotto viene vinto, la quantità si scarica da sola.</p>
          </div>
        ) : (
          <div className={`${panel} overflow-x-auto`}>
            <table className="w-full min-w-[560px] text-left">
              <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                <tr><th className={th}>Prodotto</th><th className={`${th} text-right`}>Giacenza</th><th className={`${th} text-right`}>Scorta minima</th><th className={th}><span className="sr-only">Azioni</span></th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {stocked.map(p => {
                  const qty = levels.get(p.id) ?? 0;
                  const isLow = qty < (p.minStock ?? 0);
                  return (
                    <tr key={p.id}>
                      <td className={td}><button onClick={() => onOpenProduct(p)} className="font-semibold text-link hover:underline text-left">{p.name}</button></td>
                      <td className={`${td} text-right tabular-nums font-semibold ${isLow ? 'text-late' : ''}`}>
                        {qty.toLocaleString('it-IT')} {p.unit}{isLow && <span className="ml-1.5 text-xs rounded bg-[#ffe1de] px-1.5 py-0.5">sotto scorta</span>}
                      </td>
                      <td className={`${td} text-right tabular-nums text-ink-2`}>{p.minStock ? `${p.minStock} ${p.unit}` : '—'}</td>
                      <td className={`${td} text-right whitespace-nowrap`}>
                        <button onClick={() => setMoving({ kind: 'in', productId: p.id })} className="px-2 py-1 rounded text-link hover:bg-paper">Carico</button>
                        <button onClick={() => setMoving({ kind: 'out', productId: p.id })} className="px-2 py-1 rounded text-link hover:bg-paper">Scarico</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {recent.length > 0 && (
          <section className={`${panel} p-4`}>
            <h2 className="text-lg font-semibold mb-2">Ultimi movimenti</h2>
            <ul className="divide-y divide-line">
              {recent.map(m => {
                const deal = m.dealId ? deals.find(d => d.id === m.dealId) : undefined;
                return (
                  <li key={m.id} className="py-2 flex flex-wrap items-baseline gap-x-3">
                    <span className="text-sm text-ink-2 tabular-nums w-24">{new Date(`${m.date}T12:00`).toLocaleDateString('it-IT')}</span>
                    <span className={`tabular-nums font-semibold w-20 text-right ${m.qty < 0 ? 'text-late' : 'text-go'}`}>{m.qty > 0 ? '+' : ''}{m.qty.toLocaleString('it-IT')} {unitOf(m.productId)}</span>
                    <span className="font-semibold">{productName(m.productId)}</span>
                    {deal ? (
                      <button onClick={() => onOpenDeal(deal)} className="text-link hover:underline">{m.note}</button>
                    ) : (
                      m.note && <span className="text-ink-2">{m.note}</span>
                    )}
                    <span className="ml-auto text-sm text-muted">{employees.find(e => e.id === m.by)?.name}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </main>

      {moving && (
        <Modal title={moving.kind === 'in' ? 'Carico in magazzino' : 'Scarico dal magazzino'} onClose={() => setMoving(null)}>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Prodotto">
              <select name="productId" defaultValue={moving.productId} className={field}>
                {stocked.map(p => <option key={p.id} value={p.id}>{p.name} (giacenza {levels.get(p.id) ?? 0})</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quantità"><input name="qty" type="number" min="1" step="any" required autoFocus className={field} /></Field>
              <Field label="Data"><input name="date" type="date" required defaultValue={dateKey(new Date())} className={field} /></Field>
            </div>
            <Field label="Nota"><input name="note" placeholder={moving.kind === 'in' ? 'Es. Fornitore, numero DDT' : 'Es. Reso, rottura, uso interno'} className={field} /></Field>
            <div className="flex gap-2">
              <button className={primaryBtn}>{moving.kind === 'in' ? 'Registra carico' : 'Registra scarico'}</button>
              <button type="button" onClick={() => setMoving(null)} className={ghostBtn}>Annulla</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
