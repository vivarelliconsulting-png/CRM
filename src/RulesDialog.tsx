import { useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { ACTIVITY_LABELS, WON_TRIGGER, newId, type ActivityType, type Rule, type Stage } from './logic.ts';
import { Modal, primaryBtn, ghostBtn } from './ui.tsx';

interface Props {
  rules: Rule[];
  stages: Stage[];
  onSave: (rules: Rule[]) => void;
  onClose: () => void;
}

const cell = 'h-9 px-2 rounded border border-line bg-surface min-w-0';

export function RulesDialog({ rules, stages, onSave, onClose }: Props) {
  const [draft, setDraft] = useState(rules);
  const update = (id: string, patch: Partial<Rule>) => setDraft(list => list.map(r => (r.id === id ? { ...r, ...patch } : r)));
  const triggers = [...stages.map(s => ({ id: s.id, name: `entra in «${s.name}»` })), { id: WON_TRIGGER, name: 'viene segnato vinto' }];

  return (
    <Modal title="Regole di automazione" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); onSave(draft); }} className="space-y-4">
        <p className="text-ink-2">Quando un affare cambia fase o viene vinto, il CRM fa da solo le cose che ripeti sempre.</p>
        {draft.length === 0 && <p className="text-muted">Nessuna regola. Aggiungine una qui sotto.</p>}
        <ol className="space-y-3">
          {draft.map((r, i) => (
            <li key={r.id} className={`p-3 rounded border border-line space-y-2 ${r.enabled ? '' : 'opacity-60'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-ink-2">Quando un affare</span>
                <select aria-label={`Evento della regola ${i + 1}`} value={r.trigger} onChange={e => update(r.id, { trigger: e.target.value })} className={cell}>
                  {triggers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label={`Azione della regola ${i + 1}`} value={r.action} onChange={e => update(r.id, { action: e.target.value as Rule['action'] })} className={cell}>
                  <option value="activity">crea un'attività</option>
                  <option value="project">crea un progetto collegato</option>
                </select>
                {r.action === 'activity' && (
                  <>
                    <select aria-label={`Tipo di attività della regola ${i + 1}`} value={r.activityType} onChange={e => update(r.id, { activityType: e.target.value as ActivityType })} className={cell}>
                      {Object.entries(ACTIVITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <span className="text-ink-2">fra</span>
                    <input aria-label={`Giorni della regola ${i + 1}`} type="number" min="0" max="365" value={r.days} onChange={e => update(r.id, { days: Math.min(365, Math.max(0, Number(e.target.value) || 0)) })} className={`${cell} w-20`} />
                    <span className="text-ink-2">giorni, alle 9:00</span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={r.action === 'activity' ? `Nota dell'attività, regola ${i + 1}` : `Descrizione del progetto, regola ${i + 1}`}
                  placeholder={r.action === 'activity' ? 'Nota (es. «Sollecitare il pagamento»)' : 'Descrizione del progetto (facoltativa)'}
                  value={r.note}
                  onChange={e => update(r.id, { note: e.target.value })}
                  className={`${cell} flex-1`}
                />
                <label className="flex items-center gap-1.5 text-ink-2">
                  <input type="checkbox" checked={r.enabled} onChange={e => update(r.id, { enabled: e.target.checked })} className="w-5 h-5 accent-[#2067b0]" />
                  Attiva
                </label>
                <button type="button" onClick={() => setDraft(list => list.filter(x => x.id !== r.id))} className="p-2 rounded text-muted hover:text-late" aria-label={`Elimina regola ${i + 1}`}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() =>
            setDraft(list => [...list, { id: newId(), trigger: stages[0]?.id ?? WON_TRIGGER, action: 'activity', activityType: 'chiamata', days: 1, note: '', enabled: true }])
          }
          className="h-10 w-full rounded border border-dashed border-line text-ink-2 hover:border-ink-2 flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" aria-hidden /> Aggiungi regola
        </button>
        <div className="flex gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>Salva regole</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
        </div>
      </form>
    </Modal>
  );
}
