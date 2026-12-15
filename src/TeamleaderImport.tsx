import { useRef, useState, type ReactNode } from 'react';
import { CloudDownload, FileUp } from 'lucide-react';
import { api } from './api.ts';
import { isTeamleaderExport, isTeamleaderQuotesExport, teamleaderQuoteRows, teamleaderRows } from './teamleader.ts';
import { Modal, glassBtn, primaryBtn, ghostBtn } from './ui.tsx';

/** What one kind of Teamleader import reads, shows before importing, and does. */
interface Kind {
  what: 'projects' | 'quotes';
  label: string; // "i progetti", for the waiting message
  file: string; // the file tools/teamleader-export.mjs writes for it
  intro: ReactNode;
  /** The data read (from Teamleader or the file) → a summary and the import; throws when it is the wrong data. */
  read: (raw: unknown) => { summary: ReactNode; run: () => string };
}
type Step = { kind: 'choose' } | { kind: 'loading' } | { kind: 'preview'; summary: ReactNode; run: () => string } | { kind: 'done'; message: string };

/** "Da Teamleader": data straight from Teamleader Focus (office server, administrators) or from the file written by
 *  tools/teamleader-export.mjs. Importing again adds only what is missing and updates statuses. */
function TeamleaderImport({ kind, canFetch }: { kind: Kind; canFetch: boolean }) {
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const show = (raw: unknown) => setStep({ kind: 'preview', ...kind.read(raw) });
  const fetchNow = async () => {
    setError('');
    setStep({ kind: 'loading' });
    try {
      show(await api('/api/admin/teamleader', { method: 'POST', body: { what: kind.what } }));
    } catch (e) {
      setError((e as Error).message);
      setStep({ kind: 'choose' });
    }
  };

  return (
    <>
      <button onClick={() => { setError(''); setStep({ kind: 'choose' }); }} className={glassBtn} title={`Importa ${kind.label} da Teamleader Focus`}>
        <CloudDownload className="w-4 h-4" aria-hidden /> Da Teamleader
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={async e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setError('');
          try {
            show(JSON.parse(await file.text()));
          } catch (err) {
            setError(err instanceof SyntaxError ? `«${file.name}» non è un file JSON valido.` : (err as Error).message);
          }
        }}
      />
      {step && (
        <Modal title="Importa da Teamleader" onClose={() => setStep(null)}>
          {step.kind === 'choose' && (
            <div className="space-y-4">
              <p className="text-ink-2">{kind.intro}</p>
              {canFetch && (
                <p className="text-sm text-ink-2">
                  «Scarica ora» legge Teamleader dalla finestra di Chrome aperta sul computer server con il login fatto
                  (avviata con <code>--remote-debugging-port=9333</code>).
                </p>
              )}
              {error && <p role="alert" className="text-late font-semibold">{error}</p>}
              <div className="flex flex-wrap gap-2">
                {canFetch && (
                  <button onClick={fetchNow} className={primaryBtn}><CloudDownload className="w-4 h-4" aria-hidden /> Scarica ora</button>
                )}
                <button onClick={() => input.current?.click()} className={canFetch ? ghostBtn : primaryBtn}>
                  <span className="flex items-center gap-1.5"><FileUp className="w-4 h-4" aria-hidden /> Carica file {kind.file}</span>
                </button>
              </div>
            </div>
          )}
          {step.kind === 'loading' && (
            <p role="status" aria-live="polite" className="text-lg">Sto leggendo {kind.label} da Teamleader… può volerci un minuto.</p>
          )}
          {step.kind === 'preview' && (
            <div className="space-y-4">
              {step.summary}
              <div className="flex gap-2">
                <button onClick={() => setStep({ kind: 'done', message: step.run() })} className={primaryBtn}>Importa</button>
                <button onClick={() => setStep(null)} className={ghostBtn}>Annulla</button>
              </div>
            </div>
          )}
          {step.kind === 'done' && (
            <div className="space-y-4">
              <p className="text-lg">{step.message}</p>
              <button onClick={() => setStep(null)} className={primaryBtn}>Chiudi</button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

/** Projects with their work breakdown. */
export function TeamleaderImportButton({ canFetch, onImport }: { canFetch: boolean; onImport: (projects: Record<string, string>[], tasks: Record<string, string>[]) => string }) {
  const kind: Kind = {
    what: 'projects',
    label: 'i progetti',
    file: 'teamleader-raw.json',
    intro: "Porta nel CRM i progetti di Teamleader Focus (anche chiusi e modelli) con la loro suddivisione del lavoro. Progetti e task già presenti prendono lo stato che hanno in Teamleader; degli altri campi si completano solo quelli vuoti.",
    read: raw => {
      if (!isTeamleaderExport(raw)) throw new Error('Questo file non è un export dei progetti di Teamleader (teamleader-raw.json).');
      const rows = teamleaderRows(raw);
      return {
        summary: (
          <>
            <p className="text-lg">
              Trovati <strong>{rows.projects.length} progetti</strong>
              {' '}({rows.projects.filter(p => p.template).length} modelli, {rows.projects.filter(p => p.status === 'closed').length} chiusi)
              {' '}e <strong>{rows.tasks.length} task</strong>.
            </p>
            <p className="text-sm text-ink-2">Responsabili e assegnatari si abbinano per nome ai colleghi in Utenti; i clienti per nome ai contatti, creandoli se mancano.</p>
          </>
        ),
        run: () => onImport(rows.projects, rows.tasks),
      };
    },
  };
  return <TeamleaderImport kind={kind} canFetch={canFetch} />;
}

/** Quotes, each with its deal (customer, owner, phase, outcome) and its lines. */
export function TeamleaderQuotesButton({ canFetch, onImport }: { canFetch: boolean; onImport: (data: ReturnType<typeof teamleaderQuoteRows>) => string }) {
  const kind: Kind = {
    what: 'quotes',
    label: 'i preventivi',
    file: 'teamleader-preventivi.json',
    intro: "Porta nel CRM i preventivi di Teamleader Focus, ognuno con il suo affare: cliente, responsabile, fase, esito e righe con IVA. Quelli già presenti, con lo stesso numero, prendono lo stato e la fase che hanno in Teamleader.",
    read: raw => {
      if (!isTeamleaderQuotesExport(raw)) throw new Error('Questo file non è un export dei preventivi di Teamleader (teamleader-preventivi.json).');
      const data = teamleaderQuoteRows(raw);
      const first = new Map(data.rows.map(r => [r.quoteNumber, r]));
      const count = (k: string, v: string) => [...first.values()].filter(r => r[k] === v).length;
      return {
        summary: (
          <>
            <p className="text-lg">
              Trovati <strong>{first.size} preventivi</strong> ({count('quoteStatus', 'accepted')} accettati, {count('quoteStatus', 'refused')} rifiutati;
              {' '}{count('outcome', 'won')} affari vinti, {count('outcome', 'lost')} persi) con <strong>{data.rows.filter(r => r.line).length} righe</strong>.
            </p>
            <p className="text-sm text-ink-2">
              Di ogni affare si importa il preventivo accettato o, se non c'è, il più recente. Le fasi di Teamleader diventano una pipeline del CRM
              {data.pipelines.length ? ` («${data.pipelines.map(p => p.name).join('», «')}»)` : ''}; aziende e contatti si abbinano per nome, creandoli se mancano.
            </p>
          </>
        ),
        run: () => onImport(data),
      };
    },
  };
  return <TeamleaderImport kind={kind} canFetch={canFetch} />;
}
