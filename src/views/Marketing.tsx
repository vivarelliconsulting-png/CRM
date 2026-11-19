import { useEffect, useState } from 'react';
import { Send, KeyRound } from 'lucide-react';
import type { Client, Employee } from '../logic.ts';
import { campaignRecipients, type Audience, type Campaign, type Company } from '../crm.ts';
import { useConfig } from '../config.tsx';
import { api } from '../api.ts';
import { panel, pageHeader, pageTitle, field, primaryBtn, ghostBtn, Field } from '../ui.tsx';

interface Props {
  clients: Client[];
  companies: Company[];
  employees: Employee[];
  campaigns: Campaign[];
  isAdmin: boolean;
}

type Sender = { name: string; email: string };

export function Marketing({ clients, companies, employees, campaigns, isAdmin }: Props) {
  const { lists } = useConfig();
  const [status, setStatus] = useState<{ configured: boolean; senders: Sender[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [key, setKey] = useState('');
  const [audience, setAudience] = useState<Audience>({ type: '', source: '', companyId: '' });
  const [draft, setDraft] = useState({ name: '', subject: '', text: '', sender: '' });

  const loadStatus = () =>
    api<{ configured: boolean; senders: Sender[] }>('/api/admin/marketing')
      .then(s => {
        setStatus(s);
        setError('');
      })
      .catch(e => setError((e as Error).message));
  useEffect(() => {
    if (isAdmin) loadStatus();
  }, [isAdmin]);

  const recipients = campaignRecipients(clients, audience);
  const withConsent = clients.filter(c => c.newsletter).length;
  const nameOf = (id: string) => employees.find(e => e.id === id)?.name ?? '';
  const history = [...campaigns].sort((a, b) => b.sentAt - a.sentAt);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const saveKey = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api('/api/admin/marketing/key', { method: 'POST', body: { key } });
      setKey('');
      await loadStatus();
    });
  };
  const sendCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    const sender = status?.senders.find(s => s.email === draft.sender);
    if (!sender || !confirm(`Inviare «${draft.subject}» a ${recipients.length} contatti adesso? L'invio non si può annullare.`)) return;
    run(async () => {
      const r = await api<{ recipients: number }>('/api/admin/marketing/send', {
        method: 'POST',
        body: { name: draft.name, subject: draft.subject, text: draft.text, sender, recipients: recipients.map(c => c.email.trim()) },
      });
      setDone(`Campagna inviata a ${r.recipients} contatti. Aperture e clic li trovi in Brevo.`);
      setDraft(d => ({ ...d, name: '', subject: '', text: '' }));
    });
  };

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Marketing</h1>
        <p className="text-white/85">Email ai contatti che hanno dato il consenso ({withConsent}).</p>
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6 grid lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <section className={`${panel} p-5 space-y-4`}>
          {!isAdmin ? (
            <p>Solo un amministratore può inviare campagne email. Qui sotto vedi quelle già inviate.</p>
          ) : !status ? (
            <p className="text-ink-2">{error || 'Controllo il collegamento con Brevo…'}</p>
          ) : !status.configured ? (
            <form onSubmit={saveKey} className="space-y-3">
              <h2 className="text-xl font-semibold">Collega Brevo</h2>
              <p className="text-ink-2">
                Le email partono dal tuo account Brevo, che gestisce anche disiscrizioni e statistiche. In Brevo apri
                <strong> Impostazioni › SMTP e API › Chiavi API</strong>, crea una chiave e incollala qui. Resta salvata solo sul server del CRM.
              </p>
              <Field label="Chiave API di Brevo">
                <input value={key} onChange={e => setKey(e.target.value)} required autoComplete="off" spellCheck={false} placeholder="xkeysib-…" className={field} />
              </Field>
              <button disabled={busy} className={`${primaryBtn} disabled:opacity-50`}><KeyRound className="w-4 h-4" aria-hidden /> Collega</button>
            </form>
          ) : (
            <form onSubmit={sendCampaign} className="space-y-4">
              <h2 className="text-xl font-semibold">Nuova campagna</h2>
              <fieldset className="grid sm:grid-cols-3 gap-3">
                <legend className="font-semibold mb-1">Destinatari</legend>
                <Field label="Tipo contatto">
                  <select value={audience.type} onChange={e => setAudience(a => ({ ...a, type: e.target.value }))} className={field}>
                    <option value="">Tutti</option>
                    {lists.contactType.map(t => <option key={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Origine">
                  <select value={audience.source} onChange={e => setAudience(a => ({ ...a, source: e.target.value }))} className={field}>
                    <option value="">Tutte</option>
                    {lists.source.map(t => <option key={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Azienda">
                  <select value={audience.companyId} onChange={e => setAudience(a => ({ ...a, companyId: e.target.value }))} className={field}>
                    <option value="">Tutte</option>
                    {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
              </fieldset>
              <p className={recipients.length ? 'text-ink' : 'text-late'}>
                <strong>{recipients.length}</strong> destinatari con consenso ed email valida.
                {withConsent === 0 && ' Nessun contatto ha ancora il consenso: spuntalo nella scheda del contatto.'}
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Nome della campagna (solo per te)">
                  <input value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} required maxLength={200} placeholder="Es. Novità di novembre" className={field} />
                </Field>
                <Field label="Mittente">
                  <select value={draft.sender} onChange={e => setDraft(d => ({ ...d, sender: e.target.value }))} required className={field}>
                    <option value="">Scegli…</option>
                    {status.senders.map(s => <option key={s.email} value={s.email}>{s.name} &lt;{s.email}&gt;</option>)}
                  </select>
                </Field>
              </div>
              {status.senders.length === 0 && <p className="text-late">Nessun mittente verificato in Brevo: aggiungilo in Brevo › Mittenti, domini e IP dedicati.</p>}
              <Field label="Oggetto">
                <input value={draft.subject} onChange={e => setDraft(d => ({ ...d, subject: e.target.value }))} required maxLength={200} className={field} />
              </Field>
              <Field label="Testo (una riga vuota separa i paragrafi; il link per disiscriversi viene aggiunto in fondo)">
                <textarea value={draft.text} onChange={e => setDraft(d => ({ ...d, text: e.target.value }))} required rows={10} className={`${field} h-auto py-2`} />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <button disabled={busy || !recipients.length} className={`${primaryBtn} disabled:opacity-50`}>
                  <Send className="w-4 h-4" aria-hidden /> {busy ? 'Invio in corso…' : `Invia a ${recipients.length}`}
                </button>
                <button type="button" onClick={() => run(async () => { await api('/api/admin/marketing/key', { method: 'POST', body: { key: '' } }); await loadStatus(); })} className={ghostBtn}>
                  Scollega Brevo
                </button>
              </div>
            </form>
          )}
          {error && status && <p role="alert" className="text-late">{error}</p>}
          {done && <p role="status" className="text-go font-semibold">{done}</p>}
        </section>

        <section className={`${panel} p-5`}>
          <h2 className="text-xl font-semibold mb-3">Campagne inviate</h2>
          {history.length === 0 && <p className="text-ink-2">Ancora nessuna.</p>}
          <ul className="space-y-3">
            {history.map(c => (
              <li key={c.id} className="border-b border-line pb-2 last:border-0">
                <p className="font-semibold">{c.subject}</p>
                <p className="text-sm text-ink-2">
                  {new Date(c.sentAt).toLocaleDateString('it-IT')} · {c.recipients} destinatari{nameOf(c.by) ? ` · ${nameOf(c.by)}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
