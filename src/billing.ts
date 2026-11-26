// Invoices and payments, custom fields, editable drop-down lists, user roles. Pure functions.
import { newId, dateKey, itemTotals, formatEuroCents, type Deal, type DealItem, type Settings } from './logic.ts';
import { LISTS } from './crm.ts';

// ---- Invoices -------------------------------------------------------------------

export interface Payment {
  id: string;
  date: string; // "YYYY-MM-DD"
  amount: number; // gross €
  method: string;
  note: string;
}

export interface Invoice {
  id: string;
  number: string; // '' while it is a draft
  dealId: string;
  companyId: string;
  clientId: string;
  date: string;
  dueDate: string;
  items: DealItem[];
  payments: Payment[];
  status: 'bozza' | 'emessa' | 'annullata';
  notes: string;
  createdAt: number;
}

/** Placeholders the invoice email template may use, shown next to the template in the settings. */
export const INVOICE_EMAIL_FIELDS = ['{numero}', '{data}', '{totale}', '{da_pagare}', '{scadenza}', '{cliente}', '{azienda}', '{iban}'];
export const DEFAULT_INVOICE_EMAIL_SUBJECT = 'Fattura n. {numero} di {azienda}';
export const DEFAULT_INVOICE_EMAIL_BODY =
  'Gentile {cliente},\n\nin allegato la fattura n. {numero} del {data}, di {totale}.\nLa scadenza del pagamento è il {scadenza}; IBAN per il bonifico: {iban}.\n\nCordiali saluti';

/** A mailto: link with the invoice email filled in from the settings' template, plus the sender's signature.
 *  shortcut: mailto cannot attach the PDF, the user attaches it by hand; upgrade to sending from the server if that gets tedious. */
export function invoiceMailto(inv: Invoice, to: { name: string; email: string }, settings: Settings, signature: string, now: Date) {
  const st = invoiceState(inv, now);
  const day = (d: string) => (d ? new Date(`${d}T12:00`).toLocaleDateString('it-IT') : '');
  const vars: Record<string, string> = {
    numero: inv.number, data: day(inv.date), totale: formatEuroCents(st.gross), da_pagare: formatEuroCents(st.due),
    scadenza: day(inv.dueDate), cliente: to.name, azienda: settings.companyName, iban: settings.iban,
  };
  const fill = (tpl: string) => tpl.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
  const body = fill(settings.invoiceEmailBody || DEFAULT_INVOICE_EMAIL_BODY) + (signature.trim() ? `\n\n${signature.trim()}` : '');
  return `mailto:${encodeURIComponent(to.email.trim()).replace('%40', '@')}?subject=${encodeURIComponent(fill(settings.invoiceEmailSubject || DEFAULT_INVOICE_EMAIL_SUBJECT))}&body=${encodeURIComponent(body)}`;
}

export const PAYMENT_METHODS = ['Bonifico', 'Contanti', 'Carta', 'Assegno', 'RiBa', 'Altro'];

export type InvoiceState = 'bozza' | 'da-incassare' | 'parziale' | 'pagata' | 'scaduta' | 'annullata';
export const INVOICE_STATE_LABELS: Record<InvoiceState, string> = {
  bozza: 'Bozza', 'da-incassare': 'Da incassare', parziale: 'Pagata in parte', pagata: 'Pagata', scaduta: 'Scaduta', annullata: 'Annullata',
};

const cents = (n: number) => Math.round(n * 100) / 100;

/** Totals and where the invoice stands: paid, partly paid, overdue (past due date and not fully paid)… */
export function invoiceState(inv: Invoice, now: Date) {
  const t = itemTotals(inv.items);
  const paid = cents(inv.payments.reduce((s, p) => s + p.amount, 0));
  const due = cents(Math.max(0, t.gross - paid));
  let state: InvoiceState;
  if (inv.status === 'annullata') state = 'annullata';
  else if (inv.status === 'bozza') state = 'bozza';
  else if (due === 0) state = 'pagata';
  else if (inv.dueDate && inv.dueDate < dateKey(now)) state = 'scaduta';
  else state = paid > 0 ? 'parziale' : 'da-incassare';
  return { ...t, paid, due, state };
}

/** A draft invoice for a deal: its product lines, or one line with its amount. Due in 30 days. */
export function invoiceFromDeal(deal: Deal, now: Date): Invoice {
  const today = dateKey(now);
  const items = deal.items.length ? deal.items.map(it => ({ ...it })) : [{ productId: '', name: deal.title, qty: 1, price: deal.amount, vat: 22 }];
  return {
    id: newId(), number: '', dealId: deal.id, companyId: deal.companyId ?? '', clientId: deal.clientId, date: today,
    dueDate: dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30)), items, payments: [], status: 'bozza', notes: '', createdAt: now.getTime(),
  };
}

export const blankInvoice = (now: Date): Invoice => ({
  id: newId(), number: '', dealId: '', companyId: '', clientId: '', date: dateKey(now),
  dueDate: dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30)), items: [], payments: [], status: 'bozza', notes: '', createdAt: now.getTime(),
});

// ---- Custom fields and editable lists --------------------------------------------

export type FieldEntity = 'deal' | 'client' | 'company' | 'lead';
export type FieldType = 'text' | 'number' | 'date' | 'select' | 'checkbox';
export const FIELD_ENTITY_LABELS: Record<FieldEntity, string> = { deal: 'Affari', client: 'Contatti', company: 'Aziende', lead: 'Lead' };
export const FIELD_TYPE_LABELS: Record<FieldType, string> = { text: 'Testo', number: 'Numero', date: 'Data', select: 'Elenco a scelta', checkbox: 'Sì / no' };

export interface CustomField {
  id: string;
  entity: FieldEntity;
  label: string;
  type: FieldType;
  options: string[]; // for 'select'
}

export type CustomValues = Record<string, string | number | boolean>;

/** How a custom value reads in lists and exports. */
export function formatCustom(field: CustomField, value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (field.type === 'checkbox') return value ? 'Sì' : 'No';
  if (field.type === 'date') return new Date(`${value}T12:00`).toLocaleDateString('it-IT');
  if (field.type === 'number') return Number(value).toLocaleString('it-IT', { useGrouping: 'always' } as Intl.NumberFormatOptions);
  return String(value);
}

export type Lists = typeof LISTS;
export const LIST_LABELS: Record<keyof Lists, string> = {
  dealType: 'Tipi di affare', source: 'Origini', contactType: 'Tipi di contatto e azienda', lostReason: 'Motivi di affare perso', leadLabel: 'Etichette dei lead',
};
/** Saved lists over the defaults, so a list added in a later version still shows up. */
export const mergeLists = (saved: Partial<Lists> | undefined): Lists => ({ ...LISTS, ...(saved ?? {}) });

// ---- Roles ---------------------------------------------------------------------------

export type Role = 'admin' | 'completo' | 'propri' | 'lettura' | 'esterno';
export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Amministratore',
  completo: 'Accesso completo',
  propri: 'Solo i propri affari e lead',
  lettura: 'Sola lettura',
  esterno: 'Esterno',
};
export const ROLE_HELP: Record<Role, string> = {
  admin: 'Vede e modifica tutto; gestisce utenti, backup, pipeline, regole, campi e impostazioni.',
  completo: 'Vede e modifica tutti i dati; non gestisce utenti e impostazioni.',
  propri: 'Vede e modifica solo gli affari e i lead di cui è responsabile; contatti, aziende e progetti restano visibili a tutti. Elimina solo i contatti e le aziende di cui è responsabile; non modifica dipendenti, prodotti, flussi, modelli, risorse e fatture senza affare.',
  lettura: 'Vede tutto ma non può modificare nulla.',
  esterno: 'Vede solo i contenuti indicati, in sola lettura.',
};
/** Roles that cannot change anything: the server refuses their writes, the screen hides what it can. */
export const isReadOnly = (role: Role) => role === 'lettura' || role === 'esterno';
