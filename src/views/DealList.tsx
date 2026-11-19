import { useState } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';
import {
  ACTIVITY_LABELS, OUTCOME_LABELS, formatEuro, dueStatus, formatDue,
  type Activity, type Client, type Deal, type Stage, type Employee,
} from '../logic.ts';
import type { Company } from '../crm.ts';
import { useSelection, SelectAll, BulkBar, bulkBtn, bulkSelect } from '../Bulk.tsx';
import { DUE_STYLE, OUTCOME_STYLE, panel, Avatar } from '../ui.tsx';

interface Props {
  deals: Deal[];
  stages: Stage[];
  clientById: Map<string, Client>;
  companyById: Map<string, Company>;
  employees: Employee[];
  nextByDeal: Map<string, Activity | undefined>;
  now: Date;
  onOpenDeal: (deal: Deal, focusActivity?: boolean) => void;
  onBulkUpdate: (ids: string[], patch: Partial<Deal>) => void;
  onBulkDelete: (ids: string[]) => void;
  onExport: (deals: Deal[]) => void;
}

type SortKey = 'number' | 'title' | 'client' | 'company' | 'owner' | 'stage' | 'amount' | 'outcome' | 'next' | 'createdAt';

export function DealList({ deals, stages, clientById, companyById, employees, nextByDeal, now, onOpenDeal, onBulkUpdate, onBulkDelete, onExport }: Props) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'createdAt', dir: -1 });
  const stageIndex = new Map(stages.map((s, i) => [s.id, i]));

  const value = (d: Deal): string | number => {
    switch (sort.key) {
      case 'client': return clientById.get(d.clientId)?.name.toLowerCase() ?? '';
      case 'company': return companyById.get(d.companyId ?? '')?.name.toLowerCase() ?? '';
      case 'owner': return employees.find(e => e.id === d.ownerId)?.name.toLowerCase() ?? '';
      case 'stage': return stageIndex.get(d.stageId) ?? 99;
      case 'next': return nextByDeal.get(d.id)?.due ?? '9999'; // deals without activities go last
      case 'title': return d.title.toLowerCase();
      case 'number': return d.number ?? 0;
      default: return d[sort.key] as string | number;
    }
  };
  const rows = [...deals].sort((a, b) => {
    const x = value(a), y = value(b);
    return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
  });
  const sel = useSelection(rows.map(r => r.id));

  // A plain function, not a component: a component defined here would remount and drop keyboard focus on every sort.
  const th = (k: SortKey, label: string, right = false) => {
    const active = sort.key === k;
    return (
      <th key={k} scope="col" aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} className={`px-3 py-2 font-semibold ${right ? 'text-right' : 'text-left'}`}>
        <button
          onClick={() => setSort(s => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : 1 }))}
          className={`inline-flex items-center gap-1 hover:text-ink ${active ? 'text-ink' : 'text-ink-2'}`}
        >
          {label}
          {active && (sort.dir === 1 ? <ArrowUp className="w-3.5 h-3.5" aria-hidden /> : <ArrowDown className="w-3.5 h-3.5" aria-hidden />)}
        </button>
      </th>
    );
  };

  return (
    <main className="flex-1 px-4 sm:px-6 pb-6">
      <BulkBar count={sel.selected.length} onClear={sel.clear}>
        <select aria-label="Assegna a" value="" onChange={e => { onBulkUpdate(sel.selected, { ownerId: e.target.value }); sel.clear(); }} className={bulkSelect}>
          <option value="" disabled>Assegna a…</option>
          {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <select aria-label="Sposta in fase" value="" onChange={e => { onBulkUpdate(sel.selected, { stageId: e.target.value }); sel.clear(); }} className={bulkSelect}>
          <option value="" disabled>Sposta in fase…</option>
          {stages.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
        </select>
        <button className={bulkBtn} onClick={() => onExport(deals.filter(d => sel.selected.includes(d.id)))}>Esporta</button>
        <button className={bulkBtn} onClick={() => { if (confirm(`Eliminare ${sel.selected.length} affari con le loro attività e i loro documenti?`)) { onBulkDelete(sel.selected); sel.clear(); } }}>Elimina</button>
      </BulkBar>
      <div className={`${panel} overflow-x-auto`}>
        <table className="w-full min-w-[1000px] text-left">
          <thead className="border-b border-line bg-[#f6f7f4]">
            <tr>
              <th className="px-3 py-2 w-10"><SelectAll sel={sel} label="Seleziona tutti gli affari" /></th>
              {th('number', 'Nr.')}
              {th('title', 'Affare')}
              {th('company', 'Azienda')}
              {th('client', 'Contatto')}
              {th('owner', 'Responsabile')}
              {th('stage', 'Fase')}
              {th('amount', 'Importo', true)}
              {th('outcome', 'Stato')}
              {th('next', 'Prossima attività')}
              {th('createdAt', 'Creato')}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(d => {
              const stage = stages.find(s => s.id === d.stageId);
              const next = nextByDeal.get(d.id);
              return (
                <tr key={d.id} className={sel.has(d.id) ? 'bg-[#eef5fd]' : 'hover:bg-[#f6f7f4]'}>
                  <td className="px-3 py-2.5"><input type="checkbox" checked={sel.has(d.id)} onChange={() => sel.toggle(d.id)} aria-label={`Seleziona ${d.title}`} className="w-4 h-4 accent-[#2067b0]" /></td>
                  <td className="px-3 py-2.5 tabular-nums text-ink-2">{d.number ?? ''}</td>
                  <td className="px-3 py-2.5">
                    <button onClick={() => onOpenDeal(d)} className="font-semibold text-link text-left hover:underline">{d.title}</button>
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">{companyById.get(d.companyId ?? '')?.name ?? '—'}</td>
                  <td className="px-3 py-2.5 text-ink-2">{clientById.get(d.clientId)?.name ?? '—'}</td>
                  <td className="px-3 py-2.5">{(() => { const o = employees.find(e => e.id === d.ownerId); return o ? <span className="inline-flex items-center gap-2"><Avatar name={o.name} size={22} />{o.name}</span> : <span className="text-muted">—</span>; })()}</td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: stage?.color }} aria-hidden />
                      {stage?.name ?? '—'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatEuro(d.amount)}</td>
                  <td className="px-3 py-2.5">
                    <span className={`text-sm font-bold px-2 py-0.5 rounded ${OUTCOME_STYLE[d.outcome]}`}>{OUTCOME_LABELS[d.outcome]}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    {next ? (
                      <button onClick={() => onOpenDeal(d, true)} className={`text-sm px-2 py-0.5 rounded font-semibold whitespace-nowrap ${DUE_STYLE[dueStatus(next, now)]}`}>
                        {ACTIVITY_LABELS[next.type]}, {formatDue(next.due, now)}
                      </button>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-ink-2 whitespace-nowrap">{new Date(d.createdAt).toLocaleDateString('it-IT')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessun affare da mostrare con questi filtri.</p>}
      </div>
    </main>
  );
}
