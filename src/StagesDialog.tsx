import { useState } from 'react';
import { ArrowUp, ArrowDown, Trash2, Plus } from 'lucide-react';
import { newId, removeStage, type Deal, type Stage } from './logic.ts';
import { Modal, field, primaryBtn, ghostBtn } from './ui.tsx';

export const SWATCHES = ['#39a8ef', '#2fc6f6', '#55d0e0', '#47e4c2', '#ffa900', '#ff5752', '#f7a0c0', '#a97dfa'];

interface Props {
  name: string;
  stages: Stage[];
  deals: Deal[]; // only this pipeline's deals
  onSave: (stages: Stage[], deals: Deal[], name: string) => void;
  onNewPipeline: () => void;
  onDeletePipeline?: () => void; // missing when this pipeline cannot be deleted
  onClose: () => void;
}

export function StagesDialog({ name: initialName, stages, deals, onSave, onNewPipeline, onDeletePipeline, onClose }: Props) {
  const [draft, setDraft] = useState({ stages, deals });
  const [name, setName] = useState(initialName);
  const count = (id: string) => draft.deals.filter(d => d.stageId === id).length;

  const update = (id: string, patch: Partial<Stage>) =>
    setDraft(d => ({ ...d, stages: d.stages.map(s => (s.id === id ? { ...s, ...patch } : s)) }));

  const move = (i: number, dir: -1 | 1) =>
    setDraft(d => {
      const list = [...d.stages];
      [list[i], list[i + dir]] = [list[i + dir], list[i]];
      return { ...d, stages: list };
    });

  const remove = (s: Stage, i: number) => {
    const n = count(s.id);
    const target = draft.stages[i === 0 ? 1 : i - 1]?.name;
    if (n && !confirm(`"${s.name}" ha ${n} affari: verranno spostati in "${target}". Continuare?`)) return;
    setDraft(d => removeStage(d.stages, d.deals, s.id));
  };

  return (
    <Modal title="Pipeline e fasi" onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          onSave(draft.stages.map(s => ({ ...s, name: s.name.trim() || 'Senza nome' })), draft.deals, name.trim() || 'Pipeline');
        }}
        className="space-y-4"
      >
        <label className="block">
          <span className="text-sm text-ink-2">Nome della pipeline</span>
          <input required value={name} onChange={e => setName(e.target.value)} className={field} />
        </label>
        <p className="text-ink-2">L'ordine delle fasi è l'ordine delle colonne nella kanban.</p>
        <ol className="space-y-3">
          {draft.stages.map((s, i) => (
            <li key={s.id} className="p-3 rounded-md border border-line" style={{ borderLeft: `6px solid ${s.color}` }}>
              <div className="flex items-center gap-2">
                <input aria-label={`Nome fase ${i + 1}`} value={s.name} onChange={e => update(s.id, { name: e.target.value })} className={field} />
                <span className="text-sm text-muted whitespace-nowrap">{count(s.id)} affari</span>
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="p-2 rounded hover:bg-paper disabled:opacity-30" aria-label={`Sposta ${s.name} prima`}>
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" disabled={i === draft.stages.length - 1} onClick={() => move(i, 1)} className="p-2 rounded hover:bg-paper disabled:opacity-30" aria-label={`Sposta ${s.name} dopo`}>
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button type="button" disabled={draft.stages.length < 2} onClick={() => remove(s, i)} className="p-2 rounded text-late hover:bg-[#f7e3df] disabled:opacity-30" aria-label={`Elimina fase ${s.name}`}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <fieldset className="mt-2 flex flex-wrap gap-1.5">
                <legend className="sr-only">Colore di {s.name}</legend>
                {SWATCHES.map(c => (
                  <label key={c} className="cursor-pointer">
                    <input type="radio" name={`color-${s.id}`} value={c} checked={s.color === c} onChange={() => update(s.id, { color: c })} className="peer sr-only" />
                    <span
                      className="block w-7 h-7 rounded-full border-2 border-transparent peer-checked:border-ink peer-focus-visible:outline-2 peer-focus-visible:outline-ink"
                      style={{ background: c, boxShadow: 'inset 0 0 0 2px #fff' }}
                      title={c}
                    />
                  </label>
                ))}
              </fieldset>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() =>
            setDraft(d => ({ ...d, stages: [...d.stages, { id: newId(), name: 'Nuova fase', color: SWATCHES[d.stages.length % SWATCHES.length] }] }))
          }
          className="h-10 w-full rounded-md border border-dashed border-line text-ink-2 hover:border-ink-2 flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" aria-hidden /> Aggiungi fase
        </button>
        <div className="flex gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>Salva</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
          <button type="button" onClick={onNewPipeline} className="ml-auto h-10 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
            <Plus className="w-4 h-4" aria-hidden /> Nuova pipeline
          </button>
          {onDeletePipeline && (
            <button
              type="button"
              disabled={deals.length > 0}
              title={deals.length ? 'Sposta o elimina prima gli affari di questa pipeline' : undefined}
              onClick={() => confirm(`Eliminare la pipeline «${initialName}»?`) && onDeletePipeline()}
              className="h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5 disabled:text-muted disabled:hover:bg-transparent"
            >
              <Trash2 className="w-4 h-4" aria-hidden /> Elimina pipeline
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
