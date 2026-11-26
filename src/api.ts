// Talking to the office server. Every browser tab has its own id, so it can skip the echo of its own changes.

export const clientId = Math.random().toString(36).slice(2) + Date.now().toString(36);

export class AuthError extends Error {}
/** The server refused the change (not allowed for this role, or not valid): retrying will not help. */
export class ForbiddenError extends Error {}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; raw?: BodyInit; type?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'crm', 'X-Client-Id': clientId };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.type) headers['Content-Type'] = init.type;
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      body: init.raw ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    });
  } catch {
    throw new Error('Server non raggiungibile. Controlla che il computer del CRM sia acceso e in rete.');
  }
  if (res.status === 401 && path !== '/api/login') throw new AuthError('Accesso scaduto');
  // 502-504 come from whatever sits in front of the CRM server (e.g. the Vite dev server) when the server is off.
  if (res.status >= 502 && res.status <= 504) {
    throw new Error('Il server del CRM non è avviato. Sul computer server apri «avvia-crm.bat» (oppure «npm start»), poi usa l\'indirizzo http://localhost:3100 e premi Riprova.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 403 || res.status === 400) throw new ForbiddenError((data as { error?: string }).error ?? 'Operazione non consentita.');
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Errore ${res.status}`);
  return data as T;
}

export interface Me {
  id: string;
  username: string;
  employeeId: string;
  admin: boolean;
  role: 'admin' | 'completo' | 'propri' | 'lettura' | 'esterno';
  access?: string[]; // esterno only: granted records as "collection:id"
  maxFile?: number; // largest document this server accepts, in bytes
}

export interface UserRow extends Me {}
