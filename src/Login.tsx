import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { primaryBtn } from './ui.tsx';

const input = 'w-full h-11 px-3 rounded border border-line bg-surface text-ink';

/** Login, or on the very first run (and only on the server computer) the creation of the administrator. */
export function Login({ onDone }: { onDone: () => void }) {
  const [setup, setSetup] = useState<{ needed: boolean; local: boolean; key?: boolean } | null>(null);
  const [form, setForm] = useState({ name: '', username: '', password: '', key: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ needed: boolean; local: boolean; key?: boolean }>('/api/setup').then(setSetup, e => setError(e.message));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(setup?.needed ? '/api/setup' : '/api/login', { method: 'POST', body: form });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const firstRun = setup?.needed;
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-md bg-surface p-7 shadow-xl space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">{firstRun ? 'Primo avvio del CRM' : 'Accedi al CRM'}</h1>
          {firstRun && <p className="text-ink-2 mt-1">Crea l'account amministratore: potrai poi aggiungere i colleghi da Impostazioni › Utenti.</p>}
        </div>
        {firstRun && !setup.local ? (
          <p className="text-ink-2">
            Il primo account si crea dal computer che fa da server (<strong>http://localhost:3100</strong>) oppure, se il CRM è online, impostando su Netlify la variabile <strong>CRM_SETUP_KEY</strong>.
          </p>
        ) : (
          <>
            {firstRun && setup.key && (
              <label className="block">
                <span className="text-sm text-ink-2">Codice di installazione</span>
                <input required type="password" autoComplete="off" value={form.key} onChange={e => setForm({ ...form, key: e.target.value })} className={input} />
              </label>
            )}
            {firstRun && (
              <label className="block">
                <span className="text-sm text-ink-2">Nome e cognome</span>
                <input required autoFocus value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={input} />
              </label>
            )}
            <label className="block">
              <span className="text-sm text-ink-2">Nome utente</span>
              <input required autoFocus={!firstRun} autoComplete="username" autoCapitalize="none" value={form.username} onChange={e => setForm({ ...form, username: e.target.value.trim() })} className={input} />
            </label>
            <label className="block">
              <span className="text-sm text-ink-2">Password{firstRun ? ' (almeno 12 caratteri)' : ''}</span>
              <input required type="password" minLength={firstRun ? 12 : undefined} autoComplete={firstRun ? 'new-password' : 'current-password'} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} className={input} />
            </label>
            {error && <p role="alert" className="text-late font-semibold">{error}</p>}
            <button disabled={busy || !setup} className={`${primaryBtn} w-full justify-center h-11 disabled:opacity-60`}>
              {firstRun ? 'Crea account e entra' : 'Entra'}
            </button>
          </>
        )}
        {!setup && error && <p role="alert" className="text-late font-semibold">{error}</p>}
      </form>
    </main>
  );
}
