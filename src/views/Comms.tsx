// Comunicazioni: one's own mailbox (read and write, with CRM documents attached) and grant alerts from BandiMatch sent on a chosen day.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Inbox, Send, PenLine, Paperclip, Reply, Settings2, RefreshCw, CalendarClock, Trash2, ExternalLink } from 'lucide-react';
import { api } from '../api.ts';
import { dateKey, newId, type Doc } from '../logic.ts';
import type { Company } from '../crm.ts';
import { Modal, Field, field, primaryBtn, ghostBtn, glassBtn, panel, pageHeader, pageTitle } from '../ui.tsx';

export interface GrantInfo { id: string; title: string; ente: string | null; deadline: string | null; url: string | null }
/** A grant alert: emailed to each company on `sendOn` from its author's mailbox; only the server marks it sent. */
export interface BandoAlert {
  id: string;
  userId: string; // whose mailbox sends it
  ownerId: string; // employee, for display
  status: 'programmato' | 'inviato' | 'errore';
  sendOn: string; // "YYYY-MM-DD", from 8:00
  grant: GrantInfo;
  companyIds: string[];
  docIds: string[];
  subject: string;
  body: string; // "{azienda}" becomes the company name
  results?: { companyId: string; to: string; ok: boolean; error?: string }[];
  error?: string;
  sentAt?: number;
}
interface Match extends GrantInfo { aid_type: string | null; score: number; motivi: string[] }

type Folder = 'inbox' | 'sent';
interface Summary { uid: number; from: string; to: string; subject: string; date: string; seen: boolean; attachments: boolean }
interface Message extends Summary { cc: string; messageId: string; text: string; html: string; files: { index: number; name: string; type: string; size: number }[] }
interface Account { email: string; name: string; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; user: string }
interface Draft { to: string; cc: string; subject: string; text: string; docIds: string[]; inReplyTo?: string }

const PROVIDERS: { label: string; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; note?: string }[] = [
  { label: 'Gmail', imapHost: 'imap.gmail.com', imapPort: 993, smtpHost: 'smtp.gmail.com', smtpPort: 465, note: 'Serve una «password per le app»: myaccount.google.com › Sicurezza › Verifica in due passaggi › Password per le app.' },
  { label: 'Outlook / Microsoft 365', imapHost: 'outlook.office365.com', imapPort: 993, smtpHost: 'smtp.office365.com', smtpPort: 587 },
  { label: 'Aruba', imapHost: 'imaps.aruba.it', imapPort: 993, smtpHost: 'smtps.aruba.it', smtpPort: 465 },
  { label: 'Libero', imapHost: 'imapmail.libero.it', imapPort: 993, smtpHost: 'smtp.libero.it', smtpPort: 465 },
  { label: 'Altro', imapHost: '', imapPort: 993, smtpHost: '', smtpPort: 465 },
];
const splitEmails = (s: string) => s.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
const when = (iso: string) => {
  const d = new Date(iso);
  return dateKey(d) === dateKey(new Date()) ? d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
};
const itDate = (k: string | null) => (k ? new Date(`${k.slice(0, 10)}T12:00:00`).toLocaleDateString('it-IT') : 'senza scadenza');

// ---- Mailbox ----

export function Mailbox({ docs, signature }: { docs: Doc[]; signature: string }) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [editAccount, setEditAccount] = useState(false);
  const [folder, setFolder] = useState<Folder>('inbox');
  const [list, setList] = useState<Summary[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Message | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    api<{ account: Account | null }>('/api/mail/account').then(r => setAccount(r.account), e => setError((e as Error).message));
  }, [reload]);
  useEffect(() => {
    if (!account) return;
    let live = true;
    setList(null);
    setError('');
    api<{ messages: Summary[] }>(`/api/mail/${folder}`).then(r => live && setList(r.messages), e => live && setError((e as Error).message));
    return () => { live = false; };
  }, [account, folder, reload]);

  const read = async (m: Summary) => {
    setError('');
    try {
      setOpen(await api<Message>(`/api/mail/${folder}/${m.uid}`));
      setList(l => l && l.map(x => (x.uid === m.uid ? { ...x, seen: true } : x)));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const withSignature = (text: string) => (signature.trim() ? `${text}\n\n${signature.trim()}` : text);
  const reply = (m: Message) =>
    setDraft({
      to: /<([^>]+)>/.exec(m.from)?.[1] ?? m.from, cc: '', subject: /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`, docIds: [], inReplyTo: m.messageId || undefined,
      text: withSignature('') + `\n\nIl ${new Date(m.date).toLocaleString('it-IT')}, ${m.from} ha scritto:\n` + m.text.split('\n').map(l => `> ${l}`).join('\n'),
    });

  if (account === undefined) return <Page title="Posta">{error ? <p className="text-white">{error}</p> : <p className="text-white/85">Carico…</p>}</Page>;
  if (!account || editAccount) {
    return (
      <Page title="Posta">
        <AccountForm current={account} onDone={() => { setEditAccount(false); setReload(n => n + 1); }} onCancel={account ? () => setEditAccount(false) : undefined} />
      </Page>
    );
  }
  return (
    <Page
      title="Posta"
      actions={
        <>
          <button onClick={() => setDraft({ to: '', cc: '', subject: '', text: withSignature(''), docIds: [] })} className={primaryBtn}>
            <PenLine className="w-4 h-4" aria-hidden /> Scrivi
          </button>
          <div role="group" aria-label="Cartella" className="glass rounded p-1 flex gap-1">
            {([['inbox', 'In arrivo', Inbox], ['sent', 'Inviate', Send]] as const).map(([f, label, Icon]) => (
              <button key={f} onClick={() => { setFolder(f); setOpen(null); }} aria-pressed={folder === f} className={`h-8 px-3 rounded font-semibold flex items-center gap-1.5 ${folder === f ? 'bg-white text-ink shadow-sm' : 'text-white hover:bg-white/15'}`}>
                <Icon className="w-4 h-4" aria-hidden /> {label}
              </button>
            ))}
          </div>
          <button onClick={() => setReload(n => n + 1)} className={glassBtn} aria-label="Aggiorna"><RefreshCw className="w-4 h-4" aria-hidden /></button>
          <button onClick={() => setEditAccount(true)} className={`${glassBtn} ml-auto`}><Settings2 className="w-4 h-4" aria-hidden /> {account.email}</button>
        </>
      }
    >
      {error && <p role="alert" className={`${panel} mb-3 p-3 text-late font-semibold`}>{error}</p>}
      <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4">
        <ul className={`${panel} divide-y divide-line self-start max-h-[75vh] overflow-y-auto`} aria-label={folder === 'inbox' ? 'Email ricevute' : 'Email inviate'}>
          {list === null && !error && <li className="p-4 text-ink-2">Carico le email…</li>}
          {list?.length === 0 && <li className="p-4 text-ink-2">Nessuna email.</li>}
          {list?.map(m => (
            <li key={m.uid}>
              <button onClick={() => void read(m)} aria-current={open?.uid === m.uid} className={`w-full text-left p-3 hover:bg-paper ${open?.uid === m.uid ? 'bg-paper' : ''}`}>
                <span className="flex items-baseline gap-2">
                  <span className={`flex-1 truncate ${m.seen ? 'text-ink' : 'font-bold text-ink'}`}>{folder === 'inbox' ? m.from : `A: ${m.to}`}</span>
                  {m.attachments && <Paperclip className="w-3.5 h-3.5 text-ink-2 shrink-0" aria-label="con allegati" />}
                  <span className="text-sm text-ink-2 shrink-0 tabular-nums">{when(m.date)}</span>
                </span>
                <span className={`block truncate text-sm ${m.seen ? 'text-ink-2' : 'font-semibold text-ink'}`}>{m.subject || '(senza oggetto)'}</span>
              </button>
            </li>
          ))}
        </ul>
        {open ? (
          <article className={`${panel} p-4 sm:p-5 space-y-3 min-w-0`}>
            <div className="flex items-start gap-2">
              <h2 className="text-xl font-semibold flex-1 min-w-0 break-words">{open.subject || '(senza oggetto)'}</h2>
              <button onClick={() => reply(open)} className={primaryBtn}><Reply className="w-4 h-4" aria-hidden /> Rispondi</button>
            </div>
            <dl className="text-sm text-ink-2 grid grid-cols-[auto_1fr] gap-x-2">
              <dt>Da</dt><dd className="text-ink break-words">{open.from}</dd>
              <dt>A</dt><dd className="break-words">{open.to}</dd>
              {open.cc && <><dt>Cc</dt><dd className="break-words">{open.cc}</dd></>}
              <dt>Data</dt><dd>{new Date(open.date).toLocaleString('it-IT')}</dd>
            </dl>
            {open.files.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="Allegati">
                {open.files.map(f => (
                  <li key={f.index}>
                    <a href={`/api/mail/${folder}/${open.uid}/files/${f.index}`} className="inline-flex items-center gap-1.5 rounded border border-line px-2 py-1 text-sm hover:bg-paper">
                      <Paperclip className="w-3.5 h-3.5" aria-hidden /> {f.name} <span className="text-ink-2">({Math.ceil(f.size / 1024)} KB)</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {/* The email's own HTML, without scripts or access to the CRM; remote images stay blocked. */}
            {open.html ? (
              <iframe title="Testo dell'email" sandbox="" srcDoc={open.html} className="w-full h-[55vh] rounded border border-line bg-white" />
            ) : (
              <pre className="whitespace-pre-wrap break-words font-sans text-ink">{open.text}</pre>
            )}
          </article>
        ) : (
          <p className="hidden lg:block text-white/85 p-4">Scegli un'email da leggere.</p>
        )}
      </div>
      {draft && <Compose draft={draft} docs={docs} onClose={() => setDraft(null)} onSent={() => { setDraft(null); if (folder === 'sent') setReload(n => n + 1); }} />}
    </Page>
  );
}

function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>{title}</h1>
        {actions}
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6">{children}</main>
    </>
  );
}

function AccountForm({ current, onDone, onCancel }: { current: Account | null; onDone: () => void; onCancel?: () => void }) {
  const preset = PROVIDERS.find(x => x.imapHost === current?.imapHost) ?? (current ? PROVIDERS[PROVIDERS.length - 1] : PROVIDERS[0]);
  const [provider, setProvider] = useState(preset.label);
  const [a, setA] = useState<Account & { pass: string }>({
    email: current?.email ?? '', name: current?.name ?? '', user: current?.user ?? '', pass: '',
    imapHost: current?.imapHost ?? preset.imapHost, imapPort: current?.imapPort ?? preset.imapPort, smtpHost: current?.smtpHost ?? preset.smtpHost, smtpPort: current?.smtpPort ?? preset.smtpPort,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const p = PROVIDERS.find(x => x.label === provider)!;
  const set = (patch: Partial<typeof a>) => setA(x => ({ ...x, ...patch }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/mail/account', { method: 'PUT', body: { ...a, user: a.user || a.email } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async () => {
    if (!confirm('Scollegare la casella? La password salvata viene cancellata dal CRM.')) return;
    await api('/api/mail/account', { method: 'DELETE' }).catch(() => {});
    onDone();
  };
  return (
    <form onSubmit={e => void submit(e)} className={`${panel} p-4 sm:p-6 max-w-2xl space-y-4 text-ink`}>
      <h2 className="text-xl font-semibold">{current ? 'La tua casella email' : 'Collega la tua casella email'}</h2>
      <p className="text-ink-2">Le email si leggono e si inviano dal tuo account. Lo vedi solo tu; la password resta sul server del CRM, cifrata.</p>
      <Field label="Provider">
        <select value={provider} onChange={e => { const n = PROVIDERS.find(x => x.label === e.target.value)!; setProvider(n.label); set({ imapHost: n.imapHost, imapPort: n.imapPort, smtpHost: n.smtpHost, smtpPort: n.smtpPort }); }} className={field}>
          {PROVIDERS.map(x => <option key={x.label}>{x.label}</option>)}
        </select>
      </Field>
      {p.note && <p className="text-sm rounded bg-paper p-3">{p.note}</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Indirizzo email"><input type="email" required value={a.email} onChange={e => set({ email: e.target.value })} className={field} autoComplete="email" /></Field>
        <Field label="Nome mostrato a chi riceve"><input value={a.name} onChange={e => set({ name: e.target.value })} className={field} /></Field>
        <Field label={current ? 'Password (lascia vuoto per non cambiarla)' : 'Password'}>
          <input type="password" required={!current} value={a.pass} onChange={e => set({ pass: e.target.value })} className={field} autoComplete="new-password" />
        </Field>
        <Field label="Nome utente (se diverso dall'email)"><input value={a.user} onChange={e => set({ user: e.target.value })} className={field} placeholder={a.email} /></Field>
      </div>
      {provider === 'Altro' && (
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Field label="Server in arrivo (IMAP)"><input required value={a.imapHost} onChange={e => set({ imapHost: e.target.value })} className={field} placeholder="imap.esempio.it" /></Field>
          <Field label="Porta"><select value={a.imapPort} onChange={e => set({ imapPort: Number(e.target.value) })} className={field}><option>993</option><option>143</option></select></Field>
          <Field label="Server in uscita (SMTP)"><input required value={a.smtpHost} onChange={e => set({ smtpHost: e.target.value })} className={field} placeholder="smtp.esempio.it" /></Field>
          <Field label="Porta"><select value={a.smtpPort} onChange={e => set({ smtpPort: Number(e.target.value) })} className={field}><option>465</option><option>587</option></select></Field>
        </div>
      )}
      {error && <p role="alert" className="text-late font-semibold">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Provo la connessione…' : current ? 'Salva' : 'Collega'}</button>
        {onCancel && <button type="button" onClick={onCancel} className={ghostBtn}>Annulla</button>}
        {current && <button type="button" onClick={() => void disconnect()} className={`${ghostBtn} ml-auto text-late`}>Scollega</button>}
      </div>
    </form>
  );
}

/** Choosing CRM documents to attach. */
function DocPicker({ docs, value, onChange }: { docs: Doc[]; value: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState('');
  const shown = docs.filter(d => !q || d.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm text-ink-2">Allegati dai documenti del CRM {value.length > 0 && `(${value.length})`}</legend>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map(id => (
            <li key={id}>
              <button type="button" onClick={() => toggle(id)} className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-0.5 text-sm hover:bg-line" aria-label={`Togli ${docs.find(d => d.id === id)?.name ?? id}`}>
                <Paperclip className="w-3.5 h-3.5" aria-hidden /> {docs.find(d => d.id === id)?.name ?? id} ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca un documento…" className={field} aria-label="Cerca un documento da allegare" />
      {q && (
        <ul className="max-h-48 overflow-y-auto rounded border border-line divide-y divide-line">
          {shown.length === 0 && <li className="p-2 text-ink-2">Nessun documento.</li>}
          {shown.map(d => (
            <li key={d.id}>
              <label className="flex items-center gap-2 p-2 hover:bg-paper cursor-pointer">
                <input type="checkbox" checked={value.includes(d.id)} onChange={() => toggle(d.id)} className="w-4 h-4" />
                <span className="flex-1 truncate">{d.name}</span>
                <span className="text-sm text-ink-2">{Math.ceil(d.size / 1024)} KB</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

function Compose({ draft, docs, onClose, onSent }: { draft: Draft; docs: Doc[]; onClose: () => void; onSent: () => void }) {
  const [d, setD] = useState(draft);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setD(x => ({ ...x, ...patch }));
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/mail/send', { method: 'POST', body: { to: splitEmails(d.to), cc: splitEmails(d.cc), subject: d.subject, text: d.text, docIds: d.docIds, inReplyTo: d.inReplyTo } });
      onSent();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal title="Nuova email" onClose={onClose} wide>
      <form onSubmit={e => void send(e)} className="space-y-3">
        <Field label="A (più indirizzi separati da virgola)"><input required value={d.to} onChange={e => set({ to: e.target.value })} className={field} /></Field>
        <Field label="Cc"><input value={d.cc} onChange={e => set({ cc: e.target.value })} className={field} /></Field>
        <Field label="Oggetto"><input required value={d.subject} onChange={e => set({ subject: e.target.value })} className={field} /></Field>
        <Field label="Testo"><textarea value={d.text} onChange={e => set({ text: e.target.value })} rows={12} className={`${field} h-auto py-2`} /></Field>
        <DocPicker docs={docs} value={d.docIds} onChange={docIds => set({ docIds })} />
        {error && <p role="alert" className="text-late font-semibold">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={primaryBtn}><Send className="w-4 h-4" aria-hidden /> {busy ? 'Invio…' : 'Invia'}</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
        </div>
      </form>
    </Modal>
  );
}

// ---- Grant alerts ----

const STATUS: Record<BandoAlert['status'], string> = { programmato: 'Programmato', inviato: 'Inviato', errore: 'Non inviato' };

export function BandiAlerts({ companies, docs, alerts, me, signature, readOnly, onSave, onDelete }: {
  companies: Company[];
  docs: Doc[];
  alerts: BandoAlert[];
  me: { userId: string; employeeId: string };
  signature: string;
  readOnly: boolean;
  onSave: (a: BandoAlert) => void;
  onDelete: (id: string) => void;
}) {
  const [matches, setMatches] = useState<{ companyId: string; matches: Match[] }[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [edit, setEdit] = useState<BandoAlert | null>(null);
  useEffect(() => {
    setError('');
    api<{ results: { companyId: string; matches: Match[] }[] }>('/api/bandi/matches').then(r => setMatches(r.results), e => setError((e as Error).message));
  }, [reload]);

  const companyById = new Map(companies.map(c => [c.id, c]));
  // One row per grant, with the companies it fits.
  const grants = new Map<string, { grant: Match; companyIds: string[] }>();
  for (const r of matches ?? []) {
    for (const m of r.matches) {
      const g = grants.get(m.id) ?? { grant: m, companyIds: [] };
      if (!g.companyIds.includes(r.companyId)) g.companyIds.push(r.companyId);
      grants.set(m.id, g);
    }
  }
  const rows = [...grants.values()].sort((a, b) => (a.grant.deadline ?? '9999').localeCompare(b.grant.deadline ?? '9999'));
  const mine = alerts.filter(a => a.userId === me.userId || a.ownerId === me.employeeId).sort((a, b) => b.sendOn.localeCompare(a.sendOn));
  const tomorrow = dateKey(new Date(Date.now() + 86_400_000));
  const newAlert = (grant: Match, companyIds: string[]): BandoAlert => ({
    id: newId(), userId: me.userId, ownerId: me.employeeId, status: 'programmato', sendOn: tomorrow, companyIds, docIds: [],
    grant: { id: grant.id, title: grant.title, ente: grant.ente, deadline: grant.deadline, url: grant.url },
    subject: `Bando: ${grant.title}`.slice(0, 200),
    body:
      `Gentile {azienda},\n\nle segnaliamo un bando che può interessare la sua impresa:\n\n${grant.title}` +
      `${grant.ente ? `\nEnte: ${grant.ente}` : ''}\nScadenza: ${itDate(grant.deadline)}${grant.url ? `\nDettagli: ${grant.url}` : ''}` +
      `\n\nSe vuole partecipare ci contatti: la aiutiamo noi con la domanda.${signature.trim() ? `\n\n${signature.trim()}` : ''}`,
  });

  return (
    <Page
      title="Avvisi bandi"
      actions={<button onClick={() => setReload(n => n + 1)} className={glassBtn}><RefreshCw className="w-4 h-4" aria-hidden /> Aggiorna da BandiMatch</button>}
    >
      <section className="space-y-2 mb-6" aria-labelledby="programmati">
        <h2 id="programmati" className="text-lg font-semibold text-white">I tuoi avvisi</h2>
        {mine.length === 0 ? (
          <p className="text-white/85">Nessun avviso. Scegli un bando qui sotto e programma l'invio ai clienti.</p>
        ) : (
          <ul className={`${panel} divide-y divide-line`}>
            {mine.map(a => {
              const ok = a.results?.filter(r => r.ok).length ?? 0;
              return (
                <li key={a.id} className="p-3 flex flex-wrap items-center gap-3">
                  <CalendarClock className="w-5 h-5 text-ink-2" aria-hidden />
                  <div className="flex-1 min-w-52">
                    <p className="font-semibold">{a.grant.title}</p>
                    <p className="text-sm text-ink-2">
                      {a.status === 'programmato' ? `Parte il ${itDate(a.sendOn)} dalle 8:00` : `${STATUS[a.status]}${a.sentAt ? ` il ${new Date(a.sentAt).toLocaleDateString('it-IT')}` : ''}`}
                      {' · '}
                      {a.results?.length ? `${ok} di ${a.companyIds.length} email partite` : `${a.companyIds.length} aziende`}
                      {a.docIds.length > 0 && ` · ${a.docIds.length} allegati`}
                    </p>
                    {a.error && <p className="text-sm text-late">{a.error}</p>}
                    {a.results?.some(r => !r.ok) && (
                      <details className="text-sm">
                        <summary className="cursor-pointer text-late">Non inviate: {a.results.filter(r => !r.ok).length}</summary>
                        <ul className="mt-1 space-y-0.5">
                          {a.results.filter(r => !r.ok).map(r => <li key={r.companyId}>{companyById.get(r.companyId)?.name ?? r.companyId}: {r.error}</li>)}
                        </ul>
                      </details>
                    )}
                  </div>
                  <span className={`text-sm font-semibold rounded-full px-2 py-0.5 ${a.status === 'inviato' ? 'bg-[#e3f5ea] text-go' : a.status === 'errore' ? 'bg-[#fde8e8] text-late' : 'bg-paper text-ink'}`}>{STATUS[a.status]}</span>
                  {a.status === 'programmato' && !readOnly && <button onClick={() => setEdit(a)} className={ghostBtn}>Modifica</button>}
                  {!readOnly && (
                    <button onClick={() => confirm(a.status === 'programmato' ? "Annullare l'avviso? Non verrà inviato." : "Togliere l'avviso dall'elenco?") && onDelete(a.id)} className="p-2 rounded text-ink-2 hover:bg-paper" aria-label={`Elimina l'avviso ${a.grant.title}`}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-2" aria-labelledby="bandi-adatti">
        <h2 id="bandi-adatti" className="text-lg font-semibold text-white">Bandi adatti ai tuoi clienti</h2>
        {error && <p role="alert" className={`${panel} p-3 text-late font-semibold`}>{error}</p>}
        {!error && matches === null && <p className="text-white/85">Chiedo a BandiMatch…</p>}
        {matches && rows.length === 0 && <p className="text-white/85">Nessun bando aperto per le aziende del CRM. BandiMatch riconosce i clienti dalla partita IVA o dal codice fiscale.</p>}
        {rows.length > 0 && (
          <ul className={`${panel} divide-y divide-line`}>
            {rows.map(({ grant, companyIds }) => (
              <li key={grant.id} className="p-3 flex flex-wrap items-start gap-3">
                <div className="flex-1 min-w-60">
                  <p className="font-semibold">
                    {grant.title}
                    {grant.url && <a href={grant.url} target="_blank" rel="noopener noreferrer" className="inline-flex ml-1.5 align-middle text-link" aria-label="Apri il bando"><ExternalLink className="w-4 h-4" /></a>}
                  </p>
                  <p className="text-sm text-ink-2">{[grant.ente, `scadenza ${itDate(grant.deadline)}`, grant.aid_type].filter(Boolean).join(' · ')}</p>
                  <p className="text-sm mt-1">{companyIds.map(id => companyById.get(id)?.name ?? id).join(', ')}</p>
                </div>
                {!readOnly && <button onClick={() => setEdit(newAlert(grant, companyIds))} className={primaryBtn}><CalendarClock className="w-4 h-4" aria-hidden /> Programma avviso</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {edit && (
        <AlertDialog
          alert={edit}
          candidates={[...new Set([...(grants.get(edit.grant.id)?.companyIds ?? []), ...edit.companyIds])].map(id => companyById.get(id)).filter((c): c is Company => Boolean(c))}
          docs={docs}
          onClose={() => setEdit(null)}
          onSave={a => { onSave(a); setEdit(null); }}
        />
      )}
    </Page>
  );
}

function AlertDialog({ alert, candidates, docs, onClose, onSave }: { alert: BandoAlert; candidates: Company[]; docs: Doc[]; onClose: () => void; onSave: (a: BandoAlert) => void }) {
  const [a, setA] = useState(alert);
  const set = (patch: Partial<BandoAlert>) => setA(x => ({ ...x, ...patch }));
  const reach = (c: Company) => c.email || c.pec || '';
  const toggle = (id: string) => set({ companyIds: a.companyIds.includes(id) ? a.companyIds.filter(x => x !== id) : [...a.companyIds, id] });
  return (
    <Modal title="Programma l'avviso" onClose={onClose} wide>
      <form onSubmit={e => { e.preventDefault(); if (a.companyIds.length) onSave(a); }} className="space-y-4">
        <p className="font-semibold">{a.grant.title}</p>
        <fieldset>
          <legend className="text-sm text-ink-2 mb-1">A chi (un'email per azienda, all'email aziendale o alla PEC)</legend>
          <ul className="max-h-52 overflow-y-auto rounded border border-line divide-y divide-line">
            {candidates.map(c => (
              <li key={c.id}>
                <label className="flex items-center gap-2 p-2 hover:bg-paper cursor-pointer">
                  <input type="checkbox" checked={a.companyIds.includes(c.id)} onChange={() => toggle(c.id)} className="w-4 h-4" />
                  <span className="flex-1">{c.name}</span>
                  <span className={`text-sm ${reach(c) ? 'text-ink-2' : 'text-late'}`}>{reach(c) || 'nessuna email: non riceverà'}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <Field label="Giorno di invio (parte dalle 8:00)">
          <input type="date" required min={dateKey(new Date())} value={a.sendOn} onChange={e => set({ sendOn: e.target.value })} className={field} />
        </Field>
        <Field label="Oggetto"><input required value={a.subject} onChange={e => set({ subject: e.target.value })} className={field} /></Field>
        <Field label="Testo ({azienda} diventa il nome di ogni cliente)"><textarea required value={a.body} onChange={e => set({ body: e.target.value })} rows={11} className={`${field} h-auto py-2`} /></Field>
        <DocPicker docs={docs} value={a.docIds} onChange={docIds => set({ docIds })} />
        <p className="text-sm text-ink-2">Parte dalla tua casella email, che deve essere collegata in Posta.</p>
        <div className="flex gap-2">
          <button type="submit" disabled={!a.companyIds.length} className={primaryBtn}><CalendarClock className="w-4 h-4" aria-hidden /> Programma</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
        </div>
      </form>
    </Modal>
  );
}
