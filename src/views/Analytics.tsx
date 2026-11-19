import { useState, type ReactNode } from 'react';
import { panel, pageTitle, Avatar } from '../ui.tsx';
import { closingStats, formatEuro, stageTotals, wonByMonth, type Client, type Deal, type Employee } from '../logic.ts';
import {
  funnel, performance, topClients, periodStart, pipelineOf, PERIOD_LABELS,
  type Company, type Period, type Pipeline, type TimelineEntry,
} from '../crm.ts';

interface Props {
  deals: Deal[];
  pipelines: Pipeline[];
  timeline: TimelineEntry[];
  employees: Employee[];
  companies: Company[];
  clients: Client[];
  monthlyTarget: number;
  onSetTarget: (n: number) => void;
  canSetTarget: boolean;
  now: Date;
}

/** Each chart carries its own data table, so the numbers never depend on reading the bars. */
function Figure({ title, note, table, children }: { title: string; note: string; table: ReactNode; children: ReactNode }) {
  return (
    <figure className={`${panel} p-5`}>
      <figcaption>
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-sm text-ink-2">{note}</p>
      </figcaption>
      <div className="mt-4">{children}</div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-ink-2 font-semibold">Mostra tabella</summary>
        {table}
      </details>
    </figure>
  );
}

const tableCls = 'mt-2 w-full text-left [&_td]:py-1 [&_th]:py-1 [&_th]:font-semibold [&_th]:text-ink-2';

export function Analytics({ deals: allDeals, pipelines, timeline, employees, companies, clients, monthlyTarget, onSetTarget, canSetTarget, now }: Props) {
  const [hoverMonth, setHoverMonth] = useState<string | null>(null);
  const [pipelineId, setPipelineId] = useState(pipelines[0]?.id ?? '');
  const [period, setPeriod] = useState<Period>('anno');
  const pipeline = pipelines.find(p => p.id === pipelineId) ?? pipelines[0];
  const stages = pipeline?.stages ?? [];
  const from = periodStart(period, now);
  const inPipeline = allDeals.filter(d => pipelineOf(d) === pipeline?.id);
  // A deal belongs to the period if it was created or closed in it.
  const deals = inPipeline.filter(d => d.createdAt >= from || (d.closedAt ?? 0) >= from);
  const fun = funnel(deals, timeline, stages);
  const perf = performance(deals, employees);
  const top = topClients(deals, companies, clients);
  const monthStart = periodStart('mese', now);
  const wonThisMonth = allDeals.filter(d => d.outcome === 'vinto' && (d.closedAt ?? 0) >= monthStart).reduce((t, d) => t + d.amount, 0);
  const [targetDraft, setTargetDraft] = useState(String(monthlyTarget || ''));
  const open = deals.filter(d => d.outcome === 'aperto');
  const totals = stageTotals(open, stages);
  const maxStage = Math.max(1, ...stages.map(s => totals[s.id].sum));
  const months = wonByMonth(deals, now);
  const maxMonth = Math.max(1, ...months.map(m => m.sum));
  const peak = months.reduce((a, b) => (b.sum > a.sum ? b : a), months[0]);
  const stats = closingStats(deals);

  const figure = (label: string, value: string, sub: string) => (
    <div className={`${panel} p-5`}>
      <p className="text-ink-2 font-semibold">{label}</p>
      <p className="text-4xl font-semibold tabular-nums mt-1">{value}</p>
      <p className="text-sm text-muted mt-1">{sub}</p>
    </div>
  );

  return (
    <>
      <header className="px-4 sm:px-6 pt-5 pb-4 text-white flex flex-wrap items-center gap-3">
        <h1 className={`${pageTitle} mr-2`}>Analisi</h1>
        {pipelines.length > 1 && (
          <select aria-label="Pipeline" value={pipeline?.id} onChange={e => setPipelineId(e.target.value)} className="glass h-10 px-2 rounded font-semibold [&>option]:text-ink">
            {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <div className="glass flex rounded p-0.5" role="group" aria-label="Periodo">
          {(Object.keys(PERIOD_LABELS) as Period[]).map(p => (
            <button key={p} onClick={() => setPeriod(p)} aria-pressed={period === p} className={`h-8 px-3 rounded font-semibold ${period === p ? 'glass-on' : 'hover:bg-white/10'}`}>
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>
        <p className="ml-auto text-sm text-white/85">{deals.length} affari creati o chiusi nel periodo</p>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6 space-y-4">
        <div className="grid sm:grid-cols-3 gap-4">
          {figure(
            'Tasso di vittoria',
            stats.winRate === null ? '—' : `${Math.round(stats.winRate * 100)}%`,
            stats.winRate === null ? 'Chiudi un affare come vinto o perso per calcolarlo' : `${stats.won} vinti su ${stats.won + stats.lost} chiusi`
          )}
          {figure(
            'Tempo medio di chiusura',
            stats.avgDaysToClose === null ? '—' : `${Math.round(stats.avgDaysToClose)} giorni`,
            'dalla creazione alla vittoria'
          )}
          {figure('Valore medio vinto', stats.avgWonValue === null ? '—' : formatEuro(stats.avgWonValue), 'per affare vinto')}
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <Figure
            title="Valore aperto per fase"
            note={`${open.length} affari aperti, ${formatEuro(open.reduce((s, d) => s + d.amount, 0))} in totale`}
            table={
              <table className={tableCls}>
                <thead><tr><th>Fase</th><th className="text-right">Affari</th><th className="text-right">Valore</th></tr></thead>
                <tbody>
                  {stages.map(s => (
                    <tr key={s.id}><td>{s.name}</td><td className="text-right tabular-nums">{totals[s.id].count}</td><td className="text-right tabular-nums">{formatEuro(totals[s.id].sum)}</td></tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <ul className="space-y-2.5">
              {stages.map(s => {
                const { sum, count } = totals[s.id];
                return (
                  <li key={s.id} className="grid grid-cols-[8rem_1fr] items-center gap-3" title={`${s.name}: ${formatEuro(sum)}, ${count} affari`}>
                    <span className="text-sm text-ink-2 truncate">{s.name}</span>
                    <span className="flex items-center gap-2">
                      {sum > 0 && <span className="h-6 bg-link rounded-r" style={{ width: `${(sum / maxStage) * 75}%` }} />}
                      <span className="text-sm font-semibold tabular-nums whitespace-nowrap">{formatEuro(sum)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Figure>

          <Figure
            title="Vinto per mese"
            note="Ultimi 6 mesi, per data di chiusura"
            table={
              <table className={tableCls}>
                <thead><tr><th>Mese</th><th className="text-right">Affari vinti</th><th className="text-right">Valore</th></tr></thead>
                <tbody>
                  {months.map(m => (
                    <tr key={m.key}><td className="capitalize">{m.label}</td><td className="text-right tabular-nums">{m.count}</td><td className="text-right tabular-nums">{formatEuro(m.sum)}</td></tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <div className="relative h-52 flex items-end gap-2 border-b border-muted pt-8" onMouseLeave={() => setHoverMonth(null)}>
              {months.map(m => {
                const shown = hoverMonth === m.key || (hoverMonth === null && m.key === peak.key && m.sum > 0);
                return (
                  <button
                    key={m.key}
                    type="button"
                    onMouseEnter={() => setHoverMonth(m.key)}
                    onFocus={() => setHoverMonth(m.key)}
                    onBlur={() => setHoverMonth(null)}
                    aria-label={`${m.label}: ${formatEuro(m.sum)}, ${m.count} affari vinti`}
                    className="relative flex-1 h-full flex flex-col justify-end items-center group"
                  >
                    {shown && (
                      <span className="absolute -top-1 -translate-y-full whitespace-nowrap text-sm font-bold tabular-nums bg-surface px-1 rounded">
                        {formatEuro(m.sum)}
                      </span>
                    )}
                    <span
                      className={`w-full max-w-12 rounded-t ${m.key === hoverMonth ? 'bg-[#174f88]' : 'bg-link'}`}
                      style={{ height: m.sum ? `${(m.sum / maxMonth) * 100}%` : 0 }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2 mt-1.5" aria-hidden>
              {months.map(m => (
                <span key={m.key} className="flex-1 text-center text-sm text-ink-2 capitalize">{m.label}</span>
              ))}
            </div>
            {months.every(m => m.sum === 0) && <p className="text-sm text-muted mt-3">Nessun affare vinto negli ultimi 6 mesi.</p>}
          </Figure>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <Figure
            title="Funnel di vendita con conversioni"
            note="Quanti affari sono arrivati almeno fino a ogni fase, e quanti passano da una fase alla successiva"
            table={
              <table className={tableCls}>
                <thead><tr><th>Fase</th><th className="text-right">Arrivati</th><th className="text-right">Conversione</th></tr></thead>
                <tbody>
                  {fun.rows.map(r => (
                    <tr key={r.stage.id}><td>{r.stage.name}</td><td className="text-right tabular-nums">{r.reached}</td><td className="text-right tabular-nums">{r.conversion === null ? '—' : `${Math.round(r.conversion * 100)}%`}</td></tr>
                  ))}
                  <tr><td>Vinti</td><td className="text-right tabular-nums">{fun.won}</td><td className="text-right tabular-nums">{fun.wonRate === null ? '—' : `${Math.round(fun.wonRate * 100)}% del totale`}</td></tr>
                </tbody>
              </table>
            }
          >
            {deals.length === 0 ? (
              <p className="text-muted">Nessun affare nel periodo.</p>
            ) : (
              <ol className="space-y-2">
                {[...fun.rows.map(r => ({ key: r.stage.id, name: r.stage.name, n: r.reached, conv: r.conversion })), { key: 'won', name: 'Vinti', n: fun.won, conv: fun.rows.length && fun.rows[fun.rows.length - 1].reached ? fun.won / fun.rows[fun.rows.length - 1].reached : null }].map(r => (
                  <li key={r.key} className="grid grid-cols-[8rem_1fr_3.5rem] items-center gap-3">
                    <span className="text-sm text-ink-2 truncate">{r.name}</span>
                    <span className="h-6 bg-paper rounded overflow-hidden" title={`${r.name}: ${r.n}`}>
                      <span className={`block h-full rounded-r ${r.key === 'won' ? 'bg-go' : 'bg-link'}`} style={{ width: `${(r.n / Math.max(1, fun.rows[0]?.reached ?? 1)) * 100}%` }} />
                    </span>
                    <span className="text-sm tabular-nums text-right">
                      <strong className="font-semibold">{r.n}</strong>
                      {r.conv !== null && <span className="block text-xs text-muted">{Math.round(r.conv * 100)}%</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Figure>

          <section className={`${panel} p-5`} aria-labelledby="target-title">
            <h2 id="target-title" className="text-lg font-bold">Obiettivo del mese</h2>
            <p className="text-sm text-ink-2">Valore vinto da tutto il team questo mese, in tutte le pipeline</p>
            <p className="mt-4 text-3xl font-semibold tabular-nums">
              {formatEuro(wonThisMonth)}
              {monthlyTarget > 0 && <span className="text-lg text-ink-2 font-normal"> su {formatEuro(monthlyTarget)}</span>}
            </p>
            {monthlyTarget > 0 && (
              <>
                <div className="mt-2 h-3 rounded-full bg-paper overflow-hidden" role="progressbar" aria-label="Avanzamento verso l'obiettivo" aria-valuenow={Math.round((wonThisMonth / monthlyTarget) * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-go rounded-full" style={{ width: `${Math.min(100, (wonThisMonth / monthlyTarget) * 100)}%` }} />
                </div>
                <p className="mt-1 text-sm text-ink-2">{wonThisMonth >= monthlyTarget ? 'Obiettivo raggiunto' : `Mancano ${formatEuro(monthlyTarget - wonThisMonth)}`}</p>
              </>
            )}
            {canSetTarget && <form
              className="mt-4 flex items-end gap-2"
              onSubmit={e => {
                e.preventDefault();
                onSetTarget(Math.max(0, Number(targetDraft) || 0));
              }}
            >
              <label className="block">
                <span className="text-sm text-ink-2">Obiettivo mensile (€)</span>
                <input type="number" min="0" step="100" value={targetDraft} onChange={e => setTargetDraft(e.target.value)} className="w-40 h-10 px-3 rounded border border-line" />
              </label>
              <button className="h-10 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper">Imposta</button>
            </form>}
            {!canSetTarget && !monthlyTarget && <p className="mt-3 text-sm text-muted">L'obiettivo lo imposta un amministratore.</p>}
          </section>
        </div>

        <div className="grid lg:grid-cols-[3fr_2fr] gap-4">
          <section className={`${panel} p-5 overflow-x-auto`} aria-labelledby="perf-title">
            <h2 id="perf-title" className="text-lg font-bold">Prestazioni per responsabile</h2>
            <p className="text-sm text-ink-2">Affari del periodo in questa pipeline</p>
            {perf.length === 0 ? (
              <p className="mt-3 text-muted">Nessun affare nel periodo.</p>
            ) : (
              <table className="mt-3 w-full min-w-[560px] text-left text-sm">
                <thead className="text-ink-2 border-b border-line">
                  <tr><th className="py-1.5 font-semibold">Responsabile</th><th className="py-1.5 font-semibold text-right">Affari</th><th className="py-1.5 font-semibold text-right">Aperti</th><th className="py-1.5 font-semibold text-right">Vinti</th><th className="py-1.5 font-semibold text-right">Persi</th><th className="py-1.5 font-semibold text-right">Conversione</th><th className="py-1.5 font-semibold text-right">Valore vinto</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {perf.map(p => (
                    <tr key={p.ownerId || 'none'}>
                      <td className="py-2"><span className="inline-flex items-center gap-2">{p.ownerId && <Avatar name={p.name} size={22} />}{p.name}</span></td>
                      <td className="py-2 text-right tabular-nums">{p.count}</td>
                      <td className="py-2 text-right tabular-nums">{p.open}</td>
                      <td className="py-2 text-right tabular-nums">{p.won}</td>
                      <td className="py-2 text-right tabular-nums">{p.lost}</td>
                      <td className="py-2 text-right tabular-nums">{p.conversion === null ? '—' : `${Math.round(p.conversion * 100)}%`}</td>
                      <td className="py-2 text-right tabular-nums font-semibold">{formatEuro(p.wonAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className={`${panel} p-5`} aria-labelledby="top-title">
            <h2 id="top-title" className="text-lg font-bold">Clienti top</h2>
            <p className="text-sm text-ink-2">Valore vinto nel periodo</p>
            {top.length === 0 ? (
              <p className="mt-3 text-muted">Nessun affare vinto nel periodo.</p>
            ) : (
              <ol className="mt-3 space-y-2">
                {top.map((c, i) => (
                  <li key={i} className="flex items-baseline gap-2">
                    <span className="w-6 text-right text-sm text-muted tabular-nums">{i + 1}.</span>
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="text-sm text-muted">{c.count} {c.count === 1 ? 'affare' : 'affari'}</span>
                    <span className="font-semibold tabular-nums">{formatEuro(c.amount)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
