import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Settings2 } from 'lucide-react';
import { newId, dateKey, type Client, type Employee } from '../logic.ts';
import { bookingConflict, type Booking, type Resource } from '../crm.ts';
import { SWATCHES } from '../StagesDialog.tsx';
import { Modal, Field, panel, pageHeader, pageTitle, field, primaryBtn, ghostBtn, glassBtn } from '../ui.tsx';

interface Props {
  resources: Resource[];
  bookings: Booking[];
  clients: Client[];
  employees: Employee[];
  meId: string;
  now: Date;
  onSaveBooking: (b: Booking) => void;
  onDeleteBooking: (id: string) => void;
  onSaveResources: (list: Resource[], removedIds: string[]) => void;
}

const FIRST = 8 * 60; // the grid shows 08:00–20:00 in half hours
const LAST = 20 * 60;
const SLOT = 30;
const ROW_PX = 30;
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const toHm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const slots = Array.from({ length: (LAST - FIRST) / SLOT }, (_, i) => FIRST + i * SLOT);

export function Bookings({ resources, bookings, clients, employees, meId, now, onSaveBooking, onDeleteBooking, onSaveResources }: Props) {
  const [day, setDay] = useState(() => dateKey(now));
  const [edit, setEdit] = useState<{ b: Booking; isNew: boolean } | null>(null);
  const [error, setError] = useState('');
  const [managing, setManaging] = useState(false);
  const shift = (n: number) => {
    const d = new Date(`${day}T12:00`);
    d.setDate(d.getDate() + n);
    setDay(dateKey(d));
  };
  const dayBookings = bookings.filter(b => b.date === day);
  const clientName = (id: string) => clients.find(c => c.id === id)?.name;
  const open = (b: Booking, isNew: boolean) => {
    setError('');
    setEdit({ b, isNew });
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const b = { ...edit.b, title: edit.b.title.trim(), note: edit.b.note.trim() };
    if (b.end <= b.start) return setError("L'ora di fine deve essere dopo l'inizio.");
    const clash = bookingConflict(bookings, b);
    if (clash) return setError(`Occupato: «${clash.title}» dalle ${clash.start} alle ${clash.end}.`);
    onSaveBooking(b);
    setEdit(null);
  };
  const set = <K extends keyof Booking>(k: K, v: Booking[K]) => setEdit(x => (x ? { ...x, b: { ...x.b, [k]: v } } : x));

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Prenotazioni</h1>
        <div className="glass flex items-center rounded p-0.5">
          <button onClick={() => shift(-1)} aria-label="Giorno prima" className="h-9 w-9 rounded hover:bg-white/10 flex items-center justify-center"><ChevronLeft className="w-5 h-5" /></button>
          <button onClick={() => setDay(dateKey(now))} className="h-9 px-3 rounded hover:bg-white/10 font-semibold">Oggi</button>
          <button onClick={() => shift(1)} aria-label="Giorno dopo" className="h-9 w-9 rounded hover:bg-white/10 flex items-center justify-center"><ChevronRight className="w-5 h-5" /></button>
        </div>
        <input type="date" aria-label="Giorno" value={day} onChange={e => e.target.value && setDay(e.target.value)} className="glass h-10 px-2 rounded [color-scheme:dark]" />
        <p className="text-lg capitalize">{new Date(`${day}T12:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <button onClick={() => setManaging(true)} className={`${glassBtn} ml-auto`}><Settings2 className="w-4 h-4" aria-hidden /> Risorse</button>
      </header>

      <main className="flex-1 px-4 sm:px-6 pb-6">
        {resources.length === 0 ? (
          <div className={`${panel} p-10 text-center`}>
            <p className="text-lg font-semibold">Nessuna risorsa da prenotare</p>
            <p className="text-ink-2 mt-1">Aggiungi sale, persone o attrezzature: ognuna diventa una colonna dell'agenda.</p>
            <button onClick={() => setManaging(true)} className={`${primaryBtn} mx-auto mt-4`}><Plus className="w-4 h-4" aria-hidden /> Aggiungi risorse</button>
          </div>
        ) : (
          <div className={`${panel} overflow-x-auto`}>
            <div
              className="grid min-w-fit"
              style={{ gridTemplateColumns: `56px repeat(${resources.length}, minmax(170px, 1fr))`, gridTemplateRows: `40px repeat(${slots.length}, ${ROW_PX}px)` }}
            >
              <div className="sticky left-0 bg-surface z-10" />
              {resources.map((r, c) => (
                <div key={r.id} className="px-2 flex items-center gap-2 font-semibold border-b border-line" style={{ gridColumn: c + 2, gridRow: 1 }}>
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ background: r.color }} />
                  <span className="truncate">{r.name}</span>
                </div>
              ))}
              {slots.map((m, i) => (
                <div key={m} className="sticky left-0 bg-surface z-10 pr-2 text-right text-xs text-muted -translate-y-2" style={{ gridColumn: 1, gridRow: i + 2 }}>
                  {m % 60 === 0 ? toHm(m) : ''}
                </div>
              ))}
              {resources.map((r, c) =>
                slots.map((m, i) => (
                  <button
                    key={`${r.id}-${m}`}
                    onClick={() => open({ id: newId(), resourceId: r.id, date: day, start: toHm(m), end: toHm(Math.min(m + 60, LAST)), title: '', clientId: '', note: '', by: meId }, true)}
                    aria-label={`Prenota ${r.name} alle ${toHm(m)}`}
                    className={`border-l border-line hover:bg-[#eef6ff] ${m % 60 === 0 ? 'border-t' : 'border-t border-t-line/40 border-dashed'}`}
                    style={{ gridColumn: c + 2, gridRow: i + 2 }}
                  />
                ))
              )}
              {dayBookings.map(b => {
                const c = resources.findIndex(r => r.id === b.resourceId);
                if (c < 0) return null;
                const from = Math.max(toMin(b.start), FIRST);
                const to = Math.min(toMin(b.end), LAST);
                if (to <= from) return null;
                const color = resources[c].color;
                return (
                  <button
                    key={b.id}
                    onClick={() => open(b, false)}
                    className="relative z-[5] m-0.5 rounded px-2 py-1 text-left text-sm overflow-hidden text-ink hover:brightness-95"
                    style={{
                      gridColumn: c + 2,
                      gridRow: `${(from - FIRST) / SLOT + 2} / ${Math.ceil((to - FIRST) / SLOT) + 2}`,
                      background: `${color}33`,
                      borderLeft: `4px solid ${color}`,
                    }}
                  >
                    <span className="block font-semibold truncate">{b.title}</span>
                    <span className="block text-xs text-ink-2">{b.start}–{b.end}{b.clientId && clientName(b.clientId) ? ` · ${clientName(b.clientId)}` : ''}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {edit && (
        <Modal title={edit.isNew ? 'Nuova prenotazione' : 'Prenotazione'} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-4">
            <Field label="Cosa"><input required autoFocus value={edit.b.title} onChange={e => set('title', e.target.value)} placeholder="Es. Consulenza, Riunione con cliente" className={field} /></Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Risorsa">
                <select value={edit.b.resourceId} onChange={e => set('resourceId', e.target.value)} className={field}>
                  {resources.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </Field>
              <Field label="Giorno"><input type="date" required value={edit.b.date} onChange={e => set('date', e.target.value)} className={field} /></Field>
              <Field label="Dalle"><input type="time" required step={900} value={edit.b.start} onChange={e => set('start', e.target.value)} className={field} /></Field>
              <Field label="Alle"><input type="time" required step={900} value={edit.b.end} onChange={e => set('end', e.target.value)} className={field} /></Field>
            </div>
            <Field label="Contatto">
              <select value={edit.b.clientId} onChange={e => set('clientId', e.target.value)} className={field}>
                <option value="">Nessuno</option>
                {[...clients].sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Note"><textarea rows={2} value={edit.b.note} onChange={e => set('note', e.target.value)} className={`${field} h-auto py-2`} /></Field>
            {!edit.isNew && <p className="text-sm text-muted">Prenotata da {employees.find(e => e.id === edit.b.by)?.name ?? '—'}</p>}
            {error && <p role="alert" className="text-late font-semibold">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <button className={primaryBtn}>{edit.isNew ? 'Prenota' : 'Salva'}</button>
              <button type="button" onClick={() => setEdit(null)} className={ghostBtn}>Annulla</button>
              {!edit.isNew && (
                <button
                  type="button"
                  onClick={() => {
                    if (!confirm(`Cancellare la prenotazione «${edit.b.title}»?`)) return;
                    onDeleteBooking(edit.b.id);
                    setEdit(null);
                  }}
                  className="ml-auto h-10 px-4 rounded text-late hover:bg-[#ffe1de] flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" aria-hidden /> Cancella
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}

      {managing && <ResourcesDialog resources={resources} bookings={bookings} onSave={(list, removed) => { onSaveResources(list, removed); setManaging(false); }} onClose={() => setManaging(false)} />}
    </>
  );
}

function ResourcesDialog({ resources, bookings, onSave, onClose }: { resources: Resource[]; bookings: Booking[]; onSave: (list: Resource[], removedIds: string[]) => void; onClose: () => void }) {
  const [list, setList] = useState(resources);
  const removed = resources.filter(r => !list.some(x => x.id === r.id)).map(r => r.id);
  const add = () => setList(l => [...l, { id: newId(), name: '', color: SWATCHES[l.length % SWATCHES.length] }]);
  return (
    <Modal title="Risorse prenotabili" onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          const lost = bookings.filter(b => removed.includes(b.resourceId)).length;
          if (lost && !confirm(`Le risorse tolte hanno ${lost} prenotazioni, che verranno cancellate. Continuare?`)) return;
          onSave(list.map(r => ({ ...r, name: r.name.trim() || 'Senza nome' })), removed);
        }}
        className="space-y-4"
      >
        <p className="text-ink-2">Sale, persone o attrezzature. Ognuna è una colonna dell'agenda.</p>
        <ul className="space-y-2">
          {list.map((r, i) => (
            <li key={r.id} className="flex items-center gap-2">
              <input type="color" aria-label={`Colore di ${r.name || `risorsa ${i + 1}`}`} value={r.color} onChange={e => setList(l => l.map(x => (x.id === r.id ? { ...x, color: e.target.value } : x)))} className="w-10 h-10 rounded border border-line" />
              <input aria-label={`Nome risorsa ${i + 1}`} value={r.name} autoFocus={!r.name} onChange={e => setList(l => l.map(x => (x.id === r.id ? { ...x, name: e.target.value } : x)))} placeholder="Es. Sala riunioni" className={field} />
              <button type="button" onClick={() => setList(l => l.filter(x => x.id !== r.id))} aria-label={`Togli ${r.name}`} className="p-2 rounded text-late hover:bg-[#ffe1de]"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={add} className={ghostBtn}><Plus className="w-4 h-4 inline" aria-hidden /> Aggiungi risorsa</button>
        <div className="flex gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>Salva</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
        </div>
      </form>
    </Modal>
  );
}
