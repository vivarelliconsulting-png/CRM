// Keeps React state in step with the server.
// Each synced state remembers what the server last had; after a change it sends only the records that differ.
// Every few seconds the tab asks for other people's changes and merges them in.
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { api, clientId, AuthError, ForbiddenError } from './api.ts';

type Row = { id: string };
type Change = { collection: string; id: string; data: Row | null; by: string };
export type Status = 'ok' | 'offline' | 'saving';

const POLL_MS = 15_000; // each poll is a paid function call on Netlify

class SyncClient {
  seq = 0;
  epoch = '';
  status: Status = 'ok';
  private listeners = new Map<string, (changes: Change[]) => void>();
  private tickers = new Set<() => void>();
  private statusListeners = new Set<(s: Status) => void>();
  private timer = 0;
  private pending = 0;
  private onVisible = () => !document.hidden && void this.poll();
  onAuthLost = () => {};
  /** Shown when the server refuses a change because of the user's role. */
  onForbidden = (message: string) => alert(message);

  start(seq: number, epoch: string) {
    this.seq = seq;
    this.epoch = epoch;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => !document.hidden && this.poll(), POLL_MS);
    document.removeEventListener('visibilitychange', this.onVisible);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  setStatus(s: Status) {
    if (s === this.status) return;
    this.status = s;
    this.statusListeners.forEach(l => l(s));
  }
  onStatus(l: (s: Status) => void) {
    this.statusListeners.add(l);
    return () => void this.statusListeners.delete(l);
  }

  subscribe(collection: string, l: (changes: Change[]) => void, tick: () => void) {
    this.listeners.set(collection, l);
    this.tickers.add(tick);
    return () => {
      this.listeners.delete(collection);
      this.tickers.delete(tick);
    };
  }

  async poll() {
    try {
      const r = await api<{ seq: number; epoch: string; changes: Change[] }>(`/api/changes?since=${this.seq}`);
      // A restore replaced everything on the server: start over from its data.
      if (r.epoch !== this.epoch) return location.reload();
      this.seq = r.seq;
      const byCollection = new Map<string, Change[]>();
      for (const c of r.changes) if (c.by !== clientId) byCollection.set(c.collection, [...(byCollection.get(c.collection) ?? []), c]);
      byCollection.forEach((list, c) => this.listeners.get(c)?.(list));
      if (this.status === 'offline') this.setStatus('ok');
      this.tickers.forEach(t => t()); // retry anything that failed to save
    } catch (e) {
      if (e instanceof AuthError) this.onAuthLost();
      else this.setStatus('offline');
    }
  }

  async push(collection: string, upserts: Row[], deletes: string[]) {
    this.pending++;
    this.setStatus('saving');
    try {
      await api('/api/sync', { method: 'POST', body: { collection, upserts, deletes } });
      if (--this.pending === 0) this.setStatus('ok');
    } catch (e) {
      this.pending--;
      if (e instanceof AuthError) this.onAuthLost();
      if (e instanceof ForbiddenError) {
        if (this.pending === 0) this.setStatus('ok');
      } else this.setStatus('offline');
      throw e;
    }
  }
}

export const sync = new SyncClient();

export function useSyncStatus() {
  const [s, setS] = useState(sync.status);
  useEffect(() => sync.onStatus(setS), []);
  return s;
}

/** Like useState for a list of records with ids, but shared with everyone through the server. */
export function useSyncedRows<T extends Row>(collection: string, initial: T[], sort?: (a: T, b: T) => number): [T[], Dispatch<SetStateAction<T[]>>] {
  const [rows, setRows] = useState(() => (sort ? [...initial].sort(sort) : initial));
  const server = useRef(new Map(initial.map(r => [r.id, JSON.stringify(r)]))); // what the server has, as far as we know
  const latest = useRef(rows);
  latest.current = rows;
  const busy = useRef(false);

  const flush = async () => {
    if (busy.current) return;
    const current = new Map(latest.current.map(r => [r.id, r]));
    const upserts = latest.current.filter(r => server.current.get(r.id) !== JSON.stringify(r));
    const deletes = [...server.current.keys()].filter(id => !current.has(id));
    if (!upserts.length && !deletes.length) return;
    busy.current = true;
    try {
      await sync.push(collection, upserts, deletes);
      upserts.forEach(r => server.current.set(r.id, JSON.stringify(r)));
      deletes.forEach(id => server.current.delete(id));
    } catch (e) {
      if (e instanceof ForbiddenError) {
        // Not allowed for this role: put back what the server has, so the screen shows the truth.
        sync.onForbidden(e.message);
        setRows(prev => {
          const ids = new Set(prev.map(r => r.id));
          const kept = prev.filter(r => server.current.has(r.id)).map(r => JSON.parse(server.current.get(r.id)!) as T);
          const restored = [...server.current.entries()].filter(([id]) => !ids.has(id)).map(([, json]) => JSON.parse(json) as T);
          const next = [...kept, ...restored];
          return sort ? next.sort(sort) : next;
        });
      }
      return; // otherwise kept as unsaved: the next poll retries, so an offline server is not hammered
    } finally {
      busy.current = false;
    }
    // Something changed while we were saving: send that too.
    if (latest.current.some(r => server.current.get(r.id) !== JSON.stringify(r)) || server.current.size !== latest.current.length) void flush();
  };

  useEffect(() => {
    const t = setTimeout(flush, 300);
    return () => clearTimeout(t);
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () =>
      sync.subscribe(
        collection,
        changes => {
          for (const c of changes) {
            if (c.data) server.current.set(c.id, JSON.stringify(c.data));
            else server.current.delete(c.id);
          }
          const merge = (prev: T[]) => {
            const map = new Map(prev.map(r => [r.id, r]));
            for (const c of changes) {
              if (c.data) map.set(c.id, c.data as T);
              else map.delete(c.id);
            }
            const next = [...map.values()];
            return sort ? next.sort(sort) : next;
          };
          // Update what flush compares against right away: the poll flushes before React re-renders,
          // and a colleague's new record must not look like one we deleted.
          latest.current = merge(latest.current);
          setRows(merge);
        },
        () => void flush()
      ),
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  return [rows, setRows];
}

/** A single shared value (settings, stages, rules), stored as one record. */
export function useSyncedValue<T>(collection: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [rows, setRows] = useSyncedRows<{ id: string; value: T }>(collection, [{ id: 'all', value: initial }]);
  const value = rows[0]?.value ?? initial;
  const set: Dispatch<SetStateAction<T>> = next =>
    setRows(prev => {
      const old = prev[0]?.value ?? initial;
      return [{ id: 'all', value: typeof next === 'function' ? (next as (v: T) => T)(old) : next }];
    });
  return [value, set];
}
