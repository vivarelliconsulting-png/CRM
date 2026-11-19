import { useRef, useState, type ReactNode } from 'react';
import { Trash2, Upload, KeyRound, Mail, Phone } from 'lucide-react';
import { BackupSection, LogSection } from './BackupLog.tsx';
import { VAT_RATES, TASK_COLUMNS, dateKey, blankClient, formatEuro, type Deal, type DocLayout, type Employee, type Product, type Settings, type Task } from './logic.ts';
import { efficiency } from './crm.ts';
import { api } from './api.ts';
import { DEFAULT_INVOICE_NOTE, DocSheet } from './QuoteView.tsx';
import { INVOICE_EMAIL_FIELDS, DEFAULT_INVOICE_EMAIL_SUBJECT, DEFAULT_INVOICE_EMAIL_BODY } from './billing.ts';
import { Modal, SidePanel, Field, field, primaryBtn, ghostBtn, Avatar } from './ui.tsx';

const deleteBtn = 'ml-auto h-10 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5';

export function SettingsDialog({ settings, admin, onSave, onEditFields, onClose }: {
  settings: Settings; admin: boolean; onSave: (s: Settings) => void; onEditFields: () => void; onClose: () => void;
}) {
  const [d, setD] = useState(settings);
  const set = (key: keyof Settings, value: string) => setD(s => ({ ...s, [key]: value }));
  const [query, setQuery] = useState('');
  // Teamleader's "Cerca nelle impostazioni": hides the sections whose words do not match.
  const hit = (words: string) => words.toLowerCase().includes(query.trim().toLowerCase());
  return (
    <Modal title="Impostazioni" onClose={onClose}>
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Cerca nelle impostazioni" aria-label="Cerca nelle impostazioni" className={`${field} mb-4`} />
      {admin ? (
      <form onSubmit={e => { e.preventDefault(); onSave(d); }} className="space-y-5">
        <fieldset hidden={!hit('dati azienda società informazioni societarie ragione sociale indirizzo partita iva iban email telefono note preventivo fattura testo')}>
          <legend className="font-semibold text-lg">Dati azienda per preventivi e fatture</legend>
          <div className="mt-2 grid sm:grid-cols-2 gap-3">
            <Field label="Ragione sociale" className="sm:col-span-2"><input value={d.companyName} onChange={e => set('companyName', e.target.value)} className={field} /></Field>
            <Field label="Indirizzo" className="sm:col-span-2"><textarea rows={2} value={d.address} onChange={e => set('address', e.target.value)} className={`${field} h-auto py-2`} /></Field>
            <Field label="Partita IVA"><input value={d.vat} onChange={e => set('vat', e.target.value)} className={field} /></Field>
            <Field label="IBAN"><input value={d.iban} onChange={e => set('iban', e.target.value)} className={field} /></Field>
            <Field label="Email"><input type="email" value={d.email} onChange={e => set('email', e.target.value)} className={field} /></Field>
            <Field label="Telefono"><input type="tel" value={d.phone} onChange={e => set('phone', e.target.value)} className={field} /></Field>
            <Field label="Note in fondo al preventivo" className="sm:col-span-2"><textarea rows={2} value={d.quoteNotes} onChange={e => set('quoteNotes', e.target.value)} className={`${field} h-auto py-2`} /></Field>
            <Field label="Note in fondo alla fattura" className="sm:col-span-2"><textarea rows={2} value={d.invoiceNotes ?? DEFAULT_INVOICE_NOTE} onChange={e => set('invoiceNotes', e.target.value)} className={`${field} h-auto py-2`} /></Field>
          </div>
        </fieldset>
        <div hidden={!hit('layout documento logo colore carattere font piè di pagina stampa pdf')}>
          <LayoutSection settings={d} onChange={layout => setD(s => ({ ...s, layout }))} />
        </div>
        <fieldset hidden={!hit('email fatture modello oggetto messaggio invio firma')} className="border-t border-line pt-4">
          <legend className="font-semibold text-lg">Email delle fatture</legend>
          <p className="text-sm text-ink-2 mb-3">
            Il testo che «Invia per email» prepara nel tuo programma di posta. Puoi usare {INVOICE_EMAIL_FIELDS.join(' ')}. La firma è quella di ciascun dipendente, nella sua scheda.
          </p>
          <div className="grid gap-3">
            <Field label="Oggetto"><input value={d.invoiceEmailSubject ?? DEFAULT_INVOICE_EMAIL_SUBJECT} onChange={e => set('invoiceEmailSubject', e.target.value)} className={field} /></Field>
            <Field label="Messaggio"><textarea rows={6} value={d.invoiceEmailBody ?? DEFAULT_INVOICE_EMAIL_BODY} onChange={e => set('invoiceEmailBody', e.target.value)} className={`${field} h-auto py-2`} /></Field>
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>Salva impostazioni</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
          <button type="button" hidden={!hit('campi personalizzati elenchi tag fonti tipi')} onClick={onEditFields} className="ml-auto h-10 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper">
            Campi ed elenchi…
          </button>
        </div>
      </form>
      ) : (
        <p className="text-ink-2">I dati dell'azienda, i campi e gli elenchi li gestisce un amministratore. Qui puoi cambiare la tua password.</p>
      )}
      <div hidden={!hit('password sicurezza accesso login')}><PasswordSection /></div>
      {admin && <div hidden={!hit('backup esporta importa ripristina salvataggio dati')}><BackupSection /></div>}
      {admin && <div hidden={!hit('registro log attività modifiche accessi chi')}><LogSection /></div>}
    </Modal>
  );
}

/** Downscales an uploaded logo so it travels inside the settings (a few dozen KB). */
function readLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 600 / img.width, 240 / img.height);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error("il file non è un'immagine leggibile"));
    img.src = URL.createObjectURL(file);
  });
}

const SAMPLE = {
  kind: 'Preventivo' as const, number: '2026/12', date: dateKey(new Date()), dueDate: dateKey(new Date(Date.now() + 30 * 86400000)), subject: 'Esempio di preventivo',
  items: [{ productId: '', name: 'Consulenza', qty: 2, price: 450, vat: 22 }, { productId: '', name: 'Gestione social, mensile', qty: 1, price: 600, vat: 22 }],
};

const SAMPLE_CLIENT = { ...blankClient('Mario Rossi'), company: 'Cliente di esempio srl', vat: '01234567890' };

/** Teamleader's "Layout documento": logo, colour, font and footer of printed quotes and invoices, with a live preview. */
function LayoutSection({ settings, onChange }: { settings: Settings; onChange: (l: DocLayout) => void }) {
  const layout = settings.layout ?? {};
  const set = (patch: Partial<DocLayout>) => onChange({ ...layout, ...patch });
  const file = useRef<HTMLInputElement>(null);
  return (
    <fieldset className="border-t border-line pt-4">
      <legend className="font-semibold text-lg">Layout documento</legend>
      <p className="text-sm text-ink-2 mb-3">Come appaiono preventivi e fatture stampati o salvati in PDF.</p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
          {layout.logo ? <img src={layout.logo} alt="Logo attuale" className="h-14 max-w-48 object-contain border border-line rounded p-1" /> : <span className="text-ink-2">Nessun logo</span>}
          <button type="button" onClick={() => file.current?.click()} className="h-9 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
            <Upload className="w-4 h-4" aria-hidden /> {layout.logo ? 'Cambia logo' : 'Carica logo'}
          </button>
          {layout.logo && <button type="button" onClick={() => set({ logo: undefined })} className="h-9 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1]">Togli</button>}
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            className="hidden"
            onChange={async e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                set({ logo: await readLogo(f) });
              } catch (err) {
                alert(`Logo non caricato: ${(err as Error).message}.`);
              }
            }}
          />
        </div>
        <Field label="Colore del documento">
          <input type="color" value={layout.color || '#1f2329'} onChange={e => set({ color: e.target.value })} className="h-10 w-24 rounded border border-line bg-surface" />
        </Field>
        <Field label="Carattere">
          <select value={layout.font ?? 'sans'} onChange={e => set({ font: e.target.value as DocLayout['font'] })} className={field}>
            <option value="sans">Moderno (senza grazie)</option>
            <option value="serif">Classico (con grazie)</option>
          </select>
        </Field>
        <Field label="Piè di pagina" className="sm:col-span-2">
          <textarea rows={2} value={layout.footer ?? ''} onChange={e => set({ footer: e.target.value })} placeholder="Es. Vivarelli Consulting srl · Capitale sociale 10.000 € i.v. · REA LT-123456" className={`${field} h-auto py-2`} />
        </Field>
      </div>
      <p className="mt-3 mb-1 text-sm font-semibold text-ink-2">Anteprima</p>
      {/* The A4 sheet at 40%: wrapper sized to the scaled sheet so the dialog does not scroll sideways. */}
      <div className="border border-line rounded bg-paper overflow-hidden h-[130mm]" aria-hidden>
        <div className="origin-top-left scale-[0.4] w-[250%] pointer-events-none">
          <DocSheet doc={SAMPLE} client={SAMPLE_CLIENT} settings={settings} />
        </div>
      </div>
    </fieldset>
  );
}

/** White card of the employee panel: light title, divider, "modifica" on the right (Bitrix24's profile cards). */
function ProfileCard({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-surface text-ink p-6">
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-4 mb-4">
        <h3 className="text-xl">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Label above value, grey "il campo è vuoto" when empty. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-1.5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-lg">{children || <span className="text-muted">il campo è vuoto</span>}</dd>
    </div>
  );
}

type ProfileSection = 'contatti' | 'personali';

export function EmployeeDialog({ employee, isNew, assigned, tasks, deals, now, onOpenTask, onOpenDeal, onSave, onDelete, onClose }: {
  employee: Employee; isNew: boolean; assigned: number;
  tasks: Task[]; deals: Deal[]; now: Date; // to show this person's work
  onOpenTask: (t: Task) => void; onOpenDeal: (d: Deal) => void;
  onSave: (e: Employee) => void; onDelete: (id: string) => void; onClose: () => void;
}) {
  const [saved, setSaved] = useState(employee); // what the read-only cards show
  const [d, setD] = useState(employee);
  const [editing, setEditing] = useState<ProfileSection | null>(null); // a new employee is all form, see `open`
  const [tab, setTab] = useState<'generale' | 'incarichi' | 'affari' | 'efficienza'>('generale');
  const set = (key: keyof Employee, value: string) => setD(x => ({ ...x, [key]: value }));
  const open = (s: ProfileSection) => isNew || editing === s;
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const next = { ...d, name: d.name.trim() };
    onSave(next);
    setSaved(next);
    setD(next);
    setEditing(null);
  };
  const cancel = () => { setD(saved); setEditing(null); };
  // Tasks this person is on, with their part in each (Bitrix24's roles).
  const roleIn = (t: Task) => (t.assigneeId === employee.id ? 'Responsabile' : t.participantIds?.includes(employee.id) ? 'Partecipante' : t.observerIds?.includes(employee.id) ? 'Osservatore' : '');
  const mine = tasks.filter(roleIn).sort((a, b) => Number(a.status === 'fatto') - Number(b.status === 'fatto') || (a.due || '9999').localeCompare(b.due || '9999'));
  const openDeals = deals.filter(x => x.ownerId === employee.id && x.outcome === 'aperto');
  const eff = efficiency(tasks.filter(t => t.assigneeId === employee.id), now);
  const today = dateKey(now);
  const day = (s?: string) => (s ? new Date(`${s}T12:00`).toLocaleDateString('it-IT') : '');
  const row = 'w-full flex items-center gap-3 px-3 py-2.5 rounded text-left hover:bg-paper';
  const editLink = (s: ProfileSection) => !isNew && editing !== s && (
    <button type="button" onClick={() => { setD(saved); setEditing(s); }} className="text-muted hover:text-link hover:underline">modifica</button>
  );
  const buttons = (
    <div className="flex gap-2 pt-4">
      <button className={primaryBtn}>{isNew ? 'Crea dipendente' : 'Salva'}</button>
      <button type="button" onClick={isNew ? onClose : cancel} className={ghostBtn}>Annulla</button>
    </div>
  );

  const tabs = !isNew && (
    <div className="flex flex-wrap items-end gap-1" role="tablist" aria-label="Sezioni della scheda">
      {([['generale', 'Generale', ''], ['incarichi', 'Incarichi', `${mine.filter(t => t.status !== 'fatto').length}`], ['affari', 'Affari', `${openDeals.length}`], ['efficienza', 'Efficienza', `${eff.percent}%`]] as const).map(([key, label, badge]) => (
        <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
          className={`relative h-10 px-3.5 rounded-lg text-lg ${tab === key ? 'glass-on font-semibold' : 'hover:bg-white/10'}`}>
          {badge && <span className="absolute -top-3 left-3.5 text-xs font-semibold text-white/85">{badge}</span>}
          {label}
        </button>
      ))}
    </div>
  );
  const actions = !isNew && (
    <button
      type="button"
      onClick={() => confirm(`Eliminare ${employee.name}?${assigned ? ` I suoi ${assigned} tra affari e incarichi resteranno senza responsabile.` : ''}`) && onDelete(employee.id)}
      className="glass glass-hover h-9 px-3 rounded font-semibold flex items-center gap-1.5"
    >
      <Trash2 className="w-4 h-4" aria-hidden /> Elimina
    </button>
  );

  return (
    <SidePanel title={isNew ? 'Nuovo dipendente' : saved.name || 'Dipendente'} tabs={tabs} actions={actions} onClose={onClose}>
      {tab === 'generale' && (
        <div className="grid lg:grid-cols-[26rem_1fr] gap-5 items-start">
          <div className="space-y-5">
            <section className="relative rounded-xl bg-surface text-ink p-6 pt-12 flex flex-col items-center">
              <span className="absolute left-0 top-4 bg-[#2fc6f6] text-white text-xs font-bold uppercase tracking-wide pl-3 pr-5 py-1 [clip-path:polygon(0_0,100%_0,calc(100%-10px)_50%,100%_100%,0_100%)]">
                {saved.role || 'Dipendente'}
              </span>
              <Avatar name={saved.name || '?'} size={220} />
              {saved.department && <p className="mt-4 text-ink-2">{saved.department}</p>}
            </section>
            <section className="rounded-xl bg-surface text-ink px-6 py-4 flex flex-wrap gap-x-6 gap-y-2">
              {saved.email || saved.phone || saved.officePhone ? (
                <>
                  {saved.email && <a href={`mailto:${saved.email}`} className="inline-flex items-center gap-2 text-link hover:underline"><Mail className="w-4 h-4" aria-hidden />Scrivi</a>}
                  {saved.phone && <a href={`tel:${saved.phone}`} className="inline-flex items-center gap-2 text-link hover:underline"><Phone className="w-4 h-4" aria-hidden />Chiama</a>}
                  {saved.officePhone && <a href={`tel:${saved.officePhone}`} className="inline-flex items-center gap-2 text-link hover:underline"><Phone className="w-4 h-4" aria-hidden />Ufficio</a>}
                </>
              ) : <span className="text-muted">Nessun recapito</span>}
            </section>
            <ProfileCard title="Interessi">
              {saved.interests?.trim() ? (
                <ul className="flex flex-wrap gap-2">
                  {saved.interests.split(',').map(s => s.trim()).filter(Boolean).map(s => <li key={s} className="rounded-full border border-line px-3 py-1">{s}</li>)}
                </ul>
              ) : <p className="text-muted">Nessun interesse indicato: aggiungili da «Dettagli personali».</p>}
            </ProfileCard>
          </div>

          <form onSubmit={save} className="space-y-5">
            <ProfileCard title="Informazioni contatto" action={editLink('contatti')}>
              {open('contatti') ? (
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="Nome e cognome"><input required autoFocus value={d.name} onChange={e => set('name', e.target.value)} className={field} /></Field>
                  <Field label="Posizione"><input value={d.role} onChange={e => set('role', e.target.value)} placeholder="Es. Commerciale" className={field} /></Field>
                  <Field label="Reparto"><input value={d.department ?? ''} onChange={e => set('department', e.target.value)} placeholder="Es. Amministrazione" className={field} /></Field>
                  <Field label="E-mail"><input type="email" value={d.email} onChange={e => set('email', e.target.value)} className={field} /></Field>
                  <Field label="Cellulare"><input type="tel" value={d.phone} onChange={e => set('phone', e.target.value)} className={field} /></Field>
                  <Field label="Telefono ufficio"><input type="tel" value={d.officePhone ?? ''} onChange={e => set('officePhone', e.target.value)} className={field} /></Field>
                  <Field label="Città"><input value={d.city ?? ''} onChange={e => set('city', e.target.value)} className={field} /></Field>
                  <Field label="Sito o LinkedIn"><input type="url" value={d.website ?? ''} onChange={e => set('website', e.target.value)} placeholder="https://" className={field} /></Field>
                  {!isNew && <div className="sm:col-span-2">{buttons}</div>}
                </div>
              ) : (
                <dl className="grid sm:grid-cols-2 gap-x-6">
                  <Fact label="Nome e cognome">{saved.name}</Fact>
                  <Fact label="Posizione">{saved.role}</Fact>
                  <Fact label="E-mail">{saved.email && <a href={`mailto:${saved.email}`} className="text-link hover:underline">{saved.email}</a>}</Fact>
                  <Fact label="Reparto">{saved.department}</Fact>
                  <Fact label="Cellulare">{saved.phone && <a href={`tel:${saved.phone}`} className="text-link hover:underline">{saved.phone}</a>}</Fact>
                  <Fact label="Telefono ufficio">{saved.officePhone}</Fact>
                  <Fact label="Città">{saved.city}</Fact>
                  <Fact label="Sito o LinkedIn">{saved.website && <a href={saved.website} target="_blank" rel="noreferrer" className="text-link hover:underline break-all">{saved.website}</a>}</Fact>
                </dl>
              )}
            </ProfileCard>

            <ProfileCard title="Dettagli personali" action={editLink('personali')}>
              {open('personali') ? (
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="Data di nascita"><input type="date" value={d.birthday ?? ''} onChange={e => set('birthday', e.target.value)} className={field} /></Field>
                  <Field label="Data di assunzione"><input type="date" value={d.hiredAt ?? ''} onChange={e => set('hiredAt', e.target.value)} className={field} /></Field>
                  <Field label="Chi sei" className="sm:col-span-2">
                    <textarea rows={3} value={d.about ?? ''} onChange={e => set('about', e.target.value)} placeholder="Racconta qualcosa di te: di cosa ti occupi, cosa sai fare meglio…" className={`${field} h-auto py-2`} />
                  </Field>
                  <Field label="Interessi" className="sm:col-span-2"><input value={d.interests ?? ''} onChange={e => set('interests', e.target.value)} placeholder="Separati da virgola, es. SEO, fotografia, bandi" className={field} /></Field>
                  <Field label="Firma email" className="sm:col-span-2">
                    <textarea rows={3} value={d.signature ?? ''} onChange={e => set('signature', e.target.value)} placeholder={'Es. Luca Vivarelli\nVivarelli Consulting srl · 333 1234567'} className={`${field} h-auto py-2`} />
                  </Field>
                  <div className="sm:col-span-2">{buttons}</div>
                </div>
              ) : (
                <dl className="grid sm:grid-cols-2 gap-x-6">
                  <Fact label="Data di nascita">{day(saved.birthday)}</Fact>
                  <Fact label="Data di assunzione">{day(saved.hiredAt)}</Fact>
                  <div className="sm:col-span-2"><Fact label="Chi sei">{saved.about && <span className="whitespace-pre-line">{saved.about}</span>}</Fact></div>
                  <div className="sm:col-span-2"><Fact label="Firma email">{saved.signature && <span className="whitespace-pre-line">{saved.signature}</span>}</Fact></div>
                </dl>
              )}
            </ProfileCard>
          </form>
        </div>
      )}

      {tab === 'incarichi' && (
        <ProfileCard title="Incarichi">
          {mine.length === 0 ? <p className="text-muted">Nessun incarico.</p> : (
            <ul className="divide-y divide-line">
              {mine.map(t => {
                const late = t.status !== 'fatto' && Boolean(t.due) && t.due < today;
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => onOpenTask(t)} className={row}>
                      <span className={`flex-1 min-w-0 truncate font-semibold ${t.status === 'fatto' ? 'line-through text-ink-2' : 'text-link'}`}>{t.title}</span>
                      <span className="text-sm text-ink-2 whitespace-nowrap">{roleIn(t)}</span>
                      <span className="text-sm text-ink-2 whitespace-nowrap">{TASK_COLUMNS.find(c => c.id === t.status)?.name}</span>
                      <span className={`text-sm whitespace-nowrap tabular-nums w-24 text-right ${late ? 'text-late font-semibold' : 'text-ink-2'}`}>{day(t.due) || '—'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </ProfileCard>
      )}
      {tab === 'affari' && (
        <ProfileCard title="Affari aperti">
          {openDeals.length === 0 ? <p className="text-muted">Nessun affare aperto.</p> : (
            <ul className="divide-y divide-line">
              {openDeals.map(x => (
                <li key={x.id}>
                  <button type="button" onClick={() => onOpenDeal(x)} className={row}>
                    <span className="flex-1 min-w-0 truncate font-semibold text-link">{x.title}</span>
                    <span className="tabular-nums">{formatEuro(x.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ProfileCard>
      )}
      {tab === 'efficienza' && (
        <ProfileCard title="Efficienza">
          <dl className="grid sm:grid-cols-4 gap-3">
            {([['Efficienza', `${eff.percent}%`], ['Fatti', eff.done.length], ['Fatti in ritardo', eff.late.length], ['Scaduti da fare', eff.overdue.length]] as const).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-line p-4">
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="text-3xl font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-ink-2">Come in Incarichi › Efficienza: incarichi fatti entro la scadenza, su fatti più scaduti.</p>
        </ProfileCard>
      )}
    </SidePanel>
  );
}

export function ProductDialog({ product, isNew, onSave, onDelete, onClose }: {
  product: Product; isNew: boolean; onSave: (p: Product) => void; onDelete: (id: string) => void; onClose: () => void;
}) {
  const [d, setD] = useState(product);
  const set = <K extends keyof Product>(key: K, value: Product[K]) => setD(x => ({ ...x, [key]: value }));
  return (
    <Modal title={isNew ? 'Nuovo prodotto' : d.name || 'Prodotto'} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); onSave({ ...d, name: d.name.trim(), unit: d.unit.trim() }); }} className="space-y-5">
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Nome" className="sm:col-span-3"><input required autoFocus value={d.name} onChange={e => set('name', e.target.value)} className={field} /></Field>
          <Field label="Prezzo netto (€)"><input type="number" min="0" step="0.01" value={d.price} onChange={e => set('price', Math.max(0, Number(e.target.value) || 0))} className={field} /></Field>
          <Field label="IVA">
            <select value={d.vat} onChange={e => set('vat', Number(e.target.value))} className={field}>
              {VAT_RATES.map(r => <option key={r} value={r}>{r}%</option>)}
            </select>
          </Field>
          <Field label="Unità"><input value={d.unit} onChange={e => set('unit', e.target.value)} placeholder="pz, ore, mese" className={field} /></Field>
          <Field label="Descrizione" className="sm:col-span-3"><textarea rows={2} value={d.description} onChange={e => set('description', e.target.value)} className={`${field} h-auto py-2`} /></Field>
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={d.active} onChange={e => set('active', e.target.checked)} className="w-5 h-5 accent-[#2067b0]" />
          Disponibile nei nuovi affari
        </label>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={Boolean(d.stocked)} onChange={e => set('stocked', e.target.checked)} className="w-5 h-5 accent-[#2067b0]" />
            Gestisci la giacenza in magazzino
          </label>
          {d.stocked && (
            <label className="flex items-center gap-2">
              Scorta minima
              <input type="number" min="0" step="1" value={d.minStock ?? 0} onChange={e => set('minStock', Math.max(0, Number(e.target.value) || 0))} className={`${field} w-24`} />
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <button className={primaryBtn}>{isNew ? 'Crea prodotto' : 'Salva'}</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
          {!isNew && (
            <button type="button" onClick={() => confirm(`Eliminare "${product.name}"? Gli affari che lo contengono mantengono la loro riga.`) && onDelete(product.id)} className={deleteBtn}>
              <Trash2 className="w-4 h-4" aria-hidden /> Elimina
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

function PasswordSection() {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <form
      className="border-t border-line pt-4 mt-5"
      onSubmit={async e => {
        e.preventDefault();
        setMsg('');
        try {
          await api('/api/me/password', { method: 'POST', body: { current: cur, password: next } });
          setCur('');
          setNext('');
          setMsg('Password cambiata.');
        } catch (err) {
          setMsg((err as Error).message);
        }
      }}
    >
      <h3 className="font-semibold text-lg">La tua password</h3>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <Field label="Password attuale" className="flex-1 min-w-48">
          <input type="password" autoComplete="current-password" required value={cur} onChange={e => setCur(e.target.value)} className={field} />
        </Field>
        <Field label="Nuova password (almeno 8 caratteri)" className="flex-1 min-w-48">
          <input type="password" autoComplete="new-password" required minLength={8} value={next} onChange={e => setNext(e.target.value)} className={field} />
        </Field>
        <button className="h-10 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
          <KeyRound className="w-4 h-4" aria-hidden /> Cambia
        </button>
      </div>
      {msg && <p role="status" className="mt-2 text-ink-2">{msg}</p>}
    </form>
  );
}
