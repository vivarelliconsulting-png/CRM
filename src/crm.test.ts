import assert from 'node:assert/strict';
import { DEFAULT_STAGES, type Client, type Deal, type Employee, type Task } from './logic.ts';
import {
  companyIdFor, splitCompanies, blankCompany, nextRecurrence, copyQuote, addMonths, convertLead, blankLead, funnel, performance, topClients,
  toCsv, parseCsv, guessMapping, companyFromImport, projectFromImport, taskFromImport, quoteFromImport, importDate, parseAmount, periodStart, describeDealChanges, describeTaskChanges, blockersOf, dependentsOf, createsCycle, unblockedBy, copyDependencies, assignTask, followTask, followsTask, taskUpdates, pipelinesFromStages, allStages, pipelineOf,
  validEmail, campaignHtml, campaignRecipients, unreadByConversation, conversationOf, GENERAL_CHAT, bookingConflict, stampCompletion, nextAssignee, flowTask, flowStats, efficiency, taskFromTemplate, expiredTrash, type Flow, type TrashItem, type TimelineEntry, type Message, type Booking,
} from './crm.ts';
import { notProjectFile, notTaskFile } from './csvFields.ts';

const deal = (id: string, extra: Partial<Deal> = {}): Deal => ({
  id, title: id, amount: 100, clientId: '', ownerId: '', stageId: 'nuovo', createdAt: 0, outcome: 'aperto', items: [], ...extra,
});
const client = (id: string, extra: Partial<Client> = {}): Client => ({ id, name: id, company: '', vat: '', phone: '', email: '', notes: '', createdAt: 0, ...extra });

// Company ids are stable and ignore case and spacing.
assert.equal(companyIdFor('Evoluzione Tech'), companyIdFor('  evoluzione   TECH '));
assert.notEqual(companyIdFor('Evoluzione Tech'), companyIdFor('Bar Centrale'));

// Free-text companies become records; same name → one company; deals follow their contact.
const s = splitCompanies(
  [client('c1', { company: 'Evoluzione Tech', vat: 'IT1' }), client('c2', { company: 'evoluzione tech' }), client('c3'), client('c4', { companyId: 'x' })],
  [],
  [deal('d1', { clientId: 'c1' }), deal('d2', { clientId: 'c3' }), deal('d3', { clientId: 'c2', companyId: 'già' })]
);
assert.equal(s.newCompanies.length, 1);
assert.deepEqual([s.newCompanies[0].name, s.newCompanies[0].vat], ['Evoluzione Tech', 'IT1']);
assert.deepEqual(s.changedClients.map(c => [c.id, c.companyId, c.company]), [['c1', s.newCompanies[0].id, ''], ['c2', s.newCompanies[0].id, '']]);
assert.deepEqual(s.changedDeals.map(d => [d.id, d.companyId]), [['d1', s.newCompanies[0].id]]);
const again = splitCompanies([...s.changedClients, client('c3')], s.newCompanies, [deal('d1', { clientId: 'c1', companyId: s.newCompanies[0].id })]);
assert.deepEqual([again.newCompanies.length, again.changedClients.length, again.changedDeals.length], [0, 0, 0], 'idempotent');

// Pipelines.
const pl = pipelinesFromStages(DEFAULT_STAGES);
assert.equal(pl[0].id, 'default');
assert.equal(allStages(pl).length, 5);
assert.equal(pipelineOf(deal('x')), 'default');

// Months: end-of-month dates do not spill over.
assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
assert.equal(addMonths('2026-11-15', 3), '2027-02-15');
assert.equal(addMonths('2026-03-10', 12), '2027-03-10');

// A won monthly deal renews into the next month, back at the first stage, without the old quote.
const now = new Date('2026-11-05T12:00');
const rec = deal('r1', { recurrence: 'monthly', startDate: '2026-11-01', closeDate: '2026-11-30', stageId: 'fattura', outcome: 'vinto', closedAt: 5, quoteNumber: '2026-001', items: [{ productId: '', name: 'Social', qty: 1, price: 600, vat: 22 }] });
const next = nextRecurrence(rec, 'nuovo', now)!;
assert.deepEqual([next.stageId, next.outcome, next.startDate, next.closeDate, next.previousDealId, next.quoteNumber, next.closedAt], ['nuovo', 'aperto', '2026-12-01', '2026-12-30', 'r1', undefined, undefined]);
assert.notEqual(next.id, 'r1');
next.items[0].qty = 9;
assert.equal(rec.items[0].qty, 1, 'items are copied, not shared');
assert.equal(nextRecurrence(deal('n'), 'nuovo', now), null);

// "Duplica" keeps client, lines and terms; drops the old quote, outcome and numbers.
const quoted = { ...rec, clientId: 'c1', companyId: 'co1', quoteStatus: 'accettato' as const, quoteDate: '2026-01-10', quoteValidUntil: '2026-02-09', quoteAcceptedAt: '2026-01-20', number: 7, previousDealId: 'r0' };
const dup = copyQuote(quoted, 'nuovo', now);
assert.deepEqual([dup.title, dup.clientId, dup.companyId, dup.recurrence, dup.items], [quoted.title, 'c1', 'co1', 'monthly', quoted.items]);
assert.deepEqual([dup.stageId, dup.outcome, dup.closedAt, dup.quoteNumber, dup.quoteStatus, dup.quoteDate, dup.quoteValidUntil, dup.quoteAcceptedAt, dup.number, dup.previousDealId, dup.startDate, dup.closeDate],
  ['nuovo', 'aperto', undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, '2026-11-05', '']);
assert.notEqual(dup.id, quoted.id);
dup.items[0].qty = 9;
assert.equal(quoted.items[0].qty, 1, 'items are copied, not shared');

// Lead conversion: contact + company + deal; an existing company with the same name is reused.
const lead = { ...blankLead('e1'), title: 'Nuovo sito', name: 'Laura Ugoci', companyName: 'Evoluzione Tech', phone: '333', email: 'l@x.it', source: 'Sito web', amount: 1500 };
const conv = convertLead(lead, [], 'default', 'nuovo', 'e1', now);
assert.equal(conv.company!.name, 'Evoluzione Tech');
assert.deepEqual([conv.contact!.name, conv.contact!.companyId, conv.contact!.phone], ['Laura Ugoci', conv.company!.id, '333']);
assert.deepEqual([conv.deal.title, conv.deal.amount, conv.deal.clientId, conv.deal.companyId, conv.deal.stageId, conv.deal.source], ['Nuovo sito', 1500, conv.contact!.id, conv.company!.id, 'nuovo', 'Sito web']);
assert.deepEqual([conv.lead.status, conv.lead.convertedDealId], ['convertito', conv.deal.id]);
const existing = { ...blankCompany('Evoluzione Tech'), id: 'co-old' };
const conv2 = convertLead({ ...lead, companyName: 'evoluzione tech' }, [existing], 'default', 'nuovo', 'e1', now);
assert.equal(conv2.company, undefined, 'no new company');
assert.equal(conv2.deal.companyId, 'co-old');
const conv3 = convertLead({ ...lead, companyName: '', name: '' }, [], 'default', 'nuovo', 'e1', now);
assert.deepEqual([conv3.company, conv3.contact, conv3.deal.title], [undefined, undefined, 'Nuovo sito']);

// Funnel: history counts stages a deal passed through even if it went back; won deals passed every stage.
const st = DEFAULT_STAGES;
const tl = (dealId: string, stageId: string): TimelineEntry => ({ id: dealId + stageId, ownerType: 'deal', ownerId: dealId, at: 0, by: '', kind: 'stage', text: '', stageId });
const f = funnel(
  [deal('a', { stageId: 'nuovo' }), deal('b', { stageId: 'nuovo' }), deal('c', { stageId: 'fattura' }), deal('w', { stageId: 'documenti', outcome: 'vinto' })],
  [tl('b', 'documenti'), tl('zz', 'fattura')],
  st
);
assert.deepEqual(f.rows.map(r => r.reached), [4, 3, 2, 1, 1]);
assert.deepEqual(f.rows.map(r => r.conversion), [null, 0.75, 2 / 3, 0.5, 1]);
assert.deepEqual([f.won, f.wonRate], [1, 0.25]);

// Per-person results and top clients.
const perf = performance(
  [deal('1', { ownerId: 'e1', outcome: 'vinto', amount: 1000 }), deal('2', { ownerId: 'e1', outcome: 'perso' }), deal('3', { ownerId: 'e2' }), deal('4')],
  [{ id: 'e1', name: 'Luca', role: '', email: '', phone: '', createdAt: 0 }, { id: 'e2', name: 'Sara', role: '', email: '', phone: '', createdAt: 0 }]
);
assert.deepEqual(perf[0], { ownerId: 'e1', name: 'Luca', count: 2, won: 1, lost: 1, open: 0, wonAmount: 1000, conversion: 0.5 });
assert.equal(perf.find(p => p.ownerId === '')!.name, 'Nessun responsabile');
const top = topClients(
  [deal('1', { companyId: 'co1', outcome: 'vinto', amount: 300 }), deal('2', { companyId: 'co1', outcome: 'vinto', amount: 200 }), deal('3', { clientId: 'c9', outcome: 'vinto', amount: 900 }), deal('4', { companyId: 'co1', amount: 5000 })],
  [{ ...blankCompany('Acme'), id: 'co1' }],
  [client('c9', { name: 'Privato Rossi' })]
);
assert.deepEqual(top, [{ name: 'Privato Rossi', amount: 900, count: 1 }, { name: 'Acme', amount: 500, count: 2 }]);

assert.equal(periodStart('mese', now), +new Date(2026, 10, 1));
assert.equal(periodStart('trimestre', now), +new Date(2026, 9, 1));
assert.equal(periodStart('tutto', now), 0);

// Change descriptions for the history.
const names = { client: (id: string) => ({ c1: 'Laura' } as Record<string, string>)[id] ?? '', company: () => '', owner: () => 'Sara' };
assert.deepEqual(describeDealChanges(deal('d', { amount: 100 }), deal('d', { amount: 1500, clientId: 'c1', ownerId: 'e2' }), names), [
  'importo: 100 € → 1.500 €', 'contatto: Laura', 'responsabile: Sara',
]);

// CSV round trip with Excel-hostile content; parsing exports from other tools.
const csv = toCsv([['Nome', 'Note'], ['Bar "Centrale"', 'riga1\nriga2; con punto e virgola']]);
assert.ok(csv.startsWith('﻿'));
assert.deepEqual(parseCsv(csv), [['Nome', 'Note'], ['Bar "Centrale"', 'riga1\nriga2; con punto e virgola']]);
// Formulas are defused on the way out and come back as they were; phones and numbers are untouched.
const risky = ['=1+1', '@SUM(A1)', '+cmd|x', '-2+cmd|x', '\t=1', '+39 055 123', '-12,5', '-', 'a=b'];
assert.deepEqual(toCsv([[...risky, -3]]).slice(1).split(';'), ["'=1+1", "'@SUM(A1)", "'+cmd|x", "'-2+cmd|x", "'\t=1", '+39 055 123', '-12,5', '-', 'a=b', '-3']);
assert.deepEqual(parseCsv(toCsv([['Testo', ...risky.slice(1)], risky]))[1], risky);
assert.deepEqual(parseCsv('a,b,c\r\n1,"x,y",3\r\n\r\n'), [['a', 'b', 'c'], ['1', 'x,y', '3']]);
assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
const fields = [
  { key: 'name', label: 'Nome', aliases: ['name', 'nome e cognome'] },
  { key: 'email', label: 'E-mail', aliases: ['email', 'e-mail lavoro'] },
  { key: 'phone', label: 'Telefono', aliases: ['phone', 'telefono lavoro'] },
];
assert.deepEqual(guessMapping(['Nome e cognome', 'E-mail lavoro', 'Città', 'Telefono lavoro'], fields), ['name', 'email', '', 'phone']);
assert.deepEqual(guessMapping(['Nome', 'name'], fields), ['name', ''], 'a field is used once');

assert.equal(parseAmount('1.500,50 €'), 1500.5);
assert.equal(parseAmount('1.500'), 1500);
assert.equal(parseAmount('1500.5'), 1500.5);
assert.equal(parseAmount('1,500'), 1500);
assert.equal(parseAmount('abc'), 0);

// Marketing: valid addresses, escaped body with the unsubscribe link, only consenting contacts once each.
assert.ok(validEmail('anna@bianchi.it') && !validEmail('anna@') && !validEmail('a b@x.it') && !validEmail(3));
const html = campaignHtml('Ciao <b>tutti</b>\nriga due\n\nSecondo paragrafo');
assert.ok(html.includes('<p>Ciao &lt;b&gt;tutti&lt;/b&gt;<br>riga due</p>') && html.includes('<p>Secondo paragrafo</p>'));
assert.ok(html.includes('{{ unsubscribe }}'));
const people = [
  client('a', { email: 'a@x.it', newsletter: true, type: 'Cliente', source: 'Fiera', companyId: 'co1' }),
  client('b', { email: 'A@X.IT ', newsletter: true, type: 'Cliente' }), // same address: once
  client('c', { email: 'c@x.it', newsletter: false }), // no consent
  client('d', { email: 'non-valida', newsletter: true }),
  client('e', { email: 'e@x.it', newsletter: true, type: 'Fornitore' }),
];
assert.deepEqual(campaignRecipients(people, { type: '', source: '', companyId: '' }).map(c => c.id), ['a', 'e']);
assert.deepEqual(campaignRecipients(people, { type: 'Cliente', source: '', companyId: '' }).map(c => c.id), ['a']);
assert.deepEqual(campaignRecipients(people, { type: '', source: '', companyId: 'co1' }).map(c => c.id), ['a']);
assert.deepEqual(campaignRecipients(people, { type: 'Fornitore', source: 'Fiera', companyId: '' }), []);

// Messenger: conversations seen from "me", unread counts after the last read time, own messages never unread.
const msg = (id: string, from: string, to: string, createdAt: number): Message => ({ id, from, to, text: id, createdAt });
const msgs = [msg('1', 'io', 'sara', 1), msg('2', 'sara', 'io', 2), msg('3', 'sara', 'io', 5), msg('4', 'piero', GENERAL_CHAT, 3), msg('5', 'io', GENERAL_CHAT, 4)];
assert.equal(conversationOf(msgs[0], 'io'), 'sara');
assert.equal(conversationOf(msgs[1], 'io'), 'sara');
assert.equal(conversationOf(msgs[3], 'io'), GENERAL_CHAT);
assert.deepEqual(unreadByConversation(msgs, 'io', {}), { sara: 2, [GENERAL_CHAT]: 1 });
assert.deepEqual(unreadByConversation(msgs, 'io', { sara: 2, [GENERAL_CHAT]: 3 }), { sara: 1 });

// Bookings: overlapping slots on the same resource and day conflict; touching or elsewhere is fine.
const bk = (id: string, start: string, end: string, extra: Partial<Booking> = {}): Booking => ({ id, resourceId: 'sala', date: '2026-11-05', start, end, title: id, clientId: '', note: '', by: '', ...extra });
const day = [bk('a', '09:00', '10:00'), bk('b', '11:00', '12:30')];
assert.equal(bookingConflict(day, bk('n', '09:30', '10:30'))?.id, 'a');
assert.equal(bookingConflict(day, bk('n', '10:00', '11:00')), undefined, 'back to back is fine');
assert.equal(bookingConflict(day, bk('n', '08:00', '13:00'))?.id, 'a');
assert.equal(bookingConflict(day, bk('n', '09:00', '10:00', { resourceId: 'mario' })), undefined);
assert.equal(bookingConflict(day, bk('n', '09:00', '10:00', { date: '2026-11-06' })), undefined);
assert.equal(bookingConflict(day, bk('a', '09:00', '10:30')), undefined, 'a booking does not conflict with itself');

// Flows: queue goes round the team, manual and self-service leave the task unassigned; due date from the set time.
const flow: Flow = { id: 'f1', name: 'Reparto IT', description: '', adminId: 'boss', team: ['anna', 'bruno', 'carla'], projectId: 'p1', distribution: 'coda', days: 2, createdAt: 0 };
const fnow = new Date('2026-11-05T10:00');
const t1 = flowTask(flow, 'Stampante', [], fnow);
assert.deepEqual([t1.assigneeId, t1.due, t1.projectId, t1.flowId, t1.status], ['anna', '2026-11-07', 'p1', 'f1', 'da-fare']);
const t2 = flowTask(flow, 'Rete', [t1], new Date(fnow.getTime() + 1000));
const t3 = flowTask(flow, 'Account', [t1, t2], new Date(fnow.getTime() + 2000));
const t4 = flowTask(flow, 'Backup', [t1, t2, t3], new Date(fnow.getTime() + 3000));
assert.deepEqual([t2.assigneeId, t3.assigneeId, t4.assigneeId], ['bruno', 'carla', 'anna'], 'round robin');
assert.equal(nextAssignee({ ...flow, distribution: 'manuale' }, [t1]), '');
assert.equal(nextAssignee({ ...flow, distribution: 'autonomo' }, [t1]), '');
assert.equal(flowTask({ ...flow, days: 0 }, 'x', [], fnow).due, '', 'no set time, no due date');

// Completion stamp: set on done, kept while done, dropped when reopened.
const open1: Task = { ...t1 };
const done1 = stampCompletion({ ...t1, status: 'fatto' }, open1, 500);
assert.equal(done1.completedAt, 500);
assert.equal(stampCompletion({ ...done1, title: 'rinominato' }, done1, 900).completedAt, 500);
assert.equal('completedAt' in stampCompletion({ ...done1, status: 'da-fare' }, done1, 900), false);

// Stats: columns, my open tasks, efficiency = on time / (done + overdue).
const atDay = (d: string) => new Date(`${d}T15:00`).getTime();
const ft = (id: string, status: Task['status'], due: string, extra: Partial<Task> = {}): Task => ({ id, projectId: 'p1', flowId: 'f1', title: id, status, due, assigneeId: 'anna', createdAt: 1, ...extra });
const ftasks = [
  ft('a', 'fatto', '2026-11-04', { completedAt: atDay('2026-11-04') }), // on time
  ft('b', 'fatto', '2026-11-03', { completedAt: atDay('2026-11-04') }), // late
  ft('c', 'in-corso', '2026-11-01'), // overdue
  ft('d', 'da-fare', '2026-11-09', { assigneeId: 'bruno' }),
  ft('e', 'da-fare', '', { flowId: 'altro' }), // other flow
];
const fst = flowStats(flow, ftasks, 'anna', fnow);
assert.deepEqual([fst.pending.length, fst.active.length, fst.done.length, fst.overdue.length, fst.mine], [1, 1, 2, 1, 1]);
assert.equal(fst.efficiency, 33); // 1 on time out of 3
assert.equal(flowStats({ ...flow, id: 'vuoto' }, ftasks, 'anna', fnow).efficiency, 100);

// Efficiency per person: same rule as flows, over any list of tasks.
const eff = efficiency(ftasks.filter(t => t.assigneeId === 'anna'), fnow);
assert.deepEqual([eff.done.length, eff.late.length, eff.overdue.length, eff.open.length, eff.percent], [2, 1, 1, 2, 33]);
assert.equal(efficiency([], fnow).percent, 100);

// Templates: due date from the offset, assignee from the template or whoever uses it.
const tpl = { id: 'tp', title: 'Fattura mensile', projectId: 'p1', assigneeId: '', days: 5 };
const fromTpl = taskFromTemplate(tpl, 'io', fnow);
assert.deepEqual([fromTpl.title, fromTpl.projectId, fromTpl.assigneeId, fromTpl.due, fromTpl.status], ['Fattura mensile', 'p1', 'io', '2026-11-10', 'da-fare']);
assert.equal(taskFromTemplate({ ...tpl, assigneeId: 'anna', days: 0 }, 'io', fnow).assigneeId, 'anna');
assert.equal(taskFromTemplate({ ...tpl, days: 0 }, 'io', fnow).due, '');

// Trash: items older than 30 days expire.
const trashed = (id: string, daysAgo: number): TrashItem => ({ id, task: ft(id, 'da-fare', ''), deletedAt: fnow.getTime() - daysAgo * 86_400_000, by: 'io' });
assert.deepEqual(expiredTrash([trashed('nuovo', 1), trashed('vecchio', 31)], fnow.getTime()).map(t => t.id), ['vecchio']);

// A row of Teamleader's company export: address in pieces, short postcode, tags giving the type, source matched to our list.
const lists = { source: ['Chiamata', 'Sito web', 'Passaparola', 'Altro'], contactType: ['Cliente', 'Potenziale cliente', 'Fornitore'] };
const imported = companyFromImport(
  { name: ' 016 srls ', street: 'Via Neghelli', streetNumber: '15/17', zip: '4100', city: 'Latina', province: 'Latina', country: 'IT', tags: 'Alda,Potenziale cliente,Regione', source: 'Passaparola / Refferal', referrer: 'Lantella', createdAt: '17/06/2026', pec: 'a@pec.it' },
  lists,
);
assert.equal(imported.name, '016 srls');
assert.equal(imported.address, 'Via Neghelli 15/17, 04100 Latina');
assert.equal(imported.type, 'Potenziale cliente');
assert.equal(imported.source, 'Passaparola');
assert.equal(imported.tags, 'Alda, Potenziale cliente, Regione');
assert.equal(imported.notes, 'Segnalatore: Lantella');
assert.equal(new Date(imported.createdAt).toDateString(), new Date(2026, 5, 17).toDateString());
const abroad = companyFromImport({ name: 'X', street: 'Rue A', zip: '1000', city: 'Bruxelles', province: 'Brabant', country: 'BE', source: 'Sito' }, lists);
assert.equal(abroad.address, 'Rue A, 1000 Bruxelles (Brabant), BE'); // foreign postcodes are left alone
assert.equal(abroad.source, 'Sito web');
assert.equal(abroad.type, 'Cliente');
assert.equal(companyFromImport({ name: 'Y', source: 'Segnalatore' }, lists).source, 'Segnalatore'); // unknown values are kept

// Project import: a row of Teamleader's project export.
{
  const staff = [{ id: 'a', name: 'Alda Piccioni' }, { id: 'c', name: 'Carlo Vivarelli' }] as Employee[];
  const p = projectFromImport({ number: '86', name: ' Bando  vicinato ', status: 'open', owner: 'Alda  Piccioni', participants: 'Alda Piccioni, Carlo Vivarelli, Ignoto', startDate: '29/09/2026', deadline: '15/10/2026', billing: 'fixed_price', price: '1200' }, staff);
  assert.deepEqual(p, { name: 'Bando vicinato', description: '', number: 86, status: 'aperto', ownerId: 'a', participantIds: ['a', 'c'], startDate: '2026-09-29', deadline: '2026-10-15', billing: 'fisso', price: 1200, template: undefined });
  assert.equal(projectFromImport({ name: 'SEO', template: 'Sì' }, staff).template, true);
  assert.equal(projectFromImport({ name: 'SEO', template: 'No' }, staff).template, undefined);
  const q = projectFromImport({ name: 'X', status: 'closed', billing: 'time_and_materials', owner: 'Nessuno', deadline: '30/12/1899x' }, staff);
  assert.equal(q.status, 'chiuso');
  assert.equal(q.billing, 'tempo');
  assert.equal(q.ownerId, '');
  assert.equal(q.number, undefined);
  assert.equal(projectFromImport({ name: 'Y', status: 'on_hold' }, staff).status, 'in-attesa');
  assert.equal(importDate('2026-01-31'), '2026-01-31');
  assert.equal(importDate('1/2/2026'), '2026-02-01');
  // Quote import: one row per line, deal data from the first row.
  const qrow = { quoteNumber: 'TL-100', title: ' Hosting  e dominio ', owner: 'Carlo Vivarelli', outcome: 'won', quoteStatus: 'expired', quoteDate: '2026-11-11', validUntil: '11/12/2026', line: 'Hosting (annuale)', qty: '1', price: '263', vat: '22' };
  const quote = quoteFromImport([qrow, { quoteNumber: 'TL-100', line: 'Dominio', qty: '2', price: '52,50', vat: '22%' }, { quoteNumber: 'TL-100', line: '' }], staff);
  assert.deepEqual(quote, {
    title: 'Hosting e dominio', quoteNumber: 'TL-100', quoteStatus: 'inviato', quoteDate: '2026-11-11', quoteValidUntil: '2026-12-11', quoteAcceptedAt: undefined, outcome: 'vinto', ownerId: 'c',
    items: [{ productId: '', name: 'Hosting (annuale)', qty: 1, price: 263, vat: 22 }, { productId: '', name: 'Dominio', qty: 2, price: 52.5, vat: 22 }], amount: 368,
  });
  assert.equal(quoteFromImport([{ title: 'X', quoteStatus: 'accepted', outcome: 'lost' }], staff).quoteStatus, 'accettato');
  assert.equal(quoteFromImport([{ title: 'X', outcome: 'lost' }], staff).outcome, 'perso');
  assert.equal(quoteFromImport([{ title: 'X', quoteStatus: 'open' }], staff).quoteStatus, 'emesso');
  // Task import: a row of Teamleader's work breakdown.
  const t = taskFromImport({ projectNumber: '97', title: ' Strategia  SEO ', group: 'Pianificazione', status: 'on_hold', startDate: '2027-10-01', due: '15/11/2027', assignee: 'Carlo Vivarelli, Alda Piccioni', workType: 'Amministrazione', billing: 'user_rate' }, staff);
  assert.deepEqual(t, { title: 'Strategia SEO', description: undefined, status: 'in-attesa', due: '2027-11-15', startDate: '2027-10-01', assigneeId: 'c', group: 'Pianificazione', workType: 'Amministrazione', billing: 'costo-utente' });
  assert.equal(taskFromImport({ title: 'X', status: 'done' }, staff).status, 'fatto');
  assert.equal(taskFromImport({ title: 'X', status: 'in_progress', billing: 'parent_fixed_price' }, staff).billing, 'fisso');
  const bare = taskFromImport({ title: 'X' }, staff);
  assert.equal(bare.status, 'da-fare');
  assert.equal(bare.assigneeId, '');
  assert.equal(bare.group, undefined);
}

// Task history (the task's chat): one line per changed field, nothing when nothing changed.
{
  const staff = [{ id: 'a', name: 'Alda Piccioni' }, { id: 'c', name: 'Carlo Vivarelli' }] as Employee[];
  const names = { employee: (id: string) => staff.find(e => e.id === id)?.name ?? '', project: (id: string) => (id === 'p1' ? 'SEO Landini' : '') };
  const base: Task = { id: 't', projectId: 'p1', title: 'Strategia', status: 'da-fare', due: '', assigneeId: 'a', createdAt: 0, checklist: [{ id: '1', text: 'Bozza', done: false }] };
  assert.deepEqual(describeTaskChanges(base, { ...base }, names), []);
  assert.deepEqual(describeTaskChanges(base, { ...base, participantIds: [] }, names), []); // no participants either way
  assert.deepEqual(
    describeTaskChanges(base, { ...base, status: 'in-corso', due: '2026-12-01', assigneeId: 'c', observerIds: ['a'], checklist: [{ id: '1', text: 'Bozza', done: true }] }, names),
    ['stato: In corso', 'responsabile: Carlo Vivarelli', 'scadenza: 01/12/2026', 'osservatori: Alda Piccioni', 'checklist: 1/1 fatte'],
  );
}

// Dependencies: a task waits on the open tasks it depends on; loops are refused; finishing the last blocker frees it.
{
  const t = (id: string, dependsOn?: string[], status: Task['status'] = 'da-fare'): Task => ({ id, projectId: 'p', title: id.toUpperCase(), status, due: '', assigneeId: '', createdAt: 0, dependsOn });
  const tasks = [t('a'), t('b', ['a']), t('c', ['a', 'b']), t('d', ['x'])];
  assert.deepEqual(blockersOf(tasks[2], tasks).map(x => x.id), ['a', 'b']);
  assert.deepEqual(blockersOf(tasks[3], tasks), []); // a deleted task blocks nothing
  assert.deepEqual(dependentsOf(tasks[0], tasks).map(x => x.id), ['b', 'c']);
  assert.ok(createsCycle(tasks, 'a', 'c')); // c waits on a: a cannot wait on c
  assert.ok(createsCycle(tasks, 'a', 'a'));
  assert.equal(createsCycle(tasks, 'c', 'd'), false);
  assert.deepEqual(unblockedBy('a', tasks).map(x => x.id), ['b']); // c still waits on b
  const bDone = tasks.map(x => (x.id === 'b' ? { ...x, status: 'fatto' as const } : x));
  assert.deepEqual(unblockedBy('a', bDone).map(x => x.id), ['c']);
  const copies = copyDependencies([t('a2'), t('b2', ['a']), t('c2', ['a', 'zz'])], new Map([['a', 'a2'], ['b', 'b2']]));
  assert.deepEqual(copies.map(x => x.dependsOn), [undefined, ['a2'], ['a2']]);
  const names = { employee: () => '', project: () => '', task: (id: string) => id.toUpperCase() };
  assert.deepEqual(describeTaskChanges(tasks[0], { ...tasks[0], dependsOn: ['b', 'c'] }, names), ['dipende da: «B», «C»']);
  assert.deepEqual(describeTaskChanges(tasks[1], { ...tasks[1], dependsOn: undefined }, names), ['dipende da: nessuno']);
}

// Following a task: who assigns it to someone else follows it; its updates by others count as unread until opened.
{
  const base: Task = { id: 't', projectId: 'p1', title: 'Strategia', status: 'da-fare', due: '', assigneeId: '', createdAt: 0 };
  const given = assignTask(base, 'c', 'a'); // Alda gives it to Carlo
  assert.equal(given.assigneeId, 'c');
  assert.deepEqual(given.observerIds, ['a']);
  assert.deepEqual(assignTask(given, 'a', 'a').observerIds, []); // taking it back: the assignee is not also an observer
  assert.deepEqual(assignTask(base, 'a', 'a').observerIds, []); // taking it yourself
  assert.deepEqual(assignTask(given, 'c', 'a').observerIds, ['a']); // no duplicates
  assert.ok(followsTask(given, 'a') && followsTask(given, 'c') && !followsTask(given, 'x') && !followsTask(given, ''));
  assert.deepEqual(followTask(given, 'x', true).observerIds, ['a', 'x']);
  assert.deepEqual(followTask(followTask(given, 'x', true), 'x', false).observerIds, ['a']);
  const e = (at: number, by: string, text: string, ownerId = 't') => ({ id: String(at), ownerType: 'task' as const, ownerId, at, by, kind: 'change' as const, text });
  const timeline = [e(5, 'a', 'responsabile: Carlo'), e(10, 'c', 'stato: In corso'), e(20, 'c', 'Bozza pronta'), e(30, 'c', 'altro', 'zz')];
  const u = taskUpdates([given, { ...base, id: 'zz' }], timeline, 'a', { t: 15 }, 0);
  assert.equal(u.get('t')?.last?.text, 'Bozza pronta');
  assert.equal(u.get('t')?.unread, 1); // only Carlo's entry after Alda last opened it; her own never counts
  assert.equal(u.has('zz'), false); // a task she does not follow
  assert.equal(taskUpdates([given], timeline, 'a', {}, 0).get('t')?.unread, 2); // never opened: everything since following began
  assert.equal(taskUpdates([given], timeline, 'a', {}, 100).get('t')?.unread, 0);
}

// Each import refuses the other's file: a task file in Progetti would turn every task into a project.
{
  const taskHeaders = ['Nr. progetto', 'Titolo', 'Gruppo', 'Stato'];
  const projectHeaders = ['Nr.', 'Titolo', 'Stato del progetto', 'Modello'];
  assert.ok(notProjectFile(taskHeaders));
  assert.equal(notProjectFile(projectHeaders), undefined);
  assert.ok(notTaskFile(projectHeaders));
  assert.equal(notTaskFile(taskHeaders), undefined);
  assert.equal(notTaskFile(['Titolo', 'Stato']), undefined); // a hand-made sheet without numbers is left alone
}

console.log('crm: all checks passed');
