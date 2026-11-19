import { useEffect, useMemo, useState } from 'react';
import { Plus, Settings, SlidersHorizontal, Zap } from 'lucide-react';
import { useConfig } from '../config.tsx';
import { dueStatus, nextActivity, formatEuro, load, save, type Activity, type Client, type Deal, type Outcome, type Employee, type Stage } from '../logic.ts';
import { pipelineOf, type Company, type Pipeline } from '../crm.ts';
import { downloadCsv, ExportButton, ImportButton } from '../Bulk.tsx';
import { DEAL_FIELDS } from '../csvFields.ts';
import { primaryBtn, glassBtn, pageHeader, pageTitle, GlassSearch } from '../ui.tsx';
import { Board } from './Board.tsx';
import { DealList } from './DealList.tsx';
import { DealActivities } from './DealActivities.tsx';
import { CalendarView } from './CalendarView.tsx';
import { Forecast } from './Forecast.tsx';

export interface DealsProps {
  deals: Deal[];
  clients: Client[];
  companies: Company[];
  employees: Employee[];
  meId: string;
  onSetMe: () => void;
  activities: Activity[];
  pipelines: Pipeline[];
  now: Date;
  onOpenDeal: (deal: Deal, focusActivity?: boolean) => void;
  onOpenClient: (client: Client) => void;
  onOpenCompany: (company: Company) => void;
  onNewDeal: (pipelineId: string, stageId: string) => void;
  onQuickAdd: (pipelineId: string, stageId: string, title: string, amount: number) => void;
  onMove: (dealId: string, stageId: string) => void;
  onClose: (dealId: string, outcome: 'vinto' | 'perso', lostReason?: string) => void; // dropped on the kanban's close zones
  onEditStages: (pipelineId: string) => void;
  onUpdateStages: (pipelineId: string, stages: Stage[]) => void; // rename/add from the kanban header
  onImport: (rows: Record<string, string>[], pipelineId: string) => number;
  onEditRules: () => void;
  canConfigure: boolean; // pipelines and rules are for administrators
  onBulkUpdate: (ids: string[], patch: Partial<Deal>) => void;
  onBulkDelete: (ids: string[]) => void;
  onCompleteActivity: (activityId: string) => void;
}

export function Deals(props: DealsProps) {
  const { deals, clients, companies, employees, meId, onSetMe, activities, pipelines, now, onNewDeal, onEditStages, onEditRules } = props;
  const [pipelineId, setPipelineId] = useState(() => load('affari.pipeline', pipelines[0]?.id ?? ''));
  const pipeline = pipelines.find(p => p.id === pipelineId) ?? pipelines[0];
  useEffect(() => save('affari.pipeline', pipeline?.id), [pipeline?.id]);
  const stages = pipeline?.stages ?? [];
  const [mine, setMine] = useState(false);
  const { fields } = useConfig();
  const [cardFields, setCardFields] = useState<string[]>(() => load('affari.campiScheda', []));
  useEffect(() => save('affari.campiScheda', cardFields), [cardFields]);
  const cardFieldOptions = [['dealType', 'Tipo affare'], ['source', 'Origine'], ['closeDate', 'Chiusura prevista'], ...fields.filter(f => f.entity === 'deal').map(f => [f.id, f.label])];
  const [mode, setMode] = useState<'kanban' | 'elenco' | 'attivita' | 'calendario' | 'previsione'>('kanban');
  const [query, setQuery] = useState('');
  const [dueFilter, setDueFilter] = useState<'overdue' | 'today' | 'planned' | 'none' | null>(null);
  const [outcome, setOutcome] = useState<Outcome | 'tutti'>('aperto');

  const clientById = useMemo(() => new Map(clients.map(c => [c.id, c])), [clients]);
  const companyById = useMemo(() => new Map(companies.map(c => [c.id, c])), [companies]);
  const employeeById = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);
  const nextByDeal = useMemo(() => new Map(deals.map(d => [d.id, nextActivity(activities, d.id)])), [deals, activities]);
  const statusOf = (id: string) => {
    const a = nextByDeal.get(id);
    return a ? dueStatus(a, now) : 'none'; // 'none': nothing planned, the deal is being neglected
  };

  const q = query.trim().toLowerCase();
  // The kanban is the open pipeline; the list can also show closed deals.
  const shownOutcome = mode === 'kanban' || mode === 'previsione' ? 'aperto' : outcome; // a forecast is about open deals
  const inPipeline = deals.filter(d => pipelineOf(d) === pipeline?.id);
  const visible = inPipeline.filter(d => {
    const c = clientById.get(d.clientId);
    const co = companyById.get(d.companyId ?? '');
    return (
      (shownOutcome === 'tutti' || d.outcome === shownOutcome) &&
      (!mine || d.ownerId === meId) &&
      (!q || [d.title, c?.name, co?.name].some(v => v?.toLowerCase().includes(q))) &&
      (!dueFilter || statusOf(d.id) === dueFilter || (dueFilter === 'planned' && ['today', 'future'].includes(statusOf(d.id))))
    );
  });
  const openDeals = inPipeline.filter(d => d.outcome === 'aperto');
  const lateCount = openDeals.filter(d => statusOf(d.id) === 'overdue').length;
  const todayCount = openDeals.filter(d => statusOf(d.id) === 'today').length;
  // Bitrix "Pianificato": open deals whose next activity is still ahead (today or later).
  const plannedCount = openDeals.filter(d => ['today', 'future'].includes(statusOf(d.id))).length;
  const idleCount = openDeals.filter(d => statusOf(d.id) === 'none').length;
  const total = visible.reduce((s, d) => s + d.amount, 0);

  const exportDeals = (list: Deal[]) =>
    downloadCsv('affari.csv', [
      ['Affare', 'Importo', 'Fase', 'Stato', 'Azienda', 'Contatto', 'Responsabile', 'Tipo affare', 'Origine', 'Data di inizio', 'Chiusura prevista', 'Creato'],
      ...list.map(d => [
        d.title, d.amount, stages.find(s => s.id === d.stageId)?.name ?? '', d.outcome, companyById.get(d.companyId ?? '')?.name ?? '',
        clientById.get(d.clientId)?.name ?? '', employeeById.get(d.ownerId)?.name ?? '', d.dealType ?? '', d.source ?? '',
        d.startDate ?? '', d.closeDate ?? '', new Date(d.createdAt).toLocaleDateString('it-IT'),
      ]),
    ]);

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Affari</h1>
        <button onClick={() => onNewDeal(pipeline.id, stages[0]?.id)} className={primaryBtn}>
          <Plus className="w-4 h-4" aria-hidden /> Crea
        </button>
        {pipelines.length > 1 ? (
          <select aria-label="Pipeline" value={pipeline?.id} onChange={e => setPipelineId(e.target.value)} className="glass h-10 px-2 rounded font-semibold [&>option]:text-ink">
            {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        ) : (
          <span className="glass h-10 px-3 rounded font-semibold flex items-center">{pipeline?.name}</span>
        )}
        <GlassSearch value={query} onChange={setQuery} placeholder="Cerca per titolo, azienda o contatto" label="Cerca affari" />
        <p className="ml-auto">
          Totale <strong className="text-lg tabular-nums">{formatEuro(total)}</strong>
        </p>
      </header>

      <div className="px-4 sm:px-6 pb-4 flex flex-wrap items-center gap-2 text-white">
        <div className="glass flex rounded p-0.5" role="group" aria-label="Vista">
          {([['kanban', 'Kanban'], ['elenco', 'Elenco'], ['attivita', 'Attività'], ['calendario', 'Calendario'], ['previsione', 'Previsione']] as const).map(([key, label]) => (
            <button key={key} onClick={() => setMode(key)} aria-pressed={mode === key} className={`h-8 px-3 rounded font-semibold ${mode === key ? 'glass-on' : 'hover:bg-white/10'}`}>
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={() => (meId ? setMine(m => !m) : onSetMe())}
          aria-pressed={mine}
          className={`glass h-9 px-3 rounded font-semibold ${mine ? 'glass-on' : 'glass-hover'}`}
        >
          Miei
        </button>
        <div className="glass flex rounded p-0.5" role="group" aria-label="Filtra per scadenza">
          {([['overdue', 'In ritardo', lateCount], ['today', 'Oggi', todayCount], ['planned', 'Pianificato', plannedCount], ['none', 'Senza attività', idleCount]] as const).map(([key, label, count]) => (
            <button
              key={key}
              onClick={() => setDueFilter(f => (f === key ? null : key))}
              aria-pressed={dueFilter === key}
              className={`h-8 px-3 rounded font-semibold flex items-center gap-1.5 ${dueFilter === key ? 'glass-on' : 'hover:bg-white/10'}`}
            >
              <span className={`min-w-5 h-5 px-1 rounded-full text-xs flex items-center justify-center ${count ? (key === 'overdue' ? 'bg-[#ff5752] text-white' : key === 'today' ? 'bg-[#ffd35c] text-on-stage' : 'bg-white text-on-stage') : 'bg-white/25'}`}>
                {count}
              </span>
              {label}
            </button>
          ))}
        </div>

        {mode !== 'kanban' && mode !== 'previsione' && (
          <select aria-label="Stato degli affari" value={outcome} onChange={e => setOutcome(e.target.value as Outcome | 'tutti')} className="glass h-9 px-2 rounded font-semibold [&>option]:text-ink">
            <option value="aperto">Aperti</option>
            <option value="vinto">Vinti</option>
            <option value="perso">Persi</option>
            <option value="tutti">Tutti</option>
          </select>
        )}

        <div className="ml-auto flex flex-wrap gap-2">
          {mode === 'kanban' && (
            <details className="relative">
              <summary className={`${glassBtn} h-9 list-none cursor-pointer`} title="Campi mostrati sulle schede">
                <Settings className="w-4 h-4" aria-hidden /> Campi scheda
              </summary>
              <fieldset className="absolute right-0 z-30 mt-1 w-60 p-3 rounded bg-surface text-ink shadow-lg space-y-2">
                <legend className="sr-only">Campi mostrati sulle schede</legend>
                {cardFieldOptions.map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={cardFields.includes(key)}
                      onChange={e => setCardFields(list => (e.target.checked ? [...list, key] : list.filter(k => k !== key)))}
                      className="w-4 h-4 accent-[#2067b0]"
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            </details>
          )}
          {mode === 'elenco' && <ExportButton onClick={() => exportDeals(visible)} />}
          <ImportButton what="affari" fields={DEAL_FIELDS} onImport={rows => props.onImport(rows, pipeline.id)} />
          {props.canConfigure && (
            <>
              <button onClick={onEditRules} className={`${glassBtn} h-9`}>
                <Zap className="w-4 h-4" aria-hidden /> Regole di automazione
              </button>
              <button onClick={() => onEditStages(pipeline.id)} className={`${glassBtn} h-9`}>
                <SlidersHorizontal className="w-4 h-4" aria-hidden /> Pipeline e fasi
              </button>
            </>
          )}
        </div>
      </div>

      {mode === 'previsione' ? (
        <Forecast
          deals={visible}
          won={inPipeline.filter(d => d.outcome === 'vinto' && (!mine || d.ownerId === meId))}
          stages={stages}
          now={now}
          clientById={clientById}
          companyById={companyById}
          employeeById={employeeById}
          onOpenDeal={props.onOpenDeal}
          onSetCloseDate={(id, closeDate) => props.onBulkUpdate([id], { closeDate })}
        />
      ) : mode === 'attivita' ? (
        <DealActivities deals={visible} activities={activities} clientById={clientById} employeeById={employeeById} now={now} onOpenDeal={props.onOpenDeal} onComplete={props.onCompleteActivity} />
      ) : mode === 'calendario' ? (
        <CalendarView
          embedded
          activities={activities}
          deals={visible}
          tasks={[]}
          projects={[]}
          invoices={[]}
          now={now}
          onOpenDeal={props.onOpenDeal}
          onOpenTask={() => {}}
          onOpenProject={() => {}}
          onOpenInvoice={() => {}}
        />
      ) : mode === 'kanban' ? (
        <Board
          {...props}
          pipelineId={pipeline.id}
          stages={stages}
          deals={visible}
          clientById={clientById}
          companyById={companyById}
          employeeById={employeeById}
          nextByDeal={nextByDeal}
          filtered={Boolean(q || dueFilter || mine)}
          cardFields={cardFields}
        />
      ) : (
        <DealList
          deals={visible}
          stages={stages}
          clientById={clientById}
          companyById={companyById}
          employees={employees}
          nextByDeal={nextByDeal}
          now={now}
          onOpenDeal={props.onOpenDeal}
          onBulkUpdate={props.onBulkUpdate}
          onBulkDelete={props.onBulkDelete}
          onExport={exportDeals}
        />
      )}
    </>
  );
}
