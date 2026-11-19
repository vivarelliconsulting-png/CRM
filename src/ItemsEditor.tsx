import { Plus, Trash2 } from 'lucide-react';
import { VAT_RATES, itemTotals, formatEuroCents, type DealItem, type Product } from './logic.ts';

const cell = 'h-9 px-2 rounded border border-line bg-surface min-w-0 w-full disabled:bg-paper disabled:text-ink-2';

/** Product lines with quantity, price and VAT, and the totals grouped by VAT rate. Used by deals and invoices. */
export function ItemsEditor({ items, products, onChange, readOnly = false, empty }: { items: DealItem[]; products: Product[]; onChange: (items: DealItem[]) => void; readOnly?: boolean; empty: string }) {
  const setItem = (i: number, patch: Partial<DealItem>) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const totals = itemTotals(items);
  const activeProducts = products.filter(p => p.active);
  return (
    <section aria-labelledby="items-title" className="border-t border-line pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id="items-title" className="font-semibold text-lg">Prodotti</h3>
        {!readOnly && (
          <button
            type="button"
            onClick={() => onChange([...items, { productId: '', name: '', qty: 1, price: 0, vat: 22 }])}
            className="h-9 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" aria-hidden /> Aggiungi riga
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-muted mt-1">{empty}</p>
      ) : (
        <fieldset disabled={readOnly}>
          <div className="mt-2 hidden sm:grid grid-cols-[1fr_4.5rem_6.5rem_5rem_6rem_2rem] gap-2 text-sm text-ink-2">
            <span>Prodotto o descrizione</span><span>Q.tà</span><span>Prezzo €</span><span>IVA</span><span className="text-right">Totale</span><span />
          </div>
          <ul className="mt-1 space-y-2">
            {items.map((it, i) => (
              <li key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_4.5rem_6.5rem_5rem_6rem_2rem] gap-2 items-center">
                <div className="col-span-2 sm:col-span-1 flex flex-col gap-1">
                  <select
                    aria-label={`Prodotto riga ${i + 1}`}
                    value={it.productId}
                    onChange={e => {
                      const p = products.find(x => x.id === e.target.value);
                      setItem(i, p ? { productId: p.id, name: p.name, price: p.price, vat: p.vat } : { productId: '' });
                    }}
                    className={cell}
                  >
                    <option value="">Riga libera</option>
                    {activeProducts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <input aria-label={`Descrizione riga ${i + 1}`} placeholder="Descrizione" value={it.name} onChange={e => setItem(i, { name: e.target.value })} className={cell} />
                </div>
                <input aria-label={`Quantità riga ${i + 1}`} type="number" min="0" step="0.5" value={it.qty} onChange={e => setItem(i, { qty: Math.max(0, Number(e.target.value) || 0) })} className={cell} />
                <input aria-label={`Prezzo riga ${i + 1}`} type="number" min="0" step="0.01" value={it.price} onChange={e => setItem(i, { price: Math.max(0, Number(e.target.value) || 0) })} className={cell} />
                <select aria-label={`IVA riga ${i + 1}`} value={it.vat} onChange={e => setItem(i, { vat: Number(e.target.value) })} className={cell}>
                  {VAT_RATES.map(r => <option key={r} value={r}>{r}%</option>)}
                </select>
                <span className="text-right tabular-nums font-semibold">{formatEuroCents(it.qty * it.price)}</span>
                {!readOnly ? (
                  <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="p-1.5 rounded text-muted hover:text-late justify-self-end" aria-label={`Elimina riga ${i + 1}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : <span />}
              </li>
            ))}
          </ul>
          <dl className="mt-3 ml-auto w-64 text-sm space-y-0.5">
            <div className="flex justify-between"><dt className="text-ink-2">Imponibile</dt><dd className="tabular-nums">{formatEuroCents(totals.net)}</dd></div>
            {totals.rates.map(r => (
              <div key={r.rate} className="flex justify-between"><dt className="text-ink-2">IVA {r.rate}%</dt><dd className="tabular-nums">{formatEuroCents(r.tax)}</dd></div>
            ))}
            <div className="flex justify-between text-base font-semibold border-t border-line pt-1"><dt>Totale</dt><dd className="tabular-nums">{formatEuroCents(totals.gross)}</dd></div>
          </dl>
        </fieldset>
      )}
    </section>
  );
}
