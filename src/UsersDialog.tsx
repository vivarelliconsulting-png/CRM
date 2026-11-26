import { useEffect, useState } from 'react';
import { Trash2, KeyRound } from 'lucide-react';
import { api, type Me, type UserRow } from './api.ts';
import type { Employee } from './logic.ts';
import { ROLE_LABELS, ROLE_HELP, type Role } from './billing.ts';
import { Modal, Field, field, primaryBtn, ghostBtn, Avatar } from './ui.tsx';

const NEW = '__new__';

/** What an "esterno" user can be granted, as sent to the server ("collection:id"). */
const GRANTABLE = [['deals', 'Affari'], ['projects', 'Progetti'], ['companies', 'Aziende'], ['clients', 'Contatti'], ['folders', 'Cartelle documenti']] as const;
export type Grantable = Record<(typeof GRANTABLE)[number][0], { id: string; name: string }[]>;

interface Props {
  me: Me;
  employees: Employee[];
  content: Grantable; // names for the access picker
  onCreateEmployee: (name: string) => string; // returns the new employee id
  onClose: () => void;
}

/** Administrators: who can log in, with which employee card, and with which rights. */
export function UsersDialog({ me, employees, content, onCreateEmployee, onClose }: Props) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ username: '', password: '', employeeId: '', newName: '', role: 'completo' as Role, access: [] as string[] });
  const [editAccess, setEditAccess] = useState<{ id: string; access: string[] } | null>(null);
  const employeeName = (id: string) => employees.find(e => e.id === id)?.name ?? '(dipendente eliminato)';

  const reload = () => api<UserRow[]>('/api/admin/users').then(setUsers, e => setError(e.message));
  useEffect(() => {
    reload();
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  return (
    <Modal title="Utenti" onClose={onClose}>
      <p className="text-ink-2 -mt-2 mb-4">Ogni persona entra con il suo nome utente. Il ruolo decide cosa vede e cosa può modificare: lo controlla il server, non solo lo schermo.</p>
      <ul className="divide-y divide-line border-y border-line">
        {users.map(u => (
          <li key={u.id} className="py-2.5 flex flex-wrap items-center gap-3">
            <Avatar name={employeeName(u.employeeId)} size={32} />
            <div className="flex-1 min-w-40">
              <p className="font-semibold">{employeeName(u.employeeId)}{u.id === me.id && <span className="text-muted font-normal"> (tu)</span>}</p>
              <p className="text-sm text-ink-2">{u.username}</p>
            </div>
            {u.role === 'esterno' && (
              <button
                type="button"
                onClick={() => setEditAccess(editAccess?.id === u.id ? null : { id: u.id, access: u.access ?? [] })}
                aria-expanded={editAccess?.id === u.id}
                className="h-9 px-2 rounded border border-line text-sm hover:bg-paper"
              >
                {(u.access ?? []).length} contenuti
              </button>
            )}
            <select
              aria-label={`Ruolo di ${u.username}`}
              value={u.role}
              disabled={u.id === me.id}
              title={ROLE_HELP[u.role]}
              onChange={e => run(() => api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { role: e.target.value } }))}
              className="h-9 px-2 rounded border border-line bg-surface text-sm"
            >
              {(Object.keys(ROLE_LABELS) as Role[]).map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
            <button
              type="button"
              onClick={() => {
                const password = prompt(`Nuova password per ${u.username} (almeno 12 caratteri):`);
                if (password) run(() => api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { password } }));
              }}
              className="p-2 rounded text-ink-2 hover:bg-paper"
              aria-label={`Reimposta la password di ${u.username}`}
              title="Reimposta password"
            >
              <KeyRound className="w-4 h-4" />
            </button>
            {u.id !== me.id && (
              <button
                type="button"
                onClick={() => confirm(`Eliminare l'accesso di ${u.username}? I suoi dati restano nel CRM.`) && run(() => api(`/api/admin/users/${u.id}`, { method: 'DELETE' }))}
                className="p-2 rounded text-muted hover:text-late"
                aria-label={`Elimina l'accesso di ${u.username}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            {editAccess?.id === u.id && (
              <div className="basis-full space-y-2">
                <AccessPicker content={content} value={editAccess.access} onChange={access => setEditAccess({ id: u.id, access })} />
                <div className="flex gap-2">
                  <button type="button" className={primaryBtn} onClick={() => run(() => api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { access: editAccess.access } })).then(ok => ok && setEditAccess(null))}>Salva contenuti</button>
                  <button type="button" className={ghostBtn} onClick={() => setEditAccess(null)}>Annulla</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      <form
        className="mt-5 space-y-3"
        onSubmit={e => {
          e.preventDefault();
          run(async () => {
            const employeeId = form.employeeId === NEW ? onCreateEmployee(form.newName.trim()) : form.employeeId;
            await api('/api/admin/users', { method: 'POST', body: { username: form.username, password: form.password, employeeId, role: form.role, access: form.role === 'esterno' ? form.access : [] } });
            setForm({ username: '', password: '', employeeId: '', newName: '', role: 'completo', access: [] });
          });
        }}
      >
        <h3 className="font-semibold text-lg">Aggiungi un accesso</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Persona">
            <select required value={form.employeeId} onChange={e => setForm({ ...form, employeeId: e.target.value })} className={field}>
              <option value="" disabled>Scegli…</option>
              {employees.filter(e => !users.some(u => u.employeeId === e.id)).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              <option value={NEW}>+ Nuovo dipendente…</option>
            </select>
          </Field>
          {form.employeeId === NEW && (
            <Field label="Nome e cognome">
              <input required value={form.newName} onChange={e => setForm({ ...form, newName: e.target.value })} className={field} />
            </Field>
          )}
          <Field label="Nome utente (senza spazi)">
            <input required pattern="[A-Za-z0-9_.@\-]{3,40}" autoCapitalize="none" value={form.username} onChange={e => setForm({ ...form, username: e.target.value.trim() })} className={field} />
          </Field>
          <Field label="Password iniziale (almeno 12 caratteri)">
            <input required minLength={12} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} className={field} />
          </Field>
        </div>
        <Field label="Ruolo">
          <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value as Role })} className={field}>
            {(Object.keys(ROLE_LABELS) as Role[]).map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </Field>
        <p className="text-sm text-ink-2 -mt-1">{ROLE_HELP[form.role]}</p>
        {form.role === 'esterno' && <AccessPicker content={content} value={form.access} onChange={access => setForm({ ...form, access })} />}
        {error && <p role="alert" className="text-late font-semibold">{error}</p>}
        <div className="flex gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>Crea accesso</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Chiudi</button>
        </div>
        <p className="text-sm text-muted">Comunica nome utente e password alla persona: potrà cambiare la password da Impostazioni.</p>
      </form>
    </Modal>
  );
}

/** Checkbox list, with search, of the records an "esterno" user may see. */
function AccessPicker({ content, value, onChange }: { content: Grantable; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const toggle = (key: string) => onChange(value.includes(key) ? value.filter(k => k !== key) : [...value, key]);
  return (
    <fieldset className="border border-line rounded p-3">
      <legend className="px-1 font-semibold">Contenuti visibili ({value.length})</legend>
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca…" aria-label="Cerca contenuti" className={field} />
      <div className="mt-2 max-h-64 overflow-y-auto space-y-3">
        {GRANTABLE.map(([col, label]) => {
          const items = content[col].filter(x => !needle || x.name.toLowerCase().includes(needle)).sort((a, b) => a.name.localeCompare(b.name));
          if (!items.length) return null;
          return (
            <div key={col}>
              <p className="text-sm font-semibold text-ink-2">{label}</p>
              {items.map(x => {
                const key = `${col}:${x.id}`;
                return (
                  <label key={key} className="flex items-center gap-2 py-0.5">
                    <input type="checkbox" checked={value.includes(key)} onChange={() => toggle(key)} />
                    <span className="truncate">{x.name || '(senza nome)'}</span>
                  </label>
                );
              })}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
