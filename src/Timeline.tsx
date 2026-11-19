import { useState } from 'react';
import { MessageSquare, ArrowRight, Trophy, XCircle, RotateCcw, Sparkles, Pencil, Repeat } from 'lucide-react';
import type { Employee } from './logic.ts';
import type { TimelineEntry, TimelineKind } from './crm.ts';
import { Avatar } from './ui.tsx';

const ICON: Record<TimelineKind, typeof MessageSquare> = {
  created: Sparkles, stage: ArrowRight, won: Trophy, lost: XCircle, reopened: RotateCcw, comment: MessageSquare, change: Pencil, converted: Repeat,
};
const TONE: Partial<Record<TimelineKind, string>> = { won: 'text-go', lost: 'text-late', comment: 'text-link' };

/** The "Cronologia" column: comment box on top, then everything that happened, newest first. */
export function Timeline({ entries, employees, onComment }: { entries: TimelineEntry[]; employees: Employee[]; onComment?: (text: string) => void }) {
  const [text, setText] = useState('');
  const name = (id: string) => employees.find(e => e.id === id)?.name ?? '';
  const sorted = [...entries].sort((a, b) => b.at - a.at);
  return (
    <section aria-labelledby="timeline-title" className="flex flex-col gap-3">
      <h3 id="timeline-title" className="font-semibold text-lg">Cronologia</h3>
      {onComment && (
        <div className="flex flex-col gap-2">
          <label className="sr-only" htmlFor="timeline-comment">Commento</label>
          <textarea
            id="timeline-comment"
            rows={2}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Aggiungi un commento: com'è andata la chiamata, cosa ha chiesto il cliente…"
            className="w-full px-3 py-2 rounded border border-line resize-y"
          />
          <button
            type="button"
            disabled={!text.trim()}
            onClick={() => {
              onComment(text.trim());
              setText('');
            }}
            className="self-start h-9 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper disabled:opacity-50 flex items-center gap-1.5"
          >
            <MessageSquare className="w-4 h-4" aria-hidden /> Commenta
          </button>
        </div>
      )}
      {sorted.length === 0 ? (
        <p className="text-muted">Ancora niente: qui compariranno cambi di fase, modifiche e commenti.</p>
      ) : (
        <ol className="relative border-l-2 border-line ml-3 space-y-3">
          {sorted.map(e => {
            const Icon = ICON[e.kind];
            const who = name(e.by);
            return (
              <li key={e.id} className="pl-5 relative">
                <span className={`absolute -left-[13px] top-0.5 w-6 h-6 rounded-full bg-surface border-2 border-line flex items-center justify-center ${TONE[e.kind] ?? 'text-ink-2'}`} aria-hidden>
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <div className={e.kind === 'comment' ? 'rounded bg-[#f4f9ff] border border-[#d6e6f7] px-3 py-2' : ''}>
                  <p className="text-sm text-muted flex items-center gap-1.5">
                    {who && <Avatar name={who} size={18} />}
                    <span>{who || 'Sistema'}</span>
                    <span aria-hidden>·</span>
                    <time dateTime={new Date(e.at).toISOString()}>{new Date(e.at).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
                  </p>
                  <p className={`mt-0.5 ${e.kind === 'comment' ? 'whitespace-pre-line' : ''}`}>{e.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
