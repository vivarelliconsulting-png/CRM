// Each person's own mailbox, reached with IMAP (reading) and SMTP (sending): the password stays on the server, encrypted.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { simpleParser, type AddressObject } from 'mailparser';

export interface MailAccount {
  email: string;
  name: string; // shown as the sender
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  user: string;
  pass: string;
}

export type Folder = 'inbox' | 'sent';
export interface MailSummary { uid: number; from: string; to: string; subject: string; date: string; seen: boolean; attachments: boolean }
export interface MailMessage extends MailSummary {
  cc: string;
  messageId: string;
  text: string;
  html: string;
  files: { index: number; name: string; type: string; size: number }[];
}
export interface Outgoing {
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  inReplyTo?: string;
  files: { name: string; type: string; content: Uint8Array }[];
}

/** What the API needs from a mailbox; tests give a fake one. */
export interface Mailer {
  verify(a: MailAccount): Promise<void>;
  list(a: MailAccount, folder: Folder, limit: number): Promise<MailSummary[]>;
  read(a: MailAccount, folder: Folder, uid: number): Promise<MailMessage | null>;
  file(a: MailAccount, folder: Folder, uid: number, index: number): Promise<{ name: string; type: string; content: Uint8Array } | null>;
  send(a: MailAccount, m: Outgoing): Promise<void>;
}

// ---- The password at rest: AES-256-GCM with a key that is not in the database ----

const keyOf = (secret: string) => createHash('sha256').update(secret).digest();
export function seal(secret: string, value: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const body = Buffer.concat([c.update(value, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), body].map(b => b.toString('base64')).join('.');
}
export function unseal(secret: string, sealed: string) {
  const [iv, tag, body] = sealed.split('.').map(s => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', keyOf(secret), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString('utf8');
}

// ---- The real mailbox ----

const addresses = (a?: AddressObject | AddressObject[]) => (Array.isArray(a) ? a.map(x => x.text).join(', ') : (a?.text ?? ''));
const who = (list?: { name?: string; address?: string }[]) => (list ?? []).map(x => x.name || x.address || '').filter(Boolean).join(', ');
/** Gmail files what SMTP sends by itself; other providers need a copy put in "Sent". */
const savesSent = (a: MailAccount) => /(^|\.)gmail\.com$|(^|\.)googlemail\.com$/i.test(a.smtpHost);

async function withImap<T>(a: MailAccount, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
  const c = new ImapFlow({ host: a.imapHost, port: a.imapPort, secure: a.imapPort === 993, auth: { user: a.user, pass: a.pass }, logger: false, connectionTimeout: 8000, greetingTimeout: 8000 });
  try {
    await c.connect();
  } catch (e) {
    const auth = (e as { authenticationFailed?: boolean }).authenticationFailed;
    throw new Error(auth ? 'la casella ha rifiutato nome utente o password (con Gmail serve una «password per le app»)' : `server IMAP ${a.imapHost} non raggiungibile`);
  }
  try {
    return await fn(c);
  } finally {
    await c.logout().catch(() => {});
  }
}
async function folderPath(c: ImapFlow, folder: Folder) {
  if (folder === 'inbox') return 'INBOX';
  const boxes = await c.list();
  return (boxes.find(b => b.specialUse === '\\Sent') ?? boxes.find(b => /^(sent|inviat|posta inviata)/i.test(b.name)))?.path ?? 'Sent';
}
const smtp = (a: MailAccount) =>
  nodemailer.createTransport({ host: a.smtpHost, port: a.smtpPort, secure: a.smtpPort === 465, auth: { user: a.user, pass: a.pass }, connectionTimeout: 8000, greetingTimeout: 8000 });
const message = (a: MailAccount, m: Outgoing) => ({
  from: { name: a.name || a.email, address: a.email },
  to: m.to, cc: m.cc, subject: m.subject, text: m.text, inReplyTo: m.inReplyTo, references: m.inReplyTo,
  attachments: m.files.map(f => ({ filename: f.name, contentType: f.type, content: Buffer.from(f.content) })),
});

export const imapMailer: Mailer = {
  async verify(a) {
    await withImap(a, async () => {});
    try {
      await smtp(a).verify();
    } catch {
      throw new Error(`il server di invio ${a.smtpHost} ha rifiutato l'accesso: controlla server, porta e password`);
    }
  },
  list: (a, folder, limit) =>
    withImap(a, async c => {
      const lock = await c.getMailboxLock(await folderPath(c, folder));
      try {
        const exists = c.mailbox ? c.mailbox.exists : 0;
        if (!exists) return [];
        const out: MailSummary[] = [];
        for await (const m of c.fetch(`${Math.max(1, exists - limit + 1)}:*`, { uid: true, envelope: true, flags: true, bodyStructure: true })) {
          const parts = JSON.stringify(m.bodyStructure ?? {});
          out.push({
            uid: m.uid, from: who(m.envelope?.from), to: who(m.envelope?.to), subject: m.envelope?.subject ?? '',
            date: new Date(m.envelope?.date ?? 0).toISOString(), seen: m.flags?.has('\\Seen') ?? false, attachments: /"disposition":"attachment"/i.test(parts),
          });
        }
        return out.reverse();
      } finally {
        lock.release();
      }
    }),
  read: (a, folder, uid) =>
    withImap(a, async c => {
      const lock = await c.getMailboxLock(await folderPath(c, folder));
      try {
        const m = await c.fetchOne(String(uid), { uid: true, source: true, flags: true }, { uid: true });
        if (!m || !m.source) return null;
        if (!m.flags?.has('\\Seen')) await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
        const p = await simpleParser(m.source);
        return {
          uid, from: addresses(p.from), to: addresses(p.to), cc: addresses(p.cc), subject: p.subject ?? '', date: (p.date ?? new Date(0)).toISOString(),
          seen: true, attachments: p.attachments.length > 0, messageId: p.messageId ?? '', text: p.text ?? '', html: typeof p.html === 'string' ? p.html : '',
          files: p.attachments.map((f, index) => ({ index, name: f.filename ?? `allegato-${index + 1}`, type: f.contentType, size: f.size })),
        };
      } finally {
        lock.release();
      }
    }),
  file: (a, folder, uid, index) =>
    withImap(a, async c => {
      const lock = await c.getMailboxLock(await folderPath(c, folder));
      try {
        const m = await c.fetchOne(String(uid), { uid: true, source: true }, { uid: true });
        const f = m && m.source ? (await simpleParser(m.source)).attachments[index] : undefined;
        return f ? { name: f.filename ?? `allegato-${index + 1}`, type: f.contentType, content: new Uint8Array(f.content) } : null;
      } finally {
        lock.release();
      }
    }),
  async send(a, m) {
    try {
      await smtp(a).sendMail(message(a, m));
    } catch (e) {
      throw new Error(`invio non riuscito: ${(e as Error).message}`);
    }
    if (savesSent(a)) return;
    const raw = await new MailComposer(message(a, m)).compile().build();
    await withImap(a, async c => void (await c.append(await folderPath(c, 'sent'), raw, ['\\Seen']))).catch(() => {}); // the email left anyway
  },
};
