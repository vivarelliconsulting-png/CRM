import { useState } from 'react';
import { Trash2, ArrowRightCircle, XCircle } from 'lucide-react';
import type { Activity, Employee } from './logic.ts';
import { ActivitiesEditor } from './ActivitiesEditor.tsx';
import { LEAD_STATUSES, type Lead, type LeadStatus, type Pipeline, type TimelineEntry } from './crm.ts';
import { Timeline } from './Timeline.tsx';
import { useConfig, CustomFieldsEditor } from './config.tsx';
import { Modal, Field, field, primaryBtn, ghostBtn } from './ui.tsx';

interface Props {
  lead: Lead;
  isNew: boolean;
  employees: Employee[];
  pipelines: Pipeline[];
  timeline: TimelineEntry[];
  activities: Activity[];
  now: Date;
  onComment: (text: string) => void;
  onSave: (lead: Lead, activities: Activity[]) => void;
  onConvert: (lead: Lead, pipelineId: string, activities: Activity[]) => void;
  onOpenDeal: (dealId: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function LeadDialog({ lead, isNew, employees, pipelines, timeline, activities, now, onComment, onSave, onConvert, onOpenDeal, onDelete, onClose }: Props) {
  const [d, setD] = useState(lead);
  const [acts, setActs] = useState(activities);
  const [pipelineId, setPipelineId] = useState(pipelines[0]?.id ?? '');
  const { lists } = useConfig();
  const set = <K extends keyof Lead>(key: K, value: Lead[K]) => setD(x => ({ ...x, [key]: value }));
  const closed = d.status === 'convertito';
  const clean = () => ({ ...d, title: d.title.trim(), name: d.name.trim(), companyName: d.companyName.trim() });
  const valid = Boolean(d.title.trim() || d.name.trim() || d.companyName.trim());

  return (
    <Modal title={isNew ? 'Nuovo lead' : d.title || d.name || 'Lead'} onClose={onClose} wide={!isNew}>
      <div className={isNew ? '' : 'grid lg:grid-cols-[1fr_22rem] gap-8'}>
        <form onSubmit={e => { e.preventDefault(); if (valid) onSave(clean(), acts); }} className="space-y-5">
          {closed && d.convertedDealId && (
            <p className="rounded bg-[#e1f5e7] text-go px-3 py-2 font-semibold">
              Convertito in affare. <button type="button" onClick={() => onOpenDeal(d.convertedDealId!)} className="underline">Apri l'affare</button>
            </p>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Cosa chiede" className="sm:col-span-2">
              <input autoFocus value={d.title} onChange={e => set('title', e.target.value)} placeholder="Es. Preventivo per un sito" className={field} />
            </Field>
            <Field label="Nome e cognome"><input value={d.name} onChange={e => set('name', e.target.value)} className={field} /></Field>
            <Field label="Azienda"><input value={d.companyName} onChange={e => set('companyName', e.target.value)} className={field} /></Field>
            <Field label="Telefono"><input type="tel" value={d.phone} onChange={e => set('phone', e.target.value)} className={field} /></Field>
            <Field label="E-mail"><input type="email" value={d.email} onChange={e => set('email', e.target.value)} className={field} /></Field>
            <Field label="Origine">
              <select value={d.source} onChange={e => set('source', e.target.value)} className={field}>
                <option value="">—</option>
                {lists.source.map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Valore stimato (€)">
              <input type="number" min="0" step="1" value={d.amount || ''} onChange={e => set('amount', Math.max(0, Number(e.target.value) || 0))} className={field} />
            </Field>
            <Field label="Stato">
              <select value={d.status} disabled={closed} onChange={e => set('status', e.target.value as LeadStatus)} className={field}>
                {LEAD_STATUSES.filter(s => s.id !== 'convertito' || closed).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Responsabile">
              <select value={d.ownerId} onChange={e => set('ownerId', e.target.value)} className={field}>
                <option value="">Nessuno</option>
                {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </Field>
            {lists.leadLabel.length > 0 && (
              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-semibold text-ink-2 mb-1">Etichette</legend>
                <div className="flex flex-wrap gap-1.5">
                  {lists.leadLabel.map(t => {
                    const on = d.labels?.includes(t) ?? false;
                    return (
                      <button key={t} type="button" aria-pressed={on} onClick={() => set('labels', on ? d.labels!.filter(x => x !== t) : [...(d.labels ?? []), t])}
                        className={`h-8 px-3 rounded-full text-sm font-semibold border ${on ? 'bg-[#2067b0] text-white border-[#2067b0]' : 'border-line text-ink-2 hover:bg-paper'}`}>{t}</button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {d.status === 'scartato' && (
              <Field label="Motivo dello scarto" className="sm:col-span-2">
                <select value={d.discardReason ?? ''} onChange={e => set('discardReason', e.target.value)} className={field}>
                  <option value="">—</option>
                  {['Non interessato', 'Fuori target', 'Contatto non valido', 'Doppione', 'Altro'].map(t => <option key={t}>{t}</option>)}
                </select>
              </Field>
            )}
            <Field label="Note" className="sm:col-span-2"><textarea rows={3} value={d.notes} onChange={e => set('notes', e.target.value)} className={`${field} h-auto py-2`} /></Field>
          </div>

          <CustomFieldsEditor entity="lead" values={d.custom} onChange={v => set('custom', v)} />

          {!closed && <ActivitiesEditor acts={acts} setActs={setActs} link={{ dealId: '', leadId: d.id }} now={now} />}

          {!closed && !isNew && (
            <section className="rounded border border-[#bfe3c9] bg-[#f3fbf5] p-4 space-y-3" aria-labelledby="convert-title">
              <h3 id="convert-title" className="font-semibold">Converti in affare</h3>
              <p className="text-sm text-ink-2">Crea l'affare con il contatto{d.companyName ? ' e l\'azienda (se esiste già con lo stesso nome viene riusata)' : ''}. Le attività aperte passano all'affare. Il lead resta come storico.</p>
              <div className="flex flex-wrap items-end gap-2">
                {pipelines.length > 1 && (
                  <Field label="Pipeline">
                    <select value={pipelineId} onChange={e => setPipelineId(e.target.value)} className={field}>
                      {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </Field>
                )}
                <button type="button" disabled={!valid} onClick={() => onConvert(clean(), pipelineId, acts)} className={`${primaryBtn} disabled:opacity-50`}>
                  <ArrowRightCircle className="w-4 h-4" aria-hidden /> Converti in affare
                </button>
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <button disabled={!valid} className={`${primaryBtn} disabled:opacity-50`}>{isNew ? 'Crea lead' : 'Salva'}</button>
            {!isNew && !closed && d.status !== 'scartato' && (
              <button type="button" onClick={() => set('status', 'scartato')} className="h-10 px-3 rounded font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
                <XCircle className="w-4 h-4" aria-hidden /> Scarta
              </button>
            )}
            <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
            {!isNew && (
              <button type="button" onClick={() => confirm('Eliminare questo lead?') && onDelete(lead.id)} className="ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5">
                <Trash2 className="w-4 h-4" aria-hidden /> Elimina
              </button>
            )}
          </div>
          {!valid && <p className="text-sm text-muted -mt-3">Scrivi almeno cosa chiede, un nome o un'azienda.</p>}
        </form>
        {!isNew && (
          <aside className="lg:border-l lg:border-line lg:pl-6">
            <Timeline entries={timeline} employees={employees} onComment={onComment} />
          </aside>
        )}
      </div>
    </Modal>
  );
}
