import assert from 'node:assert/strict';
import type { Deal } from './logic.ts';
import { invoiceState, invoiceFromDeal, blankInvoice, formatCustom, mergeLists, invoiceMailto, type Invoice, type CustomField } from './billing.ts';
import { DEFAULT_SETTINGS } from './logic.ts';

const now = new Date('2026-11-05T12:00');
const inv = (over: Partial<Invoice> = {}): Invoice => ({
  ...blankInvoice(now), status: 'emessa', number: '2026-001', dueDate: '2026-12-05',
  items: [{ productId: '', name: 'Sito', qty: 1, price: 1000, vat: 22 }], ...over,
});
const pay = (amount: number) => ({ id: String(amount), date: '2026-11-05', amount, method: 'Bonifico', note: '' });

// State follows payments and the due date.
assert.deepEqual([invoiceState(inv(), now).gross, invoiceState(inv(), now).state], [1220, 'da-incassare']);
assert.deepEqual([invoiceState(inv({ payments: [pay(500)] }), now).state, invoiceState(inv({ payments: [pay(500)] }), now).due], ['parziale', 720]);
assert.equal(invoiceState(inv({ payments: [pay(500), pay(720)] }), now).state, 'pagata');
assert.equal(invoiceState(inv({ payments: [pay(1300)] }), now).due, 0, 'overpayment does not go negative');
assert.equal(invoiceState(inv({ dueDate: '2026-11-04' }), now).state, 'scaduta');
assert.equal(invoiceState(inv({ dueDate: '2026-11-04', payments: [pay(1220)] }), now).state, 'pagata', 'paid beats overdue');
assert.equal(invoiceState(inv({ dueDate: '2026-11-05' }), now).state, 'da-incassare', 'due today is not overdue yet');
assert.equal(invoiceState(inv({ status: 'bozza', dueDate: '2020-01-01' }), now).state, 'bozza');
assert.equal(invoiceState(inv({ status: 'annullata' }), now).state, 'annullata');
assert.equal(invoiceState(inv({ items: [{ productId: '', name: 'x', qty: 3, price: 0.1, vat: 22 }], payments: [pay(0.37)] }), now).due, 0, 'cents are rounded');

// From a deal: its lines, or one line with its amount; due in 30 days; a copy, not shared.
const deal: Deal = { id: 'd1', title: 'Sito web', amount: 1500, clientId: 'c1', companyId: 'co1', ownerId: '', stageId: 'x', createdAt: 0, outcome: 'vinto', items: [] };
const a = invoiceFromDeal(deal, now);
assert.deepEqual([a.dealId, a.companyId, a.clientId, a.date, a.dueDate, a.status, a.number], ['d1', 'co1', 'c1', '2026-11-05', '2026-12-05', 'bozza', '']);
assert.deepEqual(a.items, [{ productId: '', name: 'Sito web', qty: 1, price: 1500, vat: 22 }]);
const withItems = { ...deal, items: [{ productId: 'p', name: 'Hosting', qty: 1, price: 120, vat: 22 }] };
const b = invoiceFromDeal(withItems, now);
b.items[0].qty = 5;
assert.equal(withItems.items[0].qty, 1);

// Custom values for lists and exports.
const field = (type: CustomField['type']): CustomField => ({ id: 'f', entity: 'deal', label: 'X', type, options: [] });
assert.equal(formatCustom(field('checkbox'), true), 'Sì');
assert.equal(formatCustom(field('checkbox'), false), 'No');
assert.equal(formatCustom(field('date'), '2026-11-05'), '05/11/2026');
assert.equal(formatCustom(field('number'), 1500).replace(/\s/g, ''), '1.500');
assert.equal(formatCustom(field('text'), ''), '');
assert.equal(formatCustom(field('text'), undefined), '');

// Saved lists override defaults; lists missing from old saves keep their defaults.
const merged = mergeLists({ source: ['Instagram'] });
assert.deepEqual(merged.source, ['Instagram']);
assert.ok(merged.dealType.length > 0);

// Invoice email: placeholders filled, unknown ones kept, signature appended, all URL-encoded.
{
  const url = new URL(invoiceMailto(inv(), { name: 'Anna', email: 'anna@x.it' }, { ...DEFAULT_SETTINGS, companyName: 'ACME', invoiceEmailBody: 'Ciao {cliente}, {totale} entro il {scadenza} {boh}' }, 'Luca\nACME', now));
  assert.equal(url.pathname, 'anna@x.it');
  assert.equal(url.searchParams.get('subject'), 'Fattura n. 2026-001 di ACME');
  assert.equal(url.searchParams.get('body'), 'Ciao Anna, 1.220,00\u00a0€ entro il 05/12/2026 {boh}\n\nLuca\nACME');
}

console.log('billing: all checks passed');
