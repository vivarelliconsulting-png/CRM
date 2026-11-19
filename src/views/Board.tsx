import { useState } from 'react';
import { Plus, Phone, Mail, MessageCircle } from 'lucide-react';
import { ACTIVITY_LABELS, chatNumber, insertStageAfter, newId, formatEuro, stageTotals, dueStatus, relativeTime, formatDue, type Activity, type Client, type Deal, type Employee, type Stage } from '../logic.ts';
import type { Company } from '../crm.ts';
import { DUE_STYLE, Avatar, Modal, field, ghostBtn } from '../ui.tsx';
import { useConfig } from '../config.tsx';
import { formatCustom } from '../billing.ts';
import type { DealsProps } from './Deals.tsx';
import { SWATCHES } from '../StagesDialog.tsx';

interface Props extends DealsProps {
  pipelineId: string;
  stages: Stage[];
  clientById: Map<string, Client>;
  companyById: Map<string, Company>;
  employeeById: Map<string, Employee>;
  nextByDeal: Map<string, Activity | undefined>;
  filtered: boolean;
  cardFields: string[]; // extra fields shown on cards: dealType, source, closeDate or a custom field id
}

export function Board({ pipelineId, deals, stages, now, clientById, companyById, employeeById, nextByDeal, filtered, cardFields, activities, canConfigure, onOpenDeal, onOpenClient, onOpenCompany, onQuickAdd, onMove, onClose, onUpdateStages }: Props) {
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [losing, setLosing] = useState<Deal | null>(null); // dropped on «Affare perso», waiting for the reason
  const { lists, fields } = useConfig();
  const extraFields = (deal: Deal) =>
    cardFields
      .map(key => {
        if (key === 'dealType') return ['Tipo', deal.dealType];
        if (key === 'source') return ['Origine', deal.source];
        if (key === 'closeDate') return ['Chiusura', deal.closeDate && new Date(`${deal.closeDate}T12:00`).toLocaleDateString('it-IT')];
        const f = fields.find(x => x.id === key);
        return f ? [f.label, formatCustom(f, deal.custom?.[f.id])] : ['', ''];
      })
      .filter(([, v]) => v);
  const [quickAdd, setQuickAdd] = useState<string | null>(null);
  const totals = stageTotals(deals, stages);
  const openActs = new Map<string, number>();
  for (const a of activities) if (!a.done) openActs.set(a.dealId, (openActs.get(a.dealId) ?? 0) + 1);

  const renameStage = (stage: Stage) => {
    const name = prompt('Nome della fase', stage.name)?.trim();
    if (name && name !== stage.name) onUpdateStages(pipelineId, stages.map(s => (s.id === stage.id ? { ...s, name } : s)));
  };
  const addStageAfter = (stage: Stage) => {
    const name = prompt(`Nome della nuova fase dopo «${stage.name}»`)?.trim();
    if (name) onUpdateStages(pipelineId, insertStageAfter(stages, stage.id, { id: newId(), name, color: SWATCHES.find(c => c !== '#ff5752' && !stages.some(s => s.color === c)) ?? SWATCHES[0] }));
  };

  const submitQuickAdd = (e: React.FormEvent<HTMLFormElement>, stageId: string) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const title = String(f.get('title')).trim();
    if (!title) return;
    onQuickAdd(pipelineId, stageId, title, Math.max(0, Number(f.get('amount')) || 0));
    setQuickAdd(null);
  };

  return (
    <main className="flex-1 flex overflow-x-auto px-4 sm:px-6 pb-6 snap-x scroll-px-4 sm:scroll-px-6">
      {stages.map((stage, i) => {
        const { count, sum } = totals[stage.id];
        const cards = deals.filter((d: Deal) => d.stageId === stage.id);
        return (
          <section
            key={stage.id}
            aria-label={`${stage.name}, ${count} affari`}
            onDragOver={e => {
              e.preventDefault();
              setDragOver(stage.id);
            }}
            onDragLeave={() => setDragOver(s => (s === stage.id ? null : s))}
            onDrop={e => {
              e.preventDefault();
              onMove(e.dataTransfer.getData('text/plain'), stage.id);
              setDragOver(null);
            }}
            className={`snap-start shrink-0 w-[min(85vw,290px)] flex flex-col px-1.5 transition-colors ${
              i > 0 ? 'border-l border-dashed border-white/25' : ''
            } ${dragOver === stage.id ? 'bg-white/10' : ''}`}
          >
            <h2 className="stage-head h-9 pl-3 pr-5 flex items-center gap-1.5 font-semibold" style={{ background: stage.color }}>
              {canConfigure ? (
                <button onClick={() => renameStage(stage)} title="Rinomina fase" className="truncate hover:underline">{stage.name}</button>
              ) : (
                <span className="truncate">{stage.name}</span>
              )}
              <span className="font-normal opacity-80">{count}</span>
              {canConfigure && (
                <button onClick={() => addStageAfter(stage)} aria-label={`Aggiungi fase dopo ${stage.name}`} title="Aggiungi fase dopo" className="ml-auto -mr-2 p-1 rounded hover:bg-black/10">
                  <Plus className="w-4 h-4" aria-hidden />
                </button>
              )}
            </h2>
            <p className="glass self-center mt-3 px-3 py-0.5 rounded text-xl tabular-nums">{formatEuro(sum)}</p>

            {quickAdd === stage.id ? (
              <form onSubmit={e => submitQuickAdd(e, stage.id)} className="my-3 p-2.5 rounded bg-surface space-y-2">
                <input name="title" autoFocus required placeholder="Titolo affare" aria-label="Titolo affare" className="w-full h-9 px-2 rounded border border-line"
                  onKeyDown={e => e.key === 'Escape' && setQuickAdd(null)} />
                <input name="amount" type="number" min="0" step="1" placeholder="Importo €" aria-label="Importo in euro" className="w-full h-9 px-2 rounded border border-line" />
                <div className="flex gap-2">
                  <button className="h-9 px-3 rounded bg-go text-white font-semibold">Aggiungi</button>
                  <button type="button" onClick={() => setQuickAdd(null)} className="h-9 px-3 rounded text-ink-2 hover:bg-paper">Annulla</button>
                </div>
              </form>
            ) : (
              <button
                onClick={() => setQuickAdd(stage.id)}
                aria-label={`Affare rapido in ${stage.name}`}
                className="glass glass-hover my-3 h-9 rounded flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" aria-hidden /> Affare rapido
              </button>
            )}

            <ul className="flex flex-col gap-2 min-h-24">
              {cards.map(deal => {
                const client = clientById.get(deal.clientId);
                const next = nextByDeal.get(deal.id);
                const status = next ? dueStatus(next, now) : null;
                const owner = employeeById.get(deal.ownerId);
                return (
                  <li
                    key={deal.id}
                    draggable
                    onDragStart={e => {
                      e.dataTransfer.setData('text/plain', deal.id);
                      setDragging(true);
                    }}
                    onDragEnd={() => {
                      setDragging(false);
                      setDragOver(null);
                    }}
                    className="rounded bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.15)] hover:shadow-[0_3px_10px_rgb(0_0_0/0.25)] cursor-grab active:cursor-grabbing flex"
                  >
                    <div className="flex-1 min-w-0 px-3.5 pt-3 pb-2.5">
                      <div className="flex items-start gap-2">
                        <button onClick={() => onOpenDeal(deal)} className="block text-left text-ink hover:underline">{deal.title}</button>
                        {(openActs.get(deal.id) ?? 0) > 0 && (
                          <span className="ml-auto shrink-0 min-w-5 h-5 px-1 rounded-full bg-[#ff5752] text-white text-xs flex items-center justify-center" title="Attività da fare">
                            {openActs.get(deal.id)}
                          </span>
                        )}
                      </div>
                      <span className="block mt-1 text-ink tabular-nums">{formatEuro(deal.amount)}</span>
                      {companyById.get(deal.companyId ?? '') && (
                        <button onClick={() => onOpenCompany(companyById.get(deal.companyId ?? '')!)} className="block mt-1 text-link text-left hover:underline">{companyById.get(deal.companyId ?? '')!.name}</button>
                      )}
                      {client && (
                        <button onClick={() => onOpenClient(client)} className={`block text-left hover:underline ${deal.companyId ? 'text-ink-2 text-sm' : 'mt-1 text-link'}`}>{client.name}</button>
                      )}
                      {extraFields(deal).map(([label, value]) => (
                        <span key={label} className="block text-sm text-ink-2">{label}: {value}</span>
                      ))}
                      <span className="block text-sm text-muted">{relativeTime(deal.createdAt, now.getTime())}</span>
                      <div className="mt-3 text-sm flex items-center gap-2">
                        {next ? (
                          <button onClick={() => onOpenDeal(deal, true)} className={`px-2 py-0.5 rounded font-semibold whitespace-nowrap ${DUE_STYLE[status!]}`}>
                            {ACTIVITY_LABELS[next.type]}, {formatDue(next.due, now)}
                          </button>
                        ) : (
                          <button onClick={() => onOpenDeal(deal, true)} className="text-muted hover:text-ink">+ Attività</button>
                        )}
                        {owner && <span className="ml-auto"><Avatar name={owner.name} size={26} /></span>}
                      </div>
                    </div>
                    {(client?.phone || client?.email) && (
                      <div className="flex flex-col gap-1 pt-2.5 pr-2">
                        {client.phone && (
                          <a href={`tel:${client.phone}`} className="p-1 text-[#2fc6f6] hover:text-link" aria-label={`Chiama ${client.name}`}>
                            <Phone className="w-[18px] h-[18px]" />
                          </a>
                        )}
                        {client.phone && chatNumber(client.phone) && (
                          <a href={`https://wa.me/${chatNumber(client.phone)}`} target="_blank" rel="noreferrer" className="p-1 text-[#2fc6f6] hover:text-link" aria-label={`WhatsApp a ${client.name}`}>
                            <MessageCircle className="w-[18px] h-[18px]" />
                          </a>
                        )}
                        {client.email && (
                          <a href={`mailto:${client.email}`} className="p-1 text-[#2fc6f6] hover:text-link" aria-label={`Scrivi a ${client.name}`}>
                            <Mail className="w-[18px] h-[18px]" />
                          </a>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
              {cards.length === 0 && (
                <li className="text-sm text-white/75 px-1 py-3 text-center">{filtered ? 'Nessun affare corrisponde.' : 'Trascina qui un affare'}</li>
              )}
            </ul>
          </section>
        );
      })}
      {dragging && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex h-20 text-white font-semibold text-lg" aria-hidden>
          {([['vinto', 'Affare vinto', 'bg-go'], ['perso', 'Affare perso', 'bg-late']] as const).map(([outcome, label, bg]) => (
            <div
              key={outcome}
              onDragOver={e => {
                e.preventDefault();
                setDragOver(outcome);
              }}
              onDragLeave={() => setDragOver(s => (s === outcome ? null : s))}
              onDrop={e => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain');
                if (outcome === 'vinto') onClose(id, outcome);
                else setLosing(deals.find(d => d.id === id) ?? null);
                setDragging(false);
                setDragOver(null);
              }}
              className={`flex-1 flex items-center justify-center ${bg} ${dragOver === outcome ? 'opacity-100' : 'opacity-80'}`}
            >
              {label}
            </div>
          ))}
        </div>
      )}
      {losing && (
        <Modal title={`Affare perso: ${losing.title}`} onClose={() => setLosing(null)}>
          <form
            onSubmit={e => {
              e.preventDefault();
              onClose(losing.id, 'perso', String(new FormData(e.currentTarget).get('reason')));
              setLosing(null);
            }}
            className="space-y-4"
          >
            <label className="block">
              <span className="text-sm text-ink-2">Motivo della perdita</span>
              <select name="reason" required autoFocus defaultValue="" className={field}>
                <option value="" disabled>Scegli…</option>
                {lists.lostReason.map(r => <option key={r}>{r}</option>)}
              </select>
            </label>
            <div className="flex gap-2">
              <button className="h-10 px-4 rounded bg-late text-white font-semibold">Segna come perso</button>
              <button type="button" onClick={() => setLosing(null)} className={ghostBtn}>Annulla</button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  );
}
