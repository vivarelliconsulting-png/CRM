import { useRef, useState, type ReactNode } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { toCsv, parseCsv, guessMapping, type CsvField } from './crm.ts';
import { readXlsx } from './xlsx.ts';
import { Modal, primaryBtn, ghostBtn, glassBtn } from './ui.tsx';

/** Which rows are ticked; ids that disappear (deleted, filtered out) are ignored. */
export function useSelection(visibleIds: string[]) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const selected = visibleIds.filter(id => picked.has(id));
  const all = visibleIds.length > 0 && selected.length === visibleIds.length;
  return {
    selected,
    has: (id: string) => picked.has(id),
    toggle: (id: string) => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; }),
    toggleAll: () => setPicked(all ? new Set() : new Set(visibleIds)),
    all,
    some: selected.length > 0 && !all,
    clear: () => setPicked(new Set()),
  };
}

export function SelectAll({ sel, label }: { sel: ReturnType<typeof useSelection>; label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={sel.all}
      ref={el => { if (el) el.indeterminate = sel.some; }}
      onChange={sel.toggleAll}
      className="w-4 h-4 accent-[#2067b0]"
    />
  );
}

/** Bar shown above a table while rows are selected. */
export function BulkBar({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  if (!count) return null;
  return (
    <div role="region" aria-label="Azioni sui selezionati" className="mb-2 rounded-md bg-[#1b1550]/70 text-white px-3 py-2 flex flex-wrap items-center gap-2">
      <strong className="mr-2">{count} selezionati</strong>
      {children}
      <button onClick={onClear} className="ml-auto h-8 px-2 rounded hover:bg-white/15 flex items-center gap-1" aria-label="Deseleziona tutto">
        <X className="w-4 h-4" /> Annulla selezione
      </button>
    </div>
  );
}

export const bulkBtn = 'h-8 px-3 rounded bg-white/15 hover:bg-white/25 font-semibold';
export const bulkSelect = 'h-8 px-2 rounded bg-white/15 font-semibold [&>option]:text-ink';

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className={glassBtn} title="Scarica un file CSV apribile con Excel">
      <Download className="w-4 h-4" aria-hidden /> Esporta
    </button>
  );
}

/** Import from CSV: pick a file, check how columns map to fields, preview, import. */
/** `wrongFile`: given the file's headers, a message when the file belongs to another page (nothing is imported then). */
export function ImportButton({ what, fields, onImport, wrongFile }: { what: string; fields: CsvField[]; onImport: (rows: Record<string, string>[]) => number; wrongFile?: (headers: string[]) => string | undefined }) {
  const input = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<{ headers: string[]; rows: string[][]; mapping: string[] } | null>(null);
  const [done, setDone] = useState('');
  return (
    <>
      <button onClick={() => input.current?.click()} className={glassBtn} title="Importa da un file Excel (.xlsx) o CSV (Google Fogli, export di Bitrix24 o Teamleader)">
        <Upload className="w-4 h-4" aria-hidden /> Importa
      </button>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.xls,.csv,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        onChange={async e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const name = file.name.toLowerCase();
          if (name.endsWith('.xls')) {
            alert('Questo è il vecchio formato Excel (.xls). In Excel scegli File › Salva con nome › «Cartella di lavoro di Excel (.xlsx)» e importa quel file.');
            return;
          }
          let table: string[][];
          try {
            table = name.endsWith('.xlsx') ? await readXlsx(await file.arrayBuffer()) : parseCsv(await file.text());
          } catch (err) {
            alert(`Non riesco a leggere «${file.name}»: ${(err as Error).message}`);
            return;
          }
          const [headers = [], ...rows] = table;
          const wrong = wrongFile?.(headers);
          if (wrong) {
            alert(wrong);
            return;
          }
          setDone('');
          setData({ headers, rows, mapping: guessMapping(headers, fields) });
        }}
      />
      {data && (
        <Modal title={`Importa ${what}`} onClose={() => setData(null)} wide>
          {done ? (
            <div className="space-y-4">
              <p className="text-lg">{done}</p>
              <button onClick={() => setData(null)} className={primaryBtn}>Chiudi</button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-ink-2">
                {data.rows.length} righe trovate. Per ogni colonna del file scegli in quale campo va, oppure «Non importare». Ho già abbinato quelle con un nome riconoscibile.
              </p>
              <div className="overflow-x-auto border border-line rounded">
                <table className="text-sm min-w-full">
                  <thead className="bg-[#f6f7f9]">
                    <tr>
                      {data.headers.map((h, i) => (
                        <th key={i} className="px-2 py-2 text-left align-top font-semibold min-w-36">
                          <span className="block mb-1 text-ink-2">{h || `Colonna ${i + 1}`}</span>
                          <select
                            aria-label={`Campo per la colonna ${h || i + 1}`}
                            value={data.mapping[i]}
                            onChange={e => setData({ ...data, mapping: data.mapping.map((m, j) => (j === i ? e.target.value : m === e.target.value ? '' : m)) })}
                            className="w-full h-8 px-1 rounded border border-line font-normal"
                          >
                            <option value="">Non importare</option>
                            {fields.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                          </select>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.rows.slice(0, 5).map((r, i) => (
                      <tr key={i}>{data.headers.map((_, j) => <td key={j} className="px-2 py-1.5 max-w-48 truncate">{r[j]}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.rows.length > 5 && <p className="text-sm text-muted">Anteprima delle prime 5 righe su {data.rows.length}.</p>}
              <div className="flex gap-2">
                <button
                  disabled={!data.mapping.some(Boolean)}
                  onClick={() => {
                    const records = data.rows.map(r => Object.fromEntries(data.mapping.map((key, j) => [key, (r[j] ?? '').trim()]).filter(([k]) => k)));
                    const n = onImport(records);
                    setDone(`Importati ${n} su ${data.rows.length}.${n < data.rows.length ? ' Le altre sono state saltate: senza nome o già presenti nel CRM.' : ''}`);
                  }}
                  className={`${primaryBtn} disabled:opacity-50`}
                >
                  Importa {data.rows.length} righe
                </button>
                <button onClick={() => setData(null)} className={ghostBtn}>Annulla</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
