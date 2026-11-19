import { useState } from 'react';
import { Send } from 'lucide-react';
import { relativeTime, dateKey, type Employee, type FeedEvent, type FeedLink } from '../logic.ts';
import { primaryBtn, panel, pageHeader, pageTitle, Avatar } from '../ui.tsx';

interface Props {
  feed: FeedEvent[];
  employees: Employee[];
  me?: Employee;
  now: Date;
  linkLabel: (link: FeedLink) => string | undefined;
  onOpenLink: (link: FeedLink) => void;
  onPost: (text: string) => void;
  onSetMe: () => void;
}

export function Feed({ feed, employees, me, now, linkLabel, onOpenLink, onPost, onSetMe }: Props) {
  const [text, setText] = useState('');
  const [onlyPosts, setOnlyPosts] = useState(false);
  const employeeById = new Map(employees.map(e => [e.id, e]));
  const rows = onlyPosts ? feed.filter(e => e.post) : feed;

  // Group by calendar day, newest day first (feed is already newest first).
  const days: { key: string; items: FeedEvent[] }[] = [];
  for (const e of rows) {
    const key = dateKey(new Date(e.at));
    if (days[days.length - 1]?.key !== key) days.push({ key, items: [] });
    days[days.length - 1].items.push(e);
  }
  const dayLabel = (key: string) =>
    key === dateKey(now) ? 'Oggi' : new Date(`${key}T12:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Feed</h1>
        <label className="ml-auto flex items-center gap-2">
          <input type="checkbox" checked={onlyPosts} onChange={e => setOnlyPosts(e.target.checked)} className="w-5 h-5 accent-[#2fc6f6]" />
          Solo i messaggi
        </label>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">
        <div className="max-w-3xl space-y-4">
          <form
            className={`${panel} p-4 flex gap-3 items-start`}
            onSubmit={e => {
              e.preventDefault();
              if (!text.trim()) return;
              onPost(text.trim());
              setText('');
            }}
          >
            {me ? <Avatar name={me.name} size={36} /> : <button type="button" onClick={onSetMe} className="w-9 h-9 rounded-full bg-paper text-ink-2 text-sm" aria-label="Scegli chi sei">?</button>}
            <label className="flex-1">
              <span className="sr-only">Messaggio</span>
              <textarea
                rows={2}
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder="Scrivi una nota per il team: una novità, un promemoria, com'è andato un incontro…"
                className="w-full px-3 py-2 rounded border border-line resize-y"
              />
            </label>
            <button className={primaryBtn} disabled={!text.trim()}><Send className="w-4 h-4" aria-hidden /> Pubblica</button>
          </form>

          {days.length === 0 && (
            <div className={`${panel} p-8 text-center text-ink-2`}>
              {onlyPosts ? 'Nessun messaggio ancora.' : 'Qui compare quello che succede: affari creati e spostati, incarichi fatti, file caricati, preventivi, e le note del team.'}
            </div>
          )}

          {days.map(day => (
            <section key={day.key} aria-label={dayLabel(day.key)}>
              <h2 className="text-white font-semibold capitalize mb-2">{dayLabel(day.key)}</h2>
              <ul className={`${panel} divide-y divide-line`}>
                {day.items.map(e => {
                  const actor = employeeById.get(e.actorId);
                  const label = e.link && linkLabel(e.link);
                  return (
                    <li key={e.id} className={`p-3.5 flex gap-3 ${e.post ? 'bg-[#f4f9ff]' : ''}`}>
                      {actor ? <Avatar name={actor.name} size={32} /> : <span className="w-8 h-8 rounded-full bg-paper shrink-0" aria-hidden />}
                      <div className="flex-1 min-w-0">
                        <p className={e.post ? 'whitespace-pre-line' : ''}>
                          <strong className="font-semibold">{actor?.name ?? 'Qualcuno'}</strong> {e.post ? <span className="text-muted">ha scritto:</span> : e.text}
                        </p>
                        {e.post && <p className="mt-1 whitespace-pre-line">{e.text}</p>}
                        {e.link && (
                          label ? (
                            <button onClick={() => onOpenLink(e.link!)} className="mt-0.5 text-link hover:underline text-left">{label}</button>
                          ) : (
                            <span className="mt-0.5 block text-sm text-muted">(eliminato)</span>
                          )
                        )}
                      </div>
                      <time dateTime={new Date(e.at).toISOString()} className="text-sm text-muted whitespace-nowrap" title={new Date(e.at).toLocaleString('it-IT')}>
                        {relativeTime(e.at, now.getTime())}
                      </time>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
