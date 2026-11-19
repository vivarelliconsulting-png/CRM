import { useState } from 'react';
import { Check } from 'lucide-react';
import { ACTIVITY_LABELS, dueStatus, formatDue, type Activity, type Client, type Deal, type Employee } from '../logic.ts';
import { DUE_STYLE, panel, Avatar } from '../ui.tsx';

interface Props {
  deals: Deal[];
  activities: Activity[];
  clientById: Map<string, Client>;
  employeeById: Map<string, Employee>;
  now: Date;
  onOpenDeal: (deal: Deal, focusActivity?: boolean) => void;
  onComplete: (activityId: string) => void;
}

/** The "Attività" view of Bitrix24 deals: every activity of the shown deals, earliest first. */
export function DealActivities({ deals, activities, clientById, employeeById, now, onOpenDeal, onComplete }: Props) {
  const [showDone, setShowDone] = useState(false);
  const dealById = new Map(deals.map(d => [d.id, d]));
  const rows = activities
    .filter(a => dealById.has(a.dealId) && (showDone || !a.done))
    .sort((x, y) => x.due.localeCompare(y.due));

  return (
    <main className="flex-1 px-4 sm:px-6 pb-6">
      <label className="mb-2 flex items-center gap-2 text-white">
        <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} className="w-5 h-5 accent-[#2fc6f6]" />
        Mostra anche le attività fatte
      </label>
      <div className={`${panel} overflow-x-auto`}>
        <table className="w-full min-w-[900px] text-left">
          <thead className="border-b border-line bg-[#f6f7f4] text-ink-2">
            <tr>
              {['Scadenza', 'Attività', 'Nota', 'Affare', 'Contatto', 'Responsabile', ''].map(h => (
                <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(a => {
              const d = dealById.get(a.dealId)!;
              const owner = employeeById.get(d.ownerId);
              return (
                <tr key={a.id} className="hover:bg-[#f6f7f4]">
                  <td className="px-3 py-2.5">
                    <span className={`text-sm px-2 py-0.5 rounded font-semibold whitespace-nowrap ${DUE_STYLE[dueStatus(a, now)]}`}>{formatDue(a.due, now)}</span>
                  </td>
                  <td className="px-3 py-2.5">{ACTIVITY_LABELS[a.type]}</td>
                  <td className="px-3 py-2.5 text-ink-2 max-w-72 truncate">{a.note || '—'}</td>
                  <td className="px-3 py-2.5">
                    <button onClick={() => onOpenDeal(d, true)} className="font-semibold text-link text-left hover:underline">{d.title}</button>
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">{clientById.get(d.clientId)?.name ?? '—'}</td>
                  <td className="px-3 py-2.5">{owner ? <span className="inline-flex items-center gap-2"><Avatar name={owner.name} size={22} />{owner.name}</span> : <span className="text-muted">—</span>}</td>
                  <td className="px-3 py-2.5 text-right">
                    {!a.done && (
                      <button onClick={() => onComplete(a.id)} className="h-8 px-2 rounded text-go font-semibold hover:bg-paper inline-flex items-center gap-1" aria-label={`Segna come fatta: ${ACTIVITY_LABELS[a.type]}, ${d.title}`}>
                        <Check className="w-4 h-4" aria-hidden /> Fatta
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="px-4 py-8 text-center text-muted">Nessuna attività da mostrare con questi filtri.</p>}
      </div>
    </main>
  );
}
