// Settings, administrators only: backups (files and copies kept by the server) and the activity log.
import { useEffect, useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Save, Search } from 'lucide-react';
import { exportBackup, importBackup, listCopies, makeCopy, downloadCopy, restoreCopy, fetchLog, type ServerCopy, type LogLine } from './backup.ts';
import { field } from './ui.tsx';

const btn = 'h-10 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5 disabled:opacity-50';
const small = 'h-8 px-2 rounded border border-line text-sm font-semibold text-ink-2 hover:bg-paper flex items-center gap-1 disabled:opacity-50';

const KIND: [string, string][] = [['giornaliero-', 'Automatica del giorno'], ['prima-del-ripristino-', 'Prima di un ripristino'], ['manuale-', 'Creata a mano']];
/** "giornaliero-2026-11-09.json" → "9/11/2026", "manuale-2026-11-09-14-30-05.json" → "9/11/2026 14:30". */
function copyWhen(name: string) {
  const m = /(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})-(\d{2}))?/.exec(name);
  if (!m) return name;
  return `${Number(m[3])}/${Number(m[2])}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}
const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const RESTORE_WARNING = 'Il ripristino sostituisce TUTTI i dati e i documenti attuali con quelli del backup. Prima viene salvata una copia dello stato attuale. Continuare?';

/** True when the automatic copies have stopped: none in the last two days. */
function dailyMissing(copies: ServerCopy[]) {
  const last = copies.find(c => c.name.startsWith('giornaliero-')); // newest first
  return !last || Date.now() - new Date(`${last.name.slice(12, 22)}T00:00`).getTime() > 3 * 86_400_000;
}

export function BackupSection() {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [copies, setCopies] = useState<ServerCopy[] | null>(null);
  const [error, setError] = useState('');
  const load = () => listCopies().then(setCopies, e => setError(e instanceof Error ? e.message : 'Elenco delle copie non disponibile.'));
  useEffect(() => void load(), []);
  const run = async (label: string, fn: () => Promise<unknown>, reload = false) => {
    setBusy(label);
    setError('');
    try {
      await fn();
      if (!reload) await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operazione non riuscita.');
    }
    setBusy('');
  };

  return (
    <fieldset className="border-t border-line pt-4 mt-5">
      <legend className="font-semibold text-lg">Backup e ripristino</legend>
      <p className="text-ink-2 mt-1">
        Il server fa da solo una copia completa ogni giorno e ne tiene 14. Prima di ogni ripristino salva lo stato attuale, così puoi tornare indietro. Scarica comunque un backup ogni tanto e conservalo altrove: contiene dati e documenti.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={Boolean(busy)} onClick={() => run('Copia in corso…', makeCopy)} className={btn}>
          <Save className="w-4 h-4" aria-hidden /> Crea una copia adesso
        </button>
        <button type="button" disabled={Boolean(busy)} onClick={exportBackup} className={btn}>
          <Download className="w-4 h-4" aria-hidden /> Scarica backup
        </button>
        <button type="button" disabled={Boolean(busy)} onClick={() => input.current?.click()} className={btn}>
          <Upload className="w-4 h-4" aria-hidden /> Ripristina da un file…
        </button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && confirm(RESTORE_WARNING)) run('Ripristino in corso…', () => importBackup(file), true);
          }}
        />
      </div>
      {busy && <p role="status" className="mt-2 text-ink-2">{busy}</p>}
      {error && <p role="alert" className="mt-2 text-late font-semibold">{error}</p>}

      <h3 className="font-semibold mt-4">Copie sul server</h3>
      {copies === null && !error && <p className="text-muted mt-1">Caricamento…</p>}
      {copies?.length === 0 && <p className="text-muted mt-1">Ancora nessuna copia: la prima automatica arriva entro un giorno, oppure creane una adesso.</p>}
      {copies && copies.length > 0 && dailyMissing(copies) && (
        <p role="alert" className="mt-1 text-late font-semibold">Manca la copia automatica degli ultimi due giorni: scarica un backup adesso e controlla il server.</p>
      )}
      {copies && copies.length > 0 && (
        <ul className="mt-2 divide-y divide-line border border-line rounded max-h-72 overflow-y-auto">
          {copies.map(c => (
            <li key={c.name} className="px-3 py-2 flex flex-wrap items-center gap-2">
              <span className="flex-1 min-w-[12rem]">
                <span className="font-semibold">{copyWhen(c.name)}</span>
                <span className="block text-sm text-ink-2">{KIND.find(([k]) => c.name.startsWith(k))?.[1]} · {size(c.size)}</span>
              </span>
              <button type="button" disabled={Boolean(busy)} onClick={() => downloadCopy(c.name)} className={small} aria-label={`Scarica la copia del ${copyWhen(c.name)}`}>
                <Download className="w-3.5 h-3.5" aria-hidden /> Scarica
              </button>
              <button type="button" disabled={Boolean(busy)} onClick={() => confirm(RESTORE_WARNING) && run('Ripristino in corso…', () => restoreCopy(c.name), true)} className={small} aria-label={`Ripristina la copia del ${copyWhen(c.name)}`}>
                <RotateCcw className="w-3.5 h-3.5" aria-hidden /> Ripristina
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

const WHAT: Record<string, string> = {
  deals: 'Affare', clients: 'Contatto', companies: 'Azienda', leads: 'Lead', invoices: 'Fattura', tasks: 'Incarico', employees: 'Dipendente',
  activities: 'Attività', projects: 'Progetto', products: 'Prodotto', docs: 'Documento', kb: 'Pagina', campaigns: 'Campagna', stock: 'Magazzino',
  resources: 'Risorsa', bookings: 'Prenotazione', flows: 'Flusso', templates: 'Modello', trash: 'Cestino', alerts: 'Avviso', folders: 'Cartella', doccats: 'Categoria', users: 'Utente',
  stages: 'Fasi', pipelines: 'Pipeline', rules: 'Regole', settings: 'Impostazioni', fields: 'Campi', lists: 'Elenchi',
};

export function LogSection() {
  const [q, setQ] = useState('');
  const [lines, setLines] = useState<LogLine[]>([]);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const load = async (append: boolean) => {
    setError('');
    try {
      // shortcut: paging by time skips lines logged in the same millisecond as the last one shown; add a sequence column if that matters.
      const next = await fetchLog(q, append ? lines[lines.length - 1]?.at : undefined);
      setLines(l => (append ? [...l, ...next] : next));
      setMore(next.length === 200);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registro non disponibile.');
    }
  };
  useEffect(() => {
    const t = setTimeout(() => void load(false), 250); // waits for the typing to pause
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <fieldset className="border-t border-line pt-4 mt-5">
      <legend className="font-semibold text-lg">Registro attività</legend>
      <p className="text-ink-2 mt-1">Chi ha creato, modificato o eliminato cosa, gli accessi, gli utenti, i backup e i ripristini. Le righe restano per un anno.</p>
      <label className="relative block mt-3">
        <span className="sr-only">Cerca nel registro</span>
        <Search className="w-4 h-4 absolute left-3 top-3 text-muted" aria-hidden />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Utente, azione o nome del record" className={`${field} pl-9`} />
      </label>
      {error && <p role="alert" className="mt-2 text-late font-semibold">{error}</p>}
      <div className="mt-2 border border-line rounded max-h-96 overflow-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="sticky top-0 bg-[#f6f7f9] text-ink-2">
            <tr><th className="px-3 py-2 font-semibold">Quando</th><th className="px-3 py-2 font-semibold">Chi</th><th className="px-3 py-2 font-semibold">Azione</th><th className="px-3 py-2 font-semibold">Su cosa</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lines.map((l, i) => (
              <tr key={`${l.at}-${i}`}>
                <td className="px-3 py-1.5 whitespace-nowrap text-ink-2">{new Date(l.at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td className="px-3 py-1.5">{l.user || '—'}</td>
                <td className={`px-3 py-1.5 font-semibold ${l.action === 'elimina' || l.action === 'accesso fallito' || l.action === 'ripristino' ? 'text-late' : ''}`}>{l.action}</td>
                <td className="px-3 py-1.5">{[WHAT[l.collection] ?? l.collection, l.label].filter(Boolean).join(': ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {lines.length === 0 && !error && <p className="px-3 py-6 text-center text-muted">Nessuna riga{q ? ' per questa ricerca' : ''}.</p>}
      </div>
      {more && <button type="button" onClick={() => load(true)} className={`${btn} mt-2`}>Carica le precedenti</button>}
    </fieldset>
  );
}
