import { Component, StrictMode, useCallback, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App, { type ServerData } from './App.tsx';
import { Login } from './Login.tsx';
import { BackupSection } from './BackupLog.tsx';
import { api, AuthError, type Me } from './api.ts';
import { sync } from './sync.ts';
import './index.css';

type State = { kind: 'loading' } | { kind: 'login' } | { kind: 'error'; message: string } | { kind: 'ready'; me: Me; data: ServerData };

/** Instead of a blank page when something in the data breaks the app; administrators can restore a backup from here. */
class CrashScreen extends Component<{ admin: boolean; children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <div role="alert" className="w-full max-w-2xl rounded-xl bg-surface text-ink p-6 space-y-3">
          <h1 className="text-xl font-semibold">Il CRM ha incontrato un errore</h1>
          <p>Ricarica la pagina; se l'errore torna, avvisa un amministratore.</p>
          <p className="text-sm text-muted">{this.state.error.message}</p>
          <button onClick={() => location.reload()} className="h-10 px-4 rounded bg-go text-white font-semibold">Ricarica</button>
          {this.props.admin && <BackupSection />}
        </div>
      </main>
    );
  }
}

function Root() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const boot = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const me = await api<Me>('/api/me');
      const data = await api<ServerData>('/api/data');
      sync.start(data.seq, data.epoch);
      setState({ kind: 'ready', me, data });
    } catch (e) {
      setState(e instanceof AuthError ? { kind: 'login' } : { kind: 'error', message: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    sync.onAuthLost = () => setState({ kind: 'login' });
    boot();
  }, [boot]);

  if (state.kind === 'login') return <Login onDone={boot} />;
  if (state.kind === 'ready') {
    return (
      <CrashScreen admin={state.me.admin}>
        <App
          user={state.me}
          data={state.data}
          onLogout={async () => {
            await api('/api/logout', { method: 'POST' }).catch(() => {});
            location.reload();
          }}
        />
      </CrashScreen>
    );
  }
  return (
    <main className="min-h-screen flex items-center justify-center p-4 text-white text-lg" role="status">
      {state.kind === 'error' ? (
        <div className="text-center space-y-3">
          <p>{state.message}</p>
          <button onClick={boot} className="h-10 px-4 rounded bg-white/20 hover:bg-white/30 font-semibold">Riprova</button>
        </div>
      ) : (
        'Caricamento…'
      )}
    </main>
  );
}

// The Service Worker (public/sw.js) makes the CRM installable and quick to open; only in the built app, where it can update with each build.
// Browsers allow it only over https or on localhost: opened by the server's address on the office network (http://192.168…) it is simply skipped.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}); // without it the CRM works the same, just not installable
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
