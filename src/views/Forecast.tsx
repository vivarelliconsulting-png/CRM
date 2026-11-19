import { useState, type ReactNode } from 'react';
import { dateKey, dealProbability, forecastColumn, forecastMonths, formatEuro, type Client, type Deal, type Employee, type Stage } from '../logic.ts';
import type { Company } from '../crm.ts';
import { Avatar } from '../ui.tsx';

interface Props {
  deals: Deal[]; // the open deals being shown
  won: Deal[]; // won deals with the same filters, counted in the month they closed
  stages: Stage[];
  now: Date;
  clientById: Map<string, Client>;
  companyById: Map<string, Company>;
  employeeById: Map<string, Employee>;
  onOpenDeal: (deal: Deal) => void;
  onSetCloseDate: (dealId: string, closeDate: string) => void;
}

/** Teamleader's yearly "Previsione delle vendite": the next 12 months as columns; dragging a deal sets its expected close date. */
export function Forecast({ deals, won, stages, now, clientById, companyById, employeeById, onOpenDeal, onSetCloseDate }: Props) {
  const [weighted, setWeighted] = useState(true);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const months = forecastMonths(now);
  const value = (d: Deal) => (weighted ? (d.amount * dealProbability(d, stages)) / 100 : d.amount);
  const monthLabel = (m: string) => new Date(`${m}-01T12:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const wonIn = (m: string) => won.filter(d => d.closedAt && dateKey(new Date(d.closedAt)).slice(0, 7) === m).reduce((s, d) => s + d.amount, 0);
  const late = deals.filter(d => forecastColumn(d, months) === '');

  const card = (d: Deal) => {
    const party = companyById.get(d.companyId ?? '')?.name ?? clientById.get(d.clientId)?.name;
    const owner = employeeById.get(d.ownerId);
    const isLate = d.closeDate && d.closeDate < dateKey(now);
    return (
      <li key={d.id} draggable onDragStart={e => e.dataTransfer.setData('text/plain', d.id)}
        className="rounded bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.15)] hover:shadow-[0_3px_10px_rgb(0_0_0/0.25)] cursor-grab active:cursor-grabbing px-3 py-2.5 text-ink">
        <div className="flex items-start gap-2">
          <button onClick={() => onOpenDeal(d)} className="text-left hover:underline min-w-0">
            {party && <span className="block font-semibold truncate">{party}</span>}
            <span className="block text-sm text-ink-2 line-clamp-2">{d.title}</span>
          </button>
          {owner && <span className="ml-auto shrink-0"><Avatar name={owner.name} size={26} /></span>}
        </div>
        <span className="block mt-1 text-right tabular-nums">{formatEuro(d.amount)}</span>
        <div className="mt-1 flex items-center justify-between text-xs">
          <span className={isLate ? 'px-1.5 rounded bg-[#ffe3e1] text-late' : 'text-muted'}>
            {d.closeDate ? new Date(`${d.closeDate}T12:00`).toLocaleDateString('it-IT') : 'Nessuna data di chiusura'}
          </span>
          <span className="px-1.5 rounded border border-line tabular-nums">{dealProbability(d, stages)}%</span>
        </div>
      </li>
    );
  };

  // A drop sets the expected close to the column's last day; the late column takes no drops (it is where dates are missing or gone).
  const column = (m: string, header: ReactNode, list: Deal[]) => (
    <section key={m} aria-label={m ? monthLabel(m) : 'Data scaduta o mancante'}
      onDragOver={m ? e => { e.preventDefault(); setDragOver(m); } : undefined}
      onDragLeave={() => setDragOver(s => (s === m ? null : s))}
      onDrop={m ? e => { e.preventDefault(); setDragOver(null); onSetCloseDate(e.dataTransfer.getData('text/plain'), dateKey(new Date(+m.slice(0, 4), +m.slice(5), 0))); } : undefined}
      className={`snap-start shrink-0 w-[min(85vw,290px)] flex flex-col rounded-md overflow-hidden bg-[#eef0ec] ${dragOver === m ? 'ring-2 ring-white' : ''}`}>
      {header}
      <ul className="flex-1 flex flex-col gap-2 p-2 min-h-40 max-h-[60vh] overflow-y-auto">
        {list.length ? list.map(card) : <li className="px-3 py-8 text-center text-sm text-muted">Nessun affare aperto. Trascinane uno qui per prevederne la chiusura in questo mese.</li>}
      </ul>
    </section>
  );

  return (
    <main className="flex-1 px-4 sm:px-6 pb-6">
      <div className="mb-3 flex flex-wrap items-center gap-3 text-white">
        <h2 className="text-lg font-semibold">Previsione delle vendite <span className="font-normal opacity-80 capitalize">{monthLabel(months[0])} – {monthLabel(months[11])}</span></h2>
        <label className="ml-auto flex items-center gap-2">
          Calcolo
          <select value={weighted ? 'p' : 't'} onChange={e => setWeighted(e.target.value === 'p')} className="glass h-9 px-2 rounded font-semibold [&>option]:text-ink">
            <option value="p">Ponderato</option>
            <option value="t">Totale</option>
          </select>
        </label>
      </div>
      <div className="flex gap-3 overflow-x-auto snap-x pb-2">
        {column('', (
          <h3 className="px-3 py-3 flex justify-between gap-2 text-sm font-semibold uppercase text-ink-2">
            <span>Data scaduta / mancante ({late.length})</span>
            <span className="tabular-nums">{formatEuro(late.reduce((s, d) => s + value(d), 0))}</span>
          </h3>
        ), late)}
        {months.map(m => {
          const list = deals.filter(d => forecastColumn(d, months) === m);
          const open = list.reduce((s, d) => s + value(d), 0);
          const done = wonIn(m);
          return column(m, (
            <header className="bg-surface text-center px-3 py-3 text-ink">
              <h3 className="capitalize">{monthLabel(m)}</h3>
              <p className="mt-2 text-xl tabular-nums">{formatEuro(done + open)}</p>
              <p className="text-sm text-ink-2">Totale entrate previste</p>
              <p className="mt-1 text-xs text-muted tabular-nums">vinti {formatEuro(done)} + aperti {formatEuro(open)}</p>
            </header>
          ), list);
        })}
      </div>
      <p className="mt-2 text-sm text-white/85">
        Totale entrate previste = affari vinti nel mese + affari aperti con chiusura prevista nel mese ({weighted ? 'ponderati: importo × probabilità di vincita' : 'importo pieno'}).
        Trascina un affare su un mese per spostarne la chiusura prevista.
      </p>
    </main>
  );
}
