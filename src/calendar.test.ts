import assert from 'node:assert/strict';
import type { Activity, Deal, Task } from './logic.ts';
import { alertAt, calendarEntries, dueAlerts, entryAt, entryOrder, weekDays, type Alert } from './calendar.ts';

const deal = { id: 'd1', title: 'Sito Rossi', amount: 0, clientId: '', ownerId: '', stageId: 'nuovo', createdAt: 0, outcome: 'aperto', items: [] } as unknown as Deal;
const call: Activity = { id: 'a1', dealId: 'd1', type: 'chiamata', due: '2026-11-20T15:30', note: '', done: false };
const task = { id: 't1', projectId: '', title: 'Bilancio', status: 'da-fare', due: '2026-11-25', assigneeId: '', createdAt: 0 } as unknown as Task;
const now = new Date(2026, 10, 19, 10, 0);

const entries = calendarEntries({ activities: [call], deals: [deal], tasks: [task], projects: [], invoices: [] }, now);
assert.deepEqual(entries.map(e => e.key), ['activity:a1', 'task:t1']);
assert.equal(+entryAt(entries[0]), +new Date(2026, 10, 20, 15, 30), 'activities fall at their time');
assert.equal(+entryAt(entries[1]), +new Date(2026, 10, 25, 9, 0), 'all-day deadlines fall at 9:00');
assert.equal(+alertAt(entries[0], 60), +new Date(2026, 10, 20, 14, 30));
assert.deepEqual([...entries].reverse().sort(entryOrder).map(e => e.kind), ['activity', 'task'], 'timed entries come first');

// An alert rings once its time has come, only for its owner, and stops when closed or the entry is done.
const a = (id: string, key: string, offset: number, extra: Partial<Alert> = {}): Alert => ({ id, key, offset, ownerId: 'me', ...extra });
const alerts = [a('x1', 'activity:a1', 1440), a('x2', 'task:t1', 1440), a('x3', 'activity:a1', 1440, { ownerId: 'altro' }), a('x4', 'activity:a1', 0, { dismissed: true }), a('x5', 'missing:1', 0)];
assert.deepEqual(dueAlerts(alerts, entries, 'me', new Date(2026, 10, 19, 15, 29)).map(r => r.alert.id), []);
assert.deepEqual(dueAlerts(alerts, entries, 'me', new Date(2026, 10, 19, 15, 30)).map(r => r.alert.id), ['x1']);
assert.deepEqual(dueAlerts(alerts, entries, 'me', new Date(2026, 10, 24, 9, 0)).map(r => r.alert.id), ['x1', 'x2']);
const doneEntries = calendarEntries({ activities: [{ ...call, done: true }], deals: [deal], tasks: [], projects: [], invoices: [] }, now);
assert.deepEqual(dueAlerts(alerts, doneEntries, 'me', new Date(2026, 10, 21)).map(r => r.alert.id), [], 'done entries do not ring');

// Weeks run Monday to Sunday, also across a month end.
assert.deepEqual(weekDays(new Date(2026, 11, 2)).map(d => d.getDate()), [30, 1, 2, 3, 4, 5, 6]);
assert.deepEqual(weekDays(new Date(2026, 10, 22)).map(d => d.getDay()), [1, 2, 3, 4, 5, 6, 0]);

console.log('calendar: all checks passed');
