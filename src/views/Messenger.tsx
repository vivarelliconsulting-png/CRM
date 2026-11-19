import { useEffect, useRef, useState } from 'react';
import { Send, Users } from 'lucide-react';
import { newId, dateKey, type Employee } from '../logic.ts';
import { GENERAL_CHAT, conversationOf, type Message } from '../crm.ts';
import { panel, pageHeader, pageTitle, Avatar } from '../ui.tsx';

interface Props {
  messages: Message[];
  employees: Employee[];
  meId: string;
  now: Date;
  unread: Record<string, number>;
  onRead: (conversation: string) => void;
  onSend: (m: Message) => void;
}

export function Messenger({ messages, employees, meId, now, unread, onRead, onSend }: Props) {
  const [open, setOpen] = useState(GENERAL_CHAT);
  const [text, setText] = useState('');
  const bottom = useRef<HTMLDivElement>(null);
  const others = employees.filter(e => e.id !== meId);
  const nameOf = (id: string) => employees.find(e => e.id === id)?.name ?? 'Collega';
  const shown = messages.filter(m => conversationOf(m, meId) === open).sort((a, b) => a.createdAt - b.createdAt);

  // Reading the open conversation marks it read, also when new messages arrive while it is open.
  useEffect(() => {
    onRead(open);
  }, [open, shown.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Braces matter: newer browsers return a Promise from scrollIntoView, which React would take for a cleanup.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [open, shown.length]);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend({ id: newId(), from: meId, to: open, text: t, createdAt: Date.now() });
    setText('');
  };
  const time = (ts: number) => {
    const d = new Date(ts);
    const hm = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    return dateKey(d) === dateKey(now) ? hm : `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })} ${hm}`;
  };
  const conversations: [string, string][] = [[GENERAL_CHAT, 'Generale'], ...others.map(e => [e.id, e.name] as [string, string])];

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Messenger</h1>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6 flex gap-4 min-h-0">
        <nav aria-label="Conversazioni" className={`${panel} w-64 shrink-0 p-2 overflow-y-auto hidden sm:block`}>
          {conversations.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setOpen(id)}
              aria-current={open === id ? 'true' : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-left ${open === id ? 'bg-paper font-semibold' : 'hover:bg-paper'}`}
            >
              {id === GENERAL_CHAT ? (
                <span className="w-7 h-7 rounded-full bg-[#2fc6f6] text-white flex items-center justify-center"><Users className="w-4 h-4" aria-hidden /></span>
              ) : (
                <Avatar name={label} />
              )}
              <span className="flex-1 truncate">{label}</span>
              {unread[id] ? <span className="min-w-5 h-5 px-1 rounded-full bg-[#ff5752] text-white text-xs flex items-center justify-center">{unread[id]}</span> : null}
            </button>
          ))}
          {others.length === 0 && <p className="px-2.5 py-2 text-sm text-ink-2">Aggiungi i colleghi in Dipendenti per scrivere loro in privato.</p>}
        </nav>

        <section aria-label={`Conversazione: ${conversations.find(c => c[0] === open)?.[1]}`} className={`${panel} flex-1 min-w-0 flex flex-col`}>
          <select aria-label="Conversazione" value={open} onChange={e => setOpen(e.target.value)} className="sm:hidden m-2 h-10 px-2 rounded border border-line">
            {conversations.map(([id, label]) => <option key={id} value={id}>{label}{unread[id] ? ` (${unread[id]})` : ''}</option>)}
          </select>
          <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[50vh]">
            {shown.length === 0 && <p className="text-ink-2">{open === GENERAL_CHAT ? 'Nessun messaggio: scrivi qualcosa a tutto l\'ufficio.' : `Nessun messaggio con ${nameOf(open)}.`}</p>}
            {shown.map(m => {
              const mine = m.from === meId;
              return (
                <div key={m.id} className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                  {!mine && <Avatar name={nameOf(m.from)} />}
                  <div className={`max-w-[75%] rounded-lg px-3 py-2 ${mine ? 'bg-[#d8f3ff]' : 'bg-paper'}`}>
                    {!mine && open === GENERAL_CHAT && <p className="text-sm font-semibold text-link">{nameOf(m.from)}</p>}
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <p className="text-xs text-muted text-right">{time(m.createdAt)}</p>
                  </div>
                </div>
              );
            })}
            <div ref={bottom} />
          </div>
          <form onSubmit={send} className="border-t border-line p-2 flex gap-2">
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) send(e);
              }}
              rows={1}
              placeholder="Scrivi un messaggio… (Invio per mandare, Maiusc+Invio per andare a capo)"
              aria-label="Messaggio"
              className="flex-1 min-h-10 max-h-40 px-3 py-2 rounded border border-line resize-y"
            />
            <button disabled={!text.trim()} className="h-10 px-4 rounded bg-go text-white font-semibold flex items-center gap-1.5 disabled:opacity-50">
              <Send className="w-4 h-4" aria-hidden /> Invia
            </button>
          </form>
        </section>
      </main>
    </>
  );
}
