import { useState, type Ref } from 'react';
import { Trash2 } from 'lucide-react';
import { ACTIVITY_LABELS, newId, dueStatus, formatDue, dateKey, type Activity, type ActivityType } from './logic.ts';

const STATUS_TEXT = { overdue: 'text-late font-semibold', today: 'text-today font-semibold', future: 'text-ink-2', done: 'text-muted line-through' };
const narrow = 'h-10 px-3 rounded border border-line bg-surface min-w-0';

// Default for a new activity: tomorrow at 9:00, in the datetime-local format.
const tomorrowNine = (now: Date) => {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  return `${dateKey(d)}T09:00`;
};

interface Props {
  acts: Activity[];
  setActs: (update: (list: Activity[]) => Activity[]) => void;
  link: { dealId: string; leadId?: string }; // what a new activity hangs off
  now: Date;
  noteRef?: Ref<HTMLInputElement>;
}

/** The "Cose da fare" list of a deal or a lead: tick, delete, add with a due date. */
export function ActivitiesEditor({ acts, setActs, link, now, noteRef }: Props) {
  const [newAct, setNewAct] = useState({ type: 'chiamata' as ActivityType, due: tomorrowNine(now), note: '' });
  const addActivity = () => {
    if (!newAct.due) return;
    setActs(a => [...a, { id: newId(), ...link, done: false, ...newAct, note: newAct.note.trim() }]);
    setNewAct(n => ({ ...n, note: '' }));
  };

  return (
    <section aria-labelledby="acts-title" className="border-t border-line pt-4">
      <h3 id="acts-title" className="font-semibold text-lg">Cose da fare</h3>
      {acts.length === 0 && <p className="text-muted mt-1">Nessuna attività. Aggiungi una chiamata o un incontro con la sua scadenza.</p>}
      <ul className="mt-2 divide-y divide-line">
        {[...acts].sort((a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due)).map(a => (
          <li key={a.id} className="py-2 flex items-center gap-3">
            <input
              type="checkbox"
              checked={a.done}
              onChange={() => setActs(list => list.map(x => (x.id === a.id ? { ...x, done: !x.done } : x)))}
              aria-label={`Segna come fatta: ${ACTIVITY_LABELS[a.type]} ${a.note}`}
              className="w-5 h-5 accent-[#2067b0]"
            />
            <div className={`flex-1 min-w-0 ${STATUS_TEXT[dueStatus(a, now)]}`}>
              <span>{ACTIVITY_LABELS[a.type]}, {formatDue(a.due, now)}</span>
              {a.note && <span className="block text-sm text-ink-2 font-normal truncate">{a.note}</span>}
            </div>
            <button type="button" onClick={() => setActs(list => list.filter(x => x.id !== a.id))} className="p-1.5 rounded text-muted hover:text-late" aria-label="Elimina attività">
              <Trash2 className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <select aria-label="Tipo di attività" value={newAct.type} onChange={e => setNewAct(n => ({ ...n, type: e.target.value as ActivityType }))} className={`${narrow} flex-1 sm:flex-none`}>
          {Object.entries(ACTIVITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input aria-label="Scadenza" type="datetime-local" value={newAct.due} onChange={e => setNewAct(n => ({ ...n, due: e.target.value }))} className={`${narrow} flex-none w-[13.5rem]`} />
        <input
          ref={noteRef}
          aria-label="Nota"
          placeholder="Nota (facoltativa)"
          value={newAct.note}
          onChange={e => setNewAct(n => ({ ...n, note: e.target.value }))}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addActivity();
            }
          }}
          className={`${narrow} flex-[1_1_12rem]`}
        />
        <button type="button" onClick={addActivity} className="flex-1 sm:flex-none h-10 px-4 rounded border border-line font-semibold text-ink-2 hover:bg-paper">
          Aggiungi attività
        </button>
      </div>
    </section>
  );
}
