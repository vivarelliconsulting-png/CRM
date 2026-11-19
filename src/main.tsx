import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App, { type ServerData } from './App.tsx';
import { Login } from './Login.tsx';
import { api, AuthError, type Me } from './api.ts';
import { sync } from './sync.ts';
import './index.css';

type State = { kind: 'loading' } | { kind: 'login' } | { kind: 'error'; message: string } | { kind: 'ready'; me: Me; data: ServerData };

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
      <App
        user={state.me}
        data={state.data}
        onLogout={async () => {
          await api('/api/logout', { method: 'POST' }).catch(() => {});
          location.reload();
        }}
      />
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
