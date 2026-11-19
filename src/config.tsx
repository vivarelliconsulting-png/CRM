import { createContext, useContext, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { LISTS } from './crm.ts';
import {
  FIELD_ENTITY_LABELS, FIELD_TYPE_LABELS, LIST_LABELS,
  type CustomField, type CustomValues, type FieldEntity, type FieldType, type Lists,
} from './billing.ts';
import { newId } from './logic.ts';
import { Modal, Field, field, primaryBtn, ghostBtn } from './ui.tsx';

/** Shared configuration every card reads: the drop-down lists and the custom fields. */
export const ConfigContext = createContext<{ lists: Lists; fields: CustomField[] }>({ lists: LISTS, fields: [] });
export const useConfig = () => useContext(ConfigContext);

/** The "Altri campi" section of a card: one input per custom field defined for this kind of record. */
export function CustomFieldsEditor({ entity, values, onChange }: { entity: FieldEntity; values: CustomValues | undefined; onChange: (v: CustomValues) => void }) {
  const fields = useConfig().fields.filter(f => f.entity === entity);
  if (!fields.length) return null;
  const v = values ?? {};
  const set = (id: string, value: string | number | boolean) => onChange({ ...v, [id]: value });
  return (
    <fieldset className="border-t border-line pt-4">
      <legend className="font-semibold text-lg">Altri campi</legend>
      <div className="mt-2 grid sm:grid-cols-2 gap-3">
        {fields.map(f =>
          f.type === 'checkbox' ? (
            <label key={f.id} className="flex items-center gap-2 self-end h-10">
              <input type="checkbox" checked={Boolean(v[f.id])} onChange={e => set(f.id, e.target.checked)} className="w-5 h-5 accent-[#2067b0]" />
              {f.label}
            </label>
          ) : (
            <Field key={f.id} label={f.label}>
              {f.type === 'select' ? (
                <select value={String(v[f.id] ?? '')} onChange={e => set(f.id, e.target.value)} className={field}>
                  <option value="">—</option>
                  {f.options.map(o => <option key={o}>{o}</option>)}
                </select>
              ) : (
                <input
                  type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                  value={String(v[f.id] ?? '')}
                  onChange={e => set(f.id, f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)}
                  className={field}
                />
              )}
            </Field>
          )
        )}
      </div>
    </fieldset>
  );
}

/** Administrators: custom fields per kind of record, and the choices of every drop-down list. */
export function FieldsDialog({ fields, lists, onSave, onClose }: { fields: CustomField[]; lists: Lists; onSave: (f: CustomField[], l: Lists) => void; onClose: () => void }) {
  const [tab, setTab] = useState<'campi' | 'elenchi'>('campi');
  const [draft, setDraft] = useState(fields);
  const [listText, setListText] = useState(() => Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, (v as string[]).join('\n')])) as Record<keyof Lists, string>);
  const update = (id: string, patch: Partial<CustomField>) => setDraft(d => d.map(f => (f.id === id ? { ...f, ...patch } : f)));
  const cell = 'h-9 px-2 rounded border border-line bg-surface min-w-0';

  return (
    <Modal title="Campi ed elenchi" onClose={onClose} wide>
      <div className="flex gap-1 mb-4 border-b border-line" role="tablist">
        {([['campi', 'Campi personalizzati'], ['elenchi', 'Elenchi a discesa']] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-10 px-4 -mb-px border-b-2 font-semibold ${tab === k ? 'border-link text-link' : 'border-transparent text-ink-2'}`}>
            {label}
          </button>
        ))}
      </div>
      <form
        onSubmit={e => {
          e.preventDefault();
          const cleanLists = Object.fromEntries(Object.entries(listText).map(([k, t]) => [k, t.split('\n').map(x => x.trim()).filter(Boolean)])) as Lists;
          onSave(draft.filter(f => f.label.trim()).map(f => ({ ...f, label: f.label.trim(), options: f.options.map(o => o.trim()).filter(Boolean) })), cleanLists);
        }}
        className="space-y-5"
      >
        {tab === 'campi' ? (
          <div className="space-y-6">
            <p className="text-ink-2">Aggiungi i campi che ti servono e che il CRM non ha: compaiono nella sezione «Altri campi» della scheda. Eliminare un campo nasconde i valori già inseriti.</p>
            {(Object.keys(FIELD_ENTITY_LABELS) as FieldEntity[]).map(entity => (
              <section key={entity} aria-labelledby={`f-${entity}`}>
                <h3 id={`f-${entity}`} className="font-semibold text-lg">{FIELD_ENTITY_LABELS[entity]}</h3>
                <ul className="mt-2 space-y-2">
                  {draft.filter(f => f.entity === entity).map(f => (
                    <li key={f.id} className="flex flex-wrap items-center gap-2">
                      <input aria-label="Nome del campo" placeholder="Nome del campo" value={f.label} onChange={e => update(f.id, { label: e.target.value })} className={`${cell} flex-1 min-w-48`} />
                      <select aria-label="Tipo del campo" value={f.type} onChange={e => update(f.id, { type: e.target.value as FieldType })} className={cell}>
                        {Object.entries(FIELD_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      {f.type === 'select' && (
                        <input
                          aria-label="Scelte, separate da virgola"
                          placeholder="Scelte, separate da virgola"
                          value={f.options.join(', ')}
                          onChange={e => update(f.id, { options: e.target.value.split(',') })}
                          className={`${cell} flex-1 min-w-48`}
                        />
                      )}
                      <button type="button" onClick={() => setDraft(d => d.filter(x => x.id !== f.id))} className="p-2 rounded text-muted hover:text-late" aria-label={`Elimina il campo ${f.label}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setDraft(d => [...d, { id: newId(), entity, label: '', type: 'text', options: [] }])}
                  className="mt-2 h-9 px-3 rounded border border-dashed border-line text-ink-2 hover:border-ink-2 flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" aria-hidden /> Aggiungi campo a {FIELD_ENTITY_LABELS[entity].toLowerCase()}
                </button>
              </section>
            ))}
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            <p className="md:col-span-2 text-ink-2">Una scelta per riga. I valori già usati restano sulle schede anche se li togli dall'elenco.</p>
            {(Object.keys(LIST_LABELS) as (keyof Lists)[]).map(k => (
              <Field key={k} label={LIST_LABELS[k]}>
                <textarea rows={7} value={listText[k]} onChange={e => setListText(t => ({ ...t, [k]: e.target.value }))} className={`${field} h-auto py-2`} />
              </Field>
            ))}
          </div>
        )}
        <div className="flex gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>Salva</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
        </div>
      </form>
    </Modal>
  );
}
