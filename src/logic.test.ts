import assert from 'node:assert/strict';
import {
  DEFAULT_STAGES, formatEuro, stageTotals, removeStage, migrateDeals, dueStatus, nextActivity,
  relativeTime, monthGrid, wonByMonth, closingStats, dateKey, refreshStageColors, projectProgress, deadlineStatus, numberRecords, dealProbability, forecastMonths, forecastColumn, formatMinutes,
  migrateTasks, itemTotals, nextQuoteNumber, initials, weekRange, formatBytes, DEFAULT_SETTINGS,
  feedEvent, addFeed, FEED_LIMIT, applyRules, WON_TRIGGER, parseBlocks, splitBold, parseBackup, chatNumber, insertStageAfter, type Rule,
  type Deal, type Activity, type Task,
} from './logic.ts';

const deal = (id: string, stageId: string, amount: number, extra: Partial<Deal> = {}): Deal => ({
  id, stageId, amount, title: id, clientId: '', ownerId: '', items: [], createdAt: 0, outcome: 'aperto', ...extra,
});
const act = (id: string, due: string, done = false): Activity => ({
  id, dealId: 'd1', type: 'chiamata', due, note: '', done,
});

// Stage totals ignore deals whose stage no longer exists.
const t = stageTotals([deal('a', 'nuovo', 1500), deal('b', 'nuovo', 500), deal('c', 'fattura', 200), deal('x', 'gone', 9)], DEFAULT_STAGES);
assert.deepEqual(t.nuovo, { count: 2, sum: 2000 });
assert.deepEqual(t.fattura, { count: 1, sum: 200 });
assert.deepEqual(t['in-corso'], { count: 0, sum: 0 });

// Removing a stage moves its deals to the previous one, or to the next when it is the first.
const r1 = removeStage(DEFAULT_STAGES, [deal('a', 'fattura', 1)], 'fattura');
assert.equal(r1.stages.length, 4);
assert.equal(r1.deals[0].stageId, 'documenti');
assert.equal(removeStage(DEFAULT_STAGES, [deal('a', 'nuovo', 1)], 'nuovo').deals[0].stageId, 'documenti');
assert.equal(removeStage([DEFAULT_STAGES[0]], [], 'nuovo').stages.length, 1, 'the last stage is kept');

// First-version deals become linked clients; same name → same client.
const legacy = [
  { id: '1', title: 'Sito', amount: 1, stageId: 'nuovo', createdAt: 5, client: 'Studio Bianchi', phone: '333', email: 'a@b.it' },
  { id: '2', title: 'Logo', amount: 1, stageId: 'nuovo', createdAt: 6, client: ' studio bianchi ' },
  { id: '3', title: 'Senza', amount: 1, stageId: 'nuovo', createdAt: 7, client: '' },
];
const m = migrateDeals(legacy, []);
assert.equal(m.clients.length, 1);
assert.equal(m.clients[0].phone, '333');
assert.equal(m.deals[0].clientId, m.clients[0].id);
assert.equal(m.deals[1].clientId, m.clients[0].id);
assert.equal(m.deals[2].clientId, '');
assert.equal(m.deals[0].outcome, 'aperto');
assert.deepEqual([m.deals[0].ownerId, m.deals[0].items], ['', []]);
assert.ok(!('client' in m.deals[0]) && !('phone' in m.deals[0]));
assert.equal(migrateDeals(m.deals, m.clients).clients.length, 1, 'migration is idempotent');

const now = new Date('2026-11-05T12:00');
assert.equal(dueStatus(act('x', '2026-11-05T09:00'), now), 'overdue');
assert.equal(dueStatus(act('x', '2026-11-05T18:00'), now), 'today');
assert.equal(dueStatus(act('x', '2026-11-06T09:00'), now), 'future');
assert.equal(dueStatus(act('x', '2026-11-01T09:00', true), now), 'done');

const acts = [act('late', '2026-11-07T09:00'), act('first', '2026-11-06T09:00'), act('closed', '2026-11-01T09:00', true)];
assert.equal(nextActivity(acts, 'd1')?.id, 'first');
assert.equal(nextActivity(acts, 'other'), undefined);
const leadActs = [{ ...act('l2', '2026-11-08T09:00'), dealId: '', leadId: 'L1' }, { ...act('l1', '2026-11-07T09:00'), dealId: '', leadId: 'L1' }];
assert.equal(nextActivity([...acts, ...leadActs], 'L1', 'leadId')?.id, 'l1');

const n = now.getTime();
assert.equal(relativeTime(n - 12 * 60000, n), '12 min fa');
assert.equal(relativeTime(n - 3 * 3600000, n), '3 ore fa');
assert.equal(relativeTime(n - 26 * 3600000, n), 'ieri');

assert.equal(formatEuro(1500).replace(/\s/g, ' '), '1.500 €');

// November 2026 starts on Sunday: the grid opens on Monday 26 October.
const grid = monthGrid(2026, 10);
assert.equal(grid.length, 42);
assert.equal(dateKey(grid[0]), '2026-10-26');
assert.equal(dateKey(grid[6]), '2026-11-01');

const won = (amount: number, created: string, closed: string) =>
  deal('w' + amount, 'nuovo', amount, { outcome: 'vinto', createdAt: +new Date(created), closedAt: +new Date(closed) });
const history = [
  won(1000, '2026-10-01', '2026-10-11'),
  won(500, '2026-11-01', '2026-11-03'),
  won(300, '2026-04-01', '2026-04-05'), // outside the 6-month window
  deal('p', 'nuovo', 800, { outcome: 'perso', closedAt: +new Date('2026-11-02') }),
  deal('o', 'nuovo', 700),
];
const months = wonByMonth(history, now);
assert.equal(months.length, 6);
assert.equal(months[0].key, '2026-06');
assert.deepEqual([months[4].sum, months[5].sum], [1000, 500]);

const s = closingStats(history);
assert.equal(s.won, 3);
assert.equal(s.lost, 1);
assert.equal(s.winRate, 0.75);
assert.equal(Math.round(s.avgDaysToClose!), 5); // (10 + 2 + 4) / 3 → 5.33
assert.equal(s.avgWonValue, 600);
assert.equal(closingStats([deal('o', 'nuovo', 1)]).winRate, null);

// Stages saved with the old muted colours get the current bright ones; custom colours are kept.
const refreshed = refreshStageColors([{ id: 'a', name: 'A', color: '#7b8fa6' }, { id: 'b', name: 'B', color: '#123456' }]);
assert.deepEqual(refreshed.map(s => s.color), ['#39a8ef', '#123456']);

const task = (id: string, status: Task['status'], projectId = 'p1'): Task => ({
  id, projectId, status, title: id, due: '', assigneeId: '', createdAt: 0,
});
assert.deepEqual(projectProgress([task('a', 'fatto'), task('b', 'in-corso'), task('c', 'fatto'), task('d', 'fatto', 'p2')], 'p1'), { done: 2, total: 3, ratio: 2 / 3 });
assert.deepEqual(projectProgress([], 'p1'), { done: 0, total: 0, ratio: 0 });

assert.equal(deadlineStatus('', false, now), null);
assert.equal(deadlineStatus('2026-11-04', false, now), 'overdue');
assert.equal(deadlineStatus('2026-11-05', false, now), 'today');
assert.equal(deadlineStatus('2026-11-20', false, now), 'future');
assert.equal(deadlineStatus('2026-11-04', true, now), 'done');

// Task assignees typed as text become employees; same name → same employee.
const mt = migrateTasks([{ id: 'a', assignee: 'Luca' }, { id: 'b', assignee: 'luca ' }, { id: 'c', assignee: '' }], []);
assert.equal(mt.employees.length, 1);
assert.equal(mt.tasks[0].assigneeId, mt.employees[0].id);
assert.equal(mt.tasks[1].assigneeId, mt.employees[0].id);
assert.equal(mt.tasks[2].assigneeId, '');
assert.ok(!('assignee' in mt.tasks[0]));
assert.equal(migrateTasks(mt.tasks, mt.employees).employees.length, 1, 'task migration is idempotent');

// VAT grouped by rate, rounded to the cent.
const tot = itemTotals([
  { productId: '', name: 'Sito', qty: 1, price: 1500, vat: 22 },
  { productId: '', name: 'Ore', qty: 3, price: 33.33, vat: 22 },
  { productId: '', name: 'Libro', qty: 2, price: 10, vat: 4 },
]);
assert.deepEqual(tot.rates, [{ rate: 22, base: 1599.99, tax: 352 }, { rate: 4, base: 20, tax: 0.8 }]);
assert.deepEqual([tot.net, tot.vat, tot.gross], [1619.99, 352.8, 1972.79]);
assert.deepEqual(itemTotals([]), { net: 0, vat: 0, gross: 0, rates: [] });

// Quote numbers count up within a year and restart with the new year.
const q1 = nextQuoteNumber(DEFAULT_SETTINGS, now);
assert.deepEqual(q1, { number: '2026-001', counter: 20260001 });
assert.equal(nextQuoteNumber({ ...DEFAULT_SETTINGS, quoteCounter: q1.counter }, now).number, '2026-002');
assert.equal(nextQuoteNumber({ ...DEFAULT_SETTINGS, quoteCounter: 20260042 }, new Date('2027-01-02')).number, '2027-001');

assert.equal(initials('Laura Ugoci'), 'LU');
assert.equal(initials('  '), '?');
assert.deepEqual(weekRange(now), ['2026-11-02', '2026-11-08']); // Thursday 5 Nov 2026
assert.equal(formatBytes(1536), '2 KB');
assert.equal(formatBytes(3.5 * 1024 * 1024), '3,5 MB');
assert.equal(formatBytes(10 * 1024 ** 3), '10,0 GB');

// Feed keeps the newest first and stays capped.
const f1 = feedEvent('', 'uno');
const f2 = feedEvent('', 'due');
assert.deepEqual(addFeed([f1], f2).map(e => e.text), ['due', 'uno']);
assert.equal(addFeed(Array.from({ length: FEED_LIMIT }, () => f1), f2).length, FEED_LIMIT);

// Rules fire only when enabled and for their trigger.
const rule = (over: Partial<Rule>): Rule => ({ id: 'r', trigger: 'fattura', action: 'activity', activityType: 'chiamata', days: 2, note: 'Sollecito', enabled: true, ...over });
const target = deal('d9', 'fattura', 100, { clientId: 'c1', title: 'Sito' });
const fired = applyRules([rule({}), rule({ enabled: false }), rule({ trigger: 'nuovo' })], 'fattura', target, now);
assert.equal(fired.activities.length, 1);
assert.deepEqual([fired.activities[0].due, fired.activities[0].dealId, fired.activities[0].note], ['2026-11-07T09:00', 'd9', 'Sollecito']);
const onWin = applyRules([rule({ trigger: WON_TRIGGER, action: 'project', note: '' })], WON_TRIGGER, target, now);
assert.deepEqual([onWin.projects[0].name, onWin.projects[0].clientId, onWin.projects[0].dealId], ['Sito', 'c1', 'd9']);
assert.equal(onWin.activities.length, 0);

// Knowledge base text → blocks, never HTML.
assert.deepEqual(parseBlocks('# Titolo\nRiga uno\nriga due\n\n- a\n- b\n## Sotto\n<b>x</b>'), [
  { kind: 'h1', text: 'Titolo' },
  { kind: 'p', text: 'Riga uno riga due' },
  { kind: 'ul', items: ['a', 'b'] },
  { kind: 'h2', text: 'Sotto' },
  { kind: 'p', text: '<b>x</b>' },
]);
assert.deepEqual(splitBold('a **b** c'), [{ text: 'a ', bold: false }, { text: 'b', bold: true }, { text: ' c', bold: false }]);
assert.deepEqual(splitBold('solo ** stelle'), [{ text: 'solo ** stelle', bold: false }]);

// Backups: ours are accepted, anything else is refused with a reason.
const good = { app: 'crm-affari', version: 1, createdAt: 1, data: { 'affari.deals': '[]' }, files: [{ id: 'x', type: 'text/plain', data: 'aGk=' }] };
assert.equal(parseBackup(JSON.stringify(good)).files.length, 1);
assert.throws(() => parseBackup('non json'), /non è JSON/);
assert.throws(() => parseBackup(JSON.stringify({ ...good, app: 'altro' })), /non è un backup di questo CRM/);
assert.throws(() => parseBackup(JSON.stringify({ ...good, data: { 'altra.chiave': '[]' } })), /Voce non valida/);
assert.throws(() => parseBackup(JSON.stringify({ ...good, data: { 'affari.deals': '{rotto' } })), /danneggiata/);
assert.throws(() => parseBackup(JSON.stringify({ ...good, files: [{ id: 1 }] })), /documento/);

// Chat links: international digits only.
assert.equal(chatNumber('333 123 4567'), '393331234567');
assert.equal(chatNumber('+41 79 123 45 67'), '41791234567');
assert.equal(chatNumber('0044 20 1234'), '44201234');
assert.equal(chatNumber(''), '');

// A stage added from the column header lands right after it.
const added = { id: 'x', name: 'X', color: '#000' };
assert.deepEqual(insertStageAfter(DEFAULT_STAGES, 'nuovo', added).map(s => s.id).slice(0, 3), ['nuovo', 'x', 'documenti']);
assert.equal(insertStageAfter(DEFAULT_STAGES, 'fattura-finale', added).at(-1)?.id, 'x');

// Progressive project numbers: old projects by creation date, new ones after the highest, existing numbers untouched.
const proj = (id: string, createdAt: number, number?: number) => ({ id, name: id, description: '', clientId: '', dealId: '', deadline: '', createdAt, number });
assert.deepEqual(numberRecords([proj('b', 2), proj('a', 1)])?.map(p => [p.id, p.number]), [['b', 2], ['a', 1]]);
assert.deepEqual(numberRecords([proj('a', 1, 7), proj('n', 9)])?.map(p => p.number), [7, 8]);
assert.equal(numberRecords([proj('a', 1, 1)]), null);

// Probability: explicit value wins; otherwise by stage position; closed deals are certain.
assert.equal(dealProbability(deal('p', 'nuovo', 0), DEFAULT_STAGES), Math.round(100 / (DEFAULT_STAGES.length + 1)));
assert.equal(dealProbability(deal('p', 'nuovo', 0, { probability: 40 }), DEFAULT_STAGES), 40);

assert.deepEqual([formatMinutes(65), formatMinutes(0), formatMinutes(600)], ['1h05', '0h00', '10h00']);

// Yearly forecast: 12 months from the current one, across the year end; late/missing dates go to '', too far to null.
const fm = forecastMonths(new Date(2026, 10, 7));
assert.deepEqual([fm.length, fm[0], fm[1], fm[11]], [12, '2026-11', '2026-12', '2027-10']);
assert.equal(forecastColumn(deal('f', 'nuovo', 0, { closeDate: '2027-03-15' }), fm), '2027-03');
assert.equal(forecastColumn(deal('f', 'nuovo', 0, { closeDate: '2026-10-31' }), fm), '');
assert.equal(forecastColumn(deal('f', 'nuovo', 0), fm), '');
assert.equal(forecastColumn(deal('f', 'nuovo', 0, { closeDate: '2027-11-01' }), fm), null);
assert.equal(dealProbability(deal('p', 'nuovo', 0, { probability: 40, outcome: 'vinto' }), DEFAULT_STAGES), 100);
assert.equal(dealProbability(deal('p', 'nuovo', 0, { outcome: 'perso' }), DEFAULT_STAGES), 0);

console.log('logic: all checks passed');
