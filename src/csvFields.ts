// Which CSV columns map to which fields, with the header names used by Excel lists and Bitrix24 exports.
import type { CsvField } from './crm.ts';

const f = (key: string, label: string, ...aliases: string[]): CsvField => ({ key, label, aliases: aliases.map(a => a.toLowerCase()) });

const phone = f('phone', 'Telefono', 'phone', 'telefono lavoro', 'telefono di lavoro', 'cellulare', 'telefono cellulare', 'tel', 'mobile');
const email = f('email', 'E-mail', 'email', 'e-mail lavoro', 'e-mail di lavoro', 'mail', 'posta elettronica');
const source = f('source', 'Origine', 'fonte', 'source', 'origine contatto');
const notes = f('notes', 'Note', 'commento', 'commenti', 'note', 'notes', 'descrizione');

export const CONTACT_FIELDS: CsvField[] = [
  f('name', 'Nome', 'nome e cognome', 'name', 'full name', 'contatto', 'first name'),
  f('surname', 'Cognome', 'last name', 'surname'),
  f('title', 'Formula di apertura', 'titolo', 'saluto'),
  f('position', 'Posizione', 'ruolo', 'qualifica', 'job title'),
  f('company', 'Azienda', 'nome azienda', 'company', 'ragione sociale', 'società'),
  phone, email,
  f('type', 'Tipo contatto', 'tipo', 'type'),
  source,
  f('vat', 'Partita IVA', 'p.iva', 'piva', 'codice fiscale', 'vat'),
  notes,
];

export const COMPANY_FIELDS: CsvField[] = [
  f('name', 'Nome azienda', 'azienda', 'ragione sociale', 'company', 'nome', 'name', "nome dell'azienda"),
  f('vat', 'Partita IVA', 'p.iva', 'piva', 'vat', 'numero partita iva'),
  f('taxCode', 'Codice fiscale', 'cf', 'numero di identificazione nazionale nº', 'numero di identificazione nazionale'),
  f('address', 'Indirizzo completo', 'indirizzo', 'address', 'sede'),
  // Address in pieces (Teamleader, many Excel lists): joined into one address on import.
  f('street', 'Via', 'via', 'strada', 'street'),
  f('streetNumber', 'Numero civico', 'numero', 'civico', 'n. civico'),
  f('zip', 'CAP', 'cap', 'codice postale', 'zip', 'postal code'),
  f('city', 'Città', 'citta', 'comune', 'city', 'località'),
  f('province', 'Provincia', 'prov', 'prov.'),
  f('country', 'Paese', 'nazione', 'country', 'stato'),
  f('phone', 'Telefono', 'phone', 'telefono lavoro', 'tel', 'cellulare'),
  f('email', 'E-mail', 'email', 'indirizzo e-mail', 'mail', 'posta elettronica'),
  f('pec', 'PEC', 'posta certificata', 'indirizzo pec'),
  f('website', 'Sito web', 'sito', 'website', 'web'),
  f('type', 'Tipo azienda', 'tipo', 'type'),
  f('tags', 'Etichette', 'tag', 'tags'),
  f('ateco', 'Codici ATECO', 'codice ateco', 'ateco'),
  f('owner', 'Responsabile', 'gestore account', 'account manager', 'responsabile'),
  f('source', 'Origine', 'fonte', 'source', 'origine contatto', 'canale di provenienza'),
  f('referrer', 'Segnalatore', 'segnalato da', 'referral'),
  f('related', 'Società collegate', 'aziende collegate'),
  f('createdAt', 'Data di creazione', 'data aggiunta', 'creato', 'data creazione'),
  notes,
];

export const LEAD_FIELDS: CsvField[] = [
  f('title', 'Nome lead', 'titolo', 'richiesta', 'oggetto', 'lead'),
  f('name', 'Nome', 'nome e cognome', 'contatto', 'name'),
  f('surname', 'Cognome', 'last name'),
  f('companyName', 'Azienda', 'nome azienda', 'company', 'ragione sociale'),
  phone, email, source,
  f('amount', 'Importo', 'opportunità', 'valore', 'amount', 'budget'),
  notes,
];

export const DEAL_FIELDS: CsvField[] = [
  f('title', 'Nome affare', 'affare', 'titolo', 'deal', 'oggetto'),
  f('amount', 'Importo', 'opportunità', 'valore', 'amount', 'totale'),
  f('stage', 'Fase', 'fase affare', 'stage', 'stato'),
  f('company', 'Azienda', 'nome azienda', 'company', 'ragione sociale', 'società'),
  f('contact', 'Contatto', 'cliente', 'contact', 'nome contatto'),
  f('dealType', 'Tipo affare', 'tipo', 'type'),
  source,
  f('closeDate', 'Chiusura prevista', 'data di chiusura prevista', 'data chiusura', 'close date'),
];

// One row per quote line; rows with the same "Nr. preventivo" make one quote (one deal).
export const QUOTE_FIELDS: CsvField[] = [
  f('quoteNumber', 'Nr. preventivo', 'numero preventivo', 'preventivo nr.', 'quote number'),
  f('title', 'Titolo', 'nome affare', 'oggetto', 'affare'),
  f('company', 'Azienda', 'ragione sociale', 'società', 'company'),
  f('contact', 'Contatto', 'persona di contatto', 'contact'),
  f('owner', 'Responsabile', 'owner'),
  f('stage', 'Fase', 'fase affare', 'stage'),
  f('outcome', 'Esito', 'stato affare', 'outcome'),
  f('quoteStatus', 'Stato preventivo', 'stato', 'status'),
  f('quoteDate', 'Data preventivo', 'data', 'emesso il'),
  f('validUntil', 'Valido fino a', 'scadenza', 'valido fino al'),
  f('acceptedAt', 'Accettato il', 'data accettazione'),
  f('line', 'Riga', 'descrizione', 'voce', 'prodotto'),
  f('qty', 'Quantità', 'qta', 'qty'),
  f('price', 'Prezzo unitario', 'prezzo', 'importo unitario'),
  f('vat', 'IVA %', 'iva', 'aliquota'),
];

// Aliases cover Teamleader's project export ("Numero progetto", "Clienti", "Responsabili"...).
export const PROJECT_FIELDS: CsvField[] = [
  f('number', 'Nr.', 'numero progetto', 'numero', 'nr', 'n.'),
  f('name', 'Titolo', 'progetto', 'nome progetto', 'nome', 'name'),
  f('status', 'Stato del progetto', 'stato', 'status'),
  f('client', 'Cliente', 'clienti', 'contatto', 'azienda'),
  f('owner', 'Responsabile', 'responsabili'),
  f('participants', 'Partecipanti', 'partecipante'),
  f('startDate', "Data d'inizio", 'data inizio', 'inizio'),
  f('deadline', 'Data di fine', 'scadenza', 'data fine', 'fine'),
  f('billing', 'Metodo di fatturazione', 'fatturazione'),
  f('price', 'Prezzo', 'importo', 'price'),
  f('description', 'Descrizione', 'note', 'description'),
  f('template', 'Modello', 'template', 'è un modello'),
];

/** A task file has "Nr. progetto" (the project each task belongs to); a project file has "Nr." alone. Each import refuses the other's file. */
const hasHeader = (headers: string[], name: string) => headers.some(h => h.trim().toLowerCase() === name);
export const notProjectFile = (headers: string[]) =>
  hasHeader(headers, 'nr. progetto') ? 'Questo è un file di task: ogni riga va sotto il suo progetto. Importalo da Task › Importa (dopo aver importato i progetti).' : undefined;
export const notTaskFile = (headers: string[]) =>
  !hasHeader(headers, 'nr. progetto') && hasHeader(headers, 'nr.') ? 'Questo è un file di progetti o modelli. Importalo da Progetti › Importa; i task si importano qui dopo.' : undefined;

export const TASK_FIELDS: CsvField[] = [
  f('projectNumber', 'Nr. progetto', 'numero progetto', 'progetto nr.', 'project number'),
  f('title', 'Titolo', 'task', 'incarico', 'nome', 'title'),
  f('group', 'Gruppo', 'gruppo di lavoro', 'group'),
  f('description', 'Descrizione', 'description', 'note', 'dettagli'),
  f('status', 'Stato', 'status'),
  f('startDate', "Data d'inizio", 'data inizio', 'inizio', 'start date'),
  f('due', 'Data di fine', 'scadenza', 'data fine', 'due'),
  f('assignee', 'Assegnatario', 'partecipanti', 'assegnato a', 'responsabile'),
  f('workType', 'Tipo di lavoro', 'tipo', 'work type'),
  f('billing', 'Metodo di fatturazione', 'fatturazione', 'billing'),
];

export const PRODUCT_FIELDS: CsvField[] = [
  f('name', 'Nome', 'prodotto', 'nome prodotto', 'name', 'servizio'),
  f('price', 'Prezzo', 'prezzo netto', 'price', 'prezzo unitario'),
  f('vat', 'IVA', 'aliquota iva', 'aliquota', 'vat'),
  f('unit', 'Unità', 'unità di misura', 'unit'),
  f('description', 'Descrizione', 'description', 'dettagli'),
];

/** "Mario" + "Rossi" → "Mario Rossi" (Bitrix exports first and last name separately). */
export const fullName = (r: Record<string, string>) => [r.name, r.surname].filter(Boolean).join(' ').trim();
