import { useState } from 'react';
import { Plus } from 'lucide-react';
import { ACTIVITY_LABELS, formatEuro, dueStatus, formatDue, nextActivity, type Activity, type Employee } from '../logic.ts';
import { LEAD_STATUSES, type Lead, type LeadStatus } from '../crm.ts';
import { LEAD_FIELDS } from '../csvFields.ts';
import { useConfig } from '../config.tsx';
import { useSelection, SelectAll, BulkBar, bulkBtn, bulkSelect, downloadCsv, ExportButton, ImportButton } from '../Bulk.tsx';
import { DUE_STYLE, primaryBtn, panel, pageHeader, pageTitle, GlassSearch, Avatar } from '../ui.tsx';

interface Props {
  leads: Lead[];
  employees: Employee[];
  activities: Activity[];
  now: Date;
  meId: string;
  onOpen: (l: Lead) => void;
  onNew: () => void;
  onBulkUpdate: (ids: string[], patch: Partial<Lead>) => void;
  onBulkDelete: (ids: string[]) => void;
  onImport: (rows: Record<string, string>[]) => number;
}

type Filter = 'attivi' | LeadStatus | 'miei';
const statusOf = (id: LeadStatus) => LEAD_STATUSES.find(s => s.id === id)!;
const ACTIVE: LeadStatus[] = ['nuovo', 'in-lavorazione', 'qualificato'];

export function Leads({ leads, employees, activities, now, meId, onOpen, onNew, onBulkUpdate, onBulkDelete, onImport }: Props) {
  const [filter, setFilter] = useState<Filter>('attivi');
  const [query, setQuery] = useState('');
  const [label, setLabel] = useState('');
  const { lists } = useConfig();
  const q = query.trim().toLowerCase();
  const matches = (l: Lead, f: Filter) => (f === 'attivi' ? ACTIVE.includes(l.status) : f === 'miei' ? l.ownerId === meId && ACTIVE.includes(l.status) : l.status === f);
  const rows = leads
    .filter(l => matches(l, filter) && (!label || l.labels?.includes(label)) && (!q || [l.title, l.name, l.companyName, l.email, l.phone].some(v => v.toLowerCase().includes(q))))
    .sort((a, b) => b.createdAt - a.createdAt);
  const sel = useSelection(rows.map(r => r.id));
  const chips: [Filter, string][] = [['attivi', 'Da lavorare'], ['miei', 'Miei'], ...LEAD_STATUSES.map(s => [s.id, s.name] as [Filter, string])];

  const exportRows = (list: Lead[]) =>
    downloadCsv('lead.csv', [
      ['Nome lead', 'Nome', 'Azienda', 'Telefono', 'E-mail', 'Origine', 'Etichette', 'Importo', 'Stato', 'Responsabile', 'Creato', 'Note'],
      ...list.map(l => [l.title, l.name, l.companyName, l.phone, l.email, l.source, (l.labels ?? []).join(', '), l.amount, statusOf(l.status).name, employees.find(e => e.id === l.ownerId)?.name ?? '', new Date(l.createdAt).toLocaleDateString('it-IT'), l.notes]),
    ]);

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Lead</h1>
        <button onClick={onNew} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Crea</button>
        <GlassSearch value={query} onChange={setQuery} placeholder="Richiesta, nome, azienda, email" label="Cerca lead" />
        <div className="ml-auto flex gap-2">
          <ImportButton what="lead" fields={LEAD_FIELDS} onImport={onImport} />
          <ExportButton onClick={() => exportRows(rows)} />
        </div>
      </header>
      <div className="px-4 sm:px-6 pb-4 text-white">
        <div className="glass inline-flex flex-wrap rounded p-0.5" role="group" aria-label="Quali lead">
          {chips.map(([key, label]) => (
            <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key} className={`h-8 px-3 rounded font-semibold flex items-center gap-1.5 ${filter === key ? 'glass-on' : 'hover:bg-white/10'}`}>
              {label}
              <span className="min-w-5 h-5 px-1 rounded-full text-xs flex items-center justify-center bg-white/25">{leads.filter(l => matches(l, key)).length}</span>
            </button>
          ))}
        </div>
        {lists.leadLabel.length > 0 && (
          <select aria-label="Filtra per etichetta" value={label} onChange={e => setLabel(e.target.value)} className="glass h-9 ml-2 px-2 rounded font-semibold text-white align-top">
            <option value="" className="text-ink">Tutte le etichette</option>
            {lists.leadLabel.map(t => <option key={t} className="text-ink">{t}</option>)}
          </select>
        )}
      </div>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        {leads.length === 0 ? (
          <div className={`${panel} p-10 text-center`}>
            <p className="text-lg font-semibold">Nessun lead</p>
            <p className="text-ink-2 mt-1">I lead sono richieste non ancora qualificate: una telefonata, una mail dal sito. Quando diventano concrete le converti in affare.</p>
            <button onClick={onNew} className={`${primaryBtn} mx-auto mt-4`}><Plus className="w-4 h-4" aria-hidden /> Nuovo lead</button>
          </div>
        ) : (
          <>
            <BulkBar count={sel.selected.length} onClear={sel.clear}>
              <select aria-label="Assegna a" value="" onChange={e => { onBulkUpdate(sel.selected, { ownerId: e.target.value }); sel.clear(); }} className={bulkSelect}>
                <option value="" disabled>Assegna a…</option>
                {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
              <select aria-label="Cambia stato" value="" onChange={e => { onBulkUpdate(sel.selected, { status: e.target.value as LeadStatus }); sel.clear(); }} className={bulkSelect}>
                <option value="" disabled>Cambia stato…</option>
                {LEAD_STATUSES.filter(s => s.id !== 'convertito').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button className={bulkBtn} onClick={() => exportRows(leads.filter(l => sel.selected.includes(l.id)))}>Esporta</button>
              <button className={bulkBtn} onClick={() => { if (confirm(`Eliminare ${sel.selected.length} lead?`)) { onBulkDelete(sel.selected); sel.clear(); } }}>Elimina</button>
            </BulkBar>
            <div className={`${panel} overflow-x-auto`}>
              <table className="w-full min-w-[1000px] text-left">
                <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
                  <tr>
                    <th className="px-3 py-2 w-10"><SelectAll sel={sel} label="Seleziona tutti i lead" /></th>
                    <th className="px-3 py-2 font-semibold">Lead</th><th className="px-3 py-2 font-semibold">Attività successiva</th><th className="px-3 py-2 font-semibold">Etichette</th><th className="px-3 py-2 font-semibold">Origine</th>
                    <th className="px-3 py-2 font-semibold text-right">Importo</th><th className="px-3 py-2 font-semibold">Stato</th>
                    <th className="px-3 py-2 font-semibold">Responsabile</th><th className="px-3 py-2 font-semibold">Arrivato</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map(l => {
                    const st = statusOf(l.status);
                    const owner = employees.find(e => e.id === l.ownerId);
                    const next = nextActivity(activities, l.id, 'leadId');
                    return (
                      <tr key={l.id} className={sel.has(l.id) ? 'bg-[#eef5fd]' : 'hover:bg-[#f6f7f9]'}>
                        <td className="px-3 py-2.5"><input type="checkbox" checked={sel.has(l.id)} onChange={() => sel.toggle(l.id)} aria-label={`Seleziona ${l.title || l.name}`} className="w-4 h-4 accent-[#2067b0]" /></td>
                        <td className="px-3 py-2.5">
                          <button onClick={() => onOpen(l)} className="font-semibold text-link text-left hover:underline">{l.title || l.name || l.companyName || 'Senza titolo'}</button>
                          <span className="block text-sm text-ink-2">{[l.name, l.companyName].filter(Boolean).join(', ') || '—'}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          {next ? (
                            <button onClick={() => onOpen(l)} className={`text-sm px-2 py-0.5 rounded font-semibold whitespace-nowrap ${DUE_STYLE[dueStatus(next, now)]}`}>
                              {ACTIVITY_LABELS[next.type]}, {formatDue(next.due, now)}
                            </button>
                          ) : (
                            <span className="text-muted">Nessuna attività</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">{l.labels?.length ? <span className="flex flex-wrap gap-1">{l.labels.map(t => <span key={t} className="px-2 rounded-full text-xs font-semibold bg-[#e5effa] text-[#2067b0]">{t}</span>)}</span> : <span className="text-muted">—</span>}</td>
                        <td className="px-3 py-2.5 text-ink-2">{l.source || '—'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{l.amount ? formatEuro(l.amount) : '—'}</td>
                        <td className="px-3 py-2.5"><span className="inline-flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: st.color }} aria-hidden />{st.name}</span></td>
                        <td className="px-3 py-2.5">{owner ? <span className="inline-flex items-center gap-2"><Avatar name={owner.name} size={24} />{owner.name}</span> : <span className="text-muted">—</span>}</td>
                        <td className="px-3 py-2.5 text-ink-2 whitespace-nowrap">{new Date(l.createdAt).toLocaleDateString('it-IT')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessun lead in questa vista.</p>}
            </div>
          </>
        )}
      </main>
    </>
  );
}
