import { useEffect, useRef, useState } from 'react';
import { Upload, FileText, Image, Trash2 } from 'lucide-react';
import type { Company } from '../crm.ts';
import { formatBytes, type Client, type Deal, type Doc, type DocOwner, type Project, type Task } from '../logic.ts';
import { primaryBtn, panel, pageHeader, pageTitle, GlassSearch } from '../ui.tsx';

interface Props {
  docs: Doc[];
  tasks: Task[];
  clients: Client[];
  deals: Deal[];
  projects: Project[];
  companies: Company[];
  onUpload: (files: File[], ownerType: DocOwner, ownerId: string) => void;
  onOpenDoc: (doc: Doc) => void;
  onDeleteDoc: (doc: Doc) => void;
  onOpenOwner: (ownerType: DocOwner, ownerId: string) => void;
}

const OWNER_LABEL: Record<DocOwner, string> = { client: 'Cliente', deal: 'Affare', project: 'Progetto', company: 'Società', task: 'Incarico' };

export function Documents({ docs, tasks, clients, deals, projects, companies, onUpload, onOpenDoc, onDeleteDoc, onOpenOwner }: Props) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<DocOwner | ''>('');
  const [target, setTarget] = useState('');
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.estimate?.().then(e => e.quota && setUsage({ used: e.usage ?? 0, quota: e.quota }));
  }, [docs]);

  const ownerName = (d: Doc) =>
    d.ownerType === 'client' ? clients.find(c => c.id === d.ownerId)?.name
    : d.ownerType === 'deal' ? deals.find(x => x.id === d.ownerId)?.title
    : d.ownerType === 'company' ? companies.find(c => c.id === d.ownerId)?.name
    : d.ownerType === 'task' ? tasks.find(t => t.id === d.ownerId)?.title
    : projects.find(p => p.id === d.ownerId)?.name;

  const q = query.trim().toLowerCase();
  const rows = docs
    .filter(d => (!kind || d.ownerType === kind) && (!q || d.name.toLowerCase().includes(q) || ownerName(d)?.toLowerCase().includes(q)))
    .sort((a, b) => b.createdAt - a.createdAt);

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Documenti</h1>
        <GlassSearch value={query} onChange={setQuery} placeholder="Nome del file o a cosa è collegato" label="Cerca documenti" />
        <select aria-label="Filtra per collegamento" value={kind} onChange={e => setKind(e.target.value as DocOwner | '')} className="glass h-10 px-2 rounded font-semibold [&>option]:text-ink">
          <option value="">Tutti</option>
          <option value="client">Clienti</option>
          <option value="deal">Affari</option>
          <option value="project">Progetti</option>
          <option value="company">Società</option>
          <option value="task">Incarichi</option>
        </select>
        {usage && (
          <p className="ml-auto text-sm">
            Spazio nel browser: {formatBytes(usage.used)} usati su {formatBytes(usage.quota)}
          </p>
        )}
      </header>

      <main className="flex-1 px-4 sm:px-6 pb-6 space-y-4">
        <form
          className={`${panel} p-4 flex flex-wrap items-end gap-3`}
          onSubmit={e => {
            e.preventDefault();
            input.current?.click();
          }}
        >
          <label className="flex-1 min-w-64">
            <span className="text-sm text-ink-2">Collega i file a</span>
            <select required value={target} onChange={e => setTarget(e.target.value)} className="w-full h-10 px-3 rounded border border-line bg-surface">
              <option value="">Scegli un cliente, un affare o un progetto…</option>
              <optgroup label="Clienti">{clients.map(c => <option key={c.id} value={`client:${c.id}`}>{c.name}</option>)}</optgroup>
              <optgroup label="Affari">{deals.map(d => <option key={d.id} value={`deal:${d.id}`}>{d.title}</option>)}</optgroup>
              <optgroup label="Progetti">{projects.map(p => <option key={p.id} value={`project:${p.id}`}>{p.name}</option>)}</optgroup>
              <optgroup label="Società">{companies.map(c => <option key={c.id} value={`company:${c.id}`}>{c.name}</option>)}</optgroup>
            </select>
          </label>
          <button className={primaryBtn}><Upload className="w-4 h-4" aria-hidden /> Carica file</button>
          <input
            ref={input}
            type="file"
            multiple
            className="hidden"
            onChange={e => {
              const [type, id] = target.split(':') as [DocOwner, string];
              if (e.target.files?.length && id) onUpload([...e.target.files], type, id);
              e.target.value = '';
            }}
          />
          <p className="w-full text-sm text-muted">I file restano sul server del CRM. Fai una copia altrove di quelli importanti.</p>
        </form>

        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[640px] text-left">
            <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
              <tr>
                <th className="px-3 py-2 font-semibold">File</th>
                <th className="px-3 py-2 font-semibold">Collegato a</th>
                <th className="px-3 py-2 font-semibold text-right">Dimensione</th>
                <th className="px-3 py-2 font-semibold">Caricato</th>
                <th className="px-3 py-2"><span className="sr-only">Azioni</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(d => {
                const Icon = d.type.startsWith('image/') ? Image : FileText;
                const owner = ownerName(d);
                return (
                  <tr key={d.id} className="hover:bg-[#f6f7f9]">
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-2">
                        <Icon className="w-4 h-4 text-muted shrink-0" aria-hidden />
                        <button onClick={() => onOpenDoc(d)} className="text-link text-left hover:underline break-all">{d.name}</button>
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="text-sm text-muted">{OWNER_LABEL[d.ownerType]}: </span>
                      {owner ? <button onClick={() => onOpenOwner(d.ownerType, d.ownerId)} className="hover:underline">{owner}</button> : <span className="text-muted">eliminato</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatBytes(d.size)}</td>
                    <td className="px-3 py-2.5 text-ink-2 whitespace-nowrap">{new Date(d.createdAt).toLocaleDateString('it-IT')}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button onClick={() => confirm(`Eliminare "${d.name}"?`) && onDeleteDoc(d)} className="p-1.5 rounded text-muted hover:text-late" aria-label={`Elimina ${d.name}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="px-4 py-8 text-center text-muted">{docs.length ? 'Nessun file corrisponde ai filtri.' : 'Nessun documento. Caricane uno qui sopra o dalla scheda di un cliente, affare o progetto.'}</p>
          )}
        </div>
      </main>
    </>
  );
}
