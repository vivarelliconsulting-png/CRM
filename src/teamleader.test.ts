import assert from 'node:assert/strict';
import { isTeamleaderExport, isTeamleaderQuotesExport, teamleaderQuoteRows, teamleaderRows, type TeamleaderExport, type TeamleaderQuotesExport } from './teamleader.ts';
import { projectFromImport, quoteFromImport, taskFromImport } from './crm.ts';

// Shapes as Teamleader's API returns them (projects-v2/projects.list, projectLines.list), trimmed to the fields used.
const raw: TeamleaderExport = {
  projects: [
    {
      id: 'p1', project_key: 106, title: 'Rossi Impianti', description: 'Social media', status: 'open', start_date: '2027-01-15', end_date: '2028-01-14',
      billing_method: 'fixed_price', fixed_price: { amount: 1200.5 }, template_status: 'not_a_template',
      owners: [{ type: 'user', id: 'u1' }], assignees: [{ assignee: { type: 'user', id: 'u2' } }],
      customers: [{ type: 'company', id: 'c1' }], primary_customer: null,
    },
    { id: 'p2', project_key: 7, title: 'Modello sito', status: 'closed', billing_method: 'time_and_materials', template_status: 'template', owners: [], customers: [] },
  ],
  included: { company: [{ id: 'c1', name: 'Rossi Impianti SRL' }], contact: [] },
  users: [{ id: 'u1', first_name: 'Carlo', last_name: 'Vivarelli' }, { id: 'u2', first_name: 'Anna', last_name: 'Rossi' }],
  workTypes: [{ id: 'w1', name: 'Grafica' }],
  lines: {
    p1: {
      data: [
        { line: { type: 'nextgenProjectGroup', id: 'g1' } },
        { line: { type: 'nextgenTask', id: 't2' } },
        { line: { type: 'nextgenTask', id: 't1' } },
      ],
      included: {
        nextgenProjectGroup: [{ id: 'g1', title: 'Avvio' }],
        nextgenTask: [
          { id: 't1', title: 'Piano editoriale', status: 'on_hold', group: { id: 'g1' }, end_date: '2027-02-01', assignees: [{ assignee: { id: 'u2' } }], work_type: { id: 'w1' }, billing_method: 'user_rate', description: ' Due post a settimana\nsu LinkedIn ' },
          { id: 't2', title: 'Kick-off', status: 'done', group: { id: 'g1' }, billing_method: 'non_billable' },
        ],
      },
    },
  },
  // Kick-off blocks the editorial plan, directly and through its group (which also holds the plan itself: no self-dependency, no duplicate).
  dependencies: {
    p1: [
      { blocker: { type: 'nextgenTask', id: 't2' }, dependent: { type: 'nextgenTask', id: 't1' }, status: 'met' },
      { blocker: { type: 'nextgenProjectGroup', id: 'g1' }, dependent: { type: 'nextgenTask', id: 't1' } },
      { blocker: { type: 'nextgenTask', id: 'gone' }, dependent: { type: 'nextgenTask', id: 't2' } },
    ],
  },
};

assert.ok(isTeamleaderExport(raw));
assert.ok(!isTeamleaderExport({ projects: 'x' }));

const { projects, tasks } = teamleaderRows(raw);
assert.deepEqual(projects[0], {
  number: '106', name: 'Rossi Impianti', status: 'open', client: 'Rossi Impianti SRL', owner: 'Carlo Vivarelli', participants: 'Anna Rossi',
  startDate: '2027-01-15', deadline: '2028-01-14', billing: 'fixed_price', price: '1200,5', description: 'Social media', template: '',
});
assert.equal(projects[1].template, 'sì');
// Work-breakdown order is kept (Kick-off first), and the group's own line is not a task.
assert.deepEqual(tasks.map(t => t.title), ['Kick-off', 'Piano editoriale']);
assert.equal(tasks[0].dependsOn, ''); // its blocker is not in the project any more
assert.deepEqual(tasks[1], {
  projectNumber: '106', title: 'Piano editoriale', group: 'Avvio', description: 'Due post a settimana\nsu LinkedIn', status: 'on_hold', startDate: '', due: '2027-02-01', assignee: 'Anna Rossi', workType: 'Grafica', billing: 'user_rate', ref: 't1', dependsOn: 't2',
});

// The rows go through the CRM's ordinary importers unchanged.
const employees = [{ id: 'e1', name: 'Carlo Vivarelli' }, { id: 'e2', name: 'Anna Rossi' }] as Parameters<typeof projectFromImport>[1];
const p = projectFromImport(projects[0], employees);
assert.equal(p.number, 106);
assert.equal(p.status, 'aperto');
assert.equal(p.billing, 'fisso');
assert.equal(p.price, 1200.5);
assert.equal(p.ownerId, 'e1');
assert.deepEqual(p.participantIds, ['e2']);
const m = projectFromImport(projects[1], employees);
assert.equal(m.status, 'chiuso');
assert.equal(m.template, true);
assert.equal(m.billing, 'tempo');
const t = taskFromImport(tasks[1], employees);
assert.equal(t.status, 'in-attesa');
assert.equal(t.assigneeId, 'e2');
assert.equal(t.billing, 'costo-utente');
assert.equal(t.workType, 'Grafica');
assert.equal(t.description, 'Due post a settimana\nsu LinkedIn');
assert.equal(taskFromImport(tasks[0], employees).description, undefined);
assert.equal(taskFromImport(tasks[0], employees).billing, 'non-fatturabile');

// Quotes: deal 12 has a refused revision and an accepted one (the accepted one is kept); deal 13 has an unsent quote.
const quotesRaw: TeamleaderQuotesExport = {
  quotations: [
    { id: 'q1', deal: { id: 'd1' }, title: 'Preventivo 12', status: 'refused', sent: true, created_at: '2026-09-17T10:00:00+00:00' },
    { id: 'q2', deal: { id: 'd1' }, title: 'Preventivo 12', status: 'accepted', sent: true, created_at: '2026-09-10T10:00:00+00:00', accepted_at: '2026-09-22T08:00:00+00:00', expiry: { expires_after: '2026-10-10' } },
    { id: 'q3', deal: { id: 'd2' }, title: 'Preventivo 13', status: 'expired', sent: false, created_at: '2026-10-01T10:00:00+00:00' },
  ],
  lines: {
    q1: [{ line_items: [{ description: 'Vecchia offerta', quantity: 1, unit_price: { amount: 22200 }, tax: { id: 't22' } }] }],
    q2: [{ line_items: [
      { description: 'Networking', quantity: 2, unit_price: { amount: 1000 }, tax: { id: 't22' }, discount: { type: 'percentage', value: 10 } },
      { description: 'Spazio web', quantity: 2500, unit_price: { amount: 0.052 }, tax: { id: 't0' } },
    ] }],
    q3: [],
  },
  deals: [
    { id: 'd1', title: 'Sviluppo networking', reference: '12', status: 'won', closed_at: '2026-09-22T08:00:00+00:00', lead: { customer: { type: 'company', id: 'c1' }, contact_person: { type: 'contact', id: 'p1' } },
      responsible_user: { type: 'user', id: 'u1' }, current_phase: { id: 'ph2' }, pipeline: { id: 'pl1' }, source: { id: 's1' } },
    { id: 'd2', title: 'Sito', reference: '13', status: 'lost', lead: { customer: { type: 'contact', id: 'p1' } }, current_phase: { id: 'ph3' }, pipeline: { id: 'pl1' }, lost_reason: { remark: 'Fuori budget' } },
  ],
  included: {
    company: [{ id: 'c1', name: 'Bianchi srl' }], contact: [{ id: 'p1', first_name: 'Giulia', last_name: 'Bianchi' }], user: [{ id: 'u1', first_name: 'Carlo', last_name: 'Vivarelli' }],
    dealPhase: [{ id: 'ph2', name: 'Accettato' }, { id: 'ph3', name: 'Perso' }],
  },
  taxRates: [{ id: 't22', rate: 0.22 }, { id: 't0', rate: 0 }],
  sources: [{ id: 's1', name: 'Passaparola' }],
  pipelines: [
    { id: 'pl1', name: 'Pipeline di vendita', phases: [{ id: 'ph1', name: 'Nuovo' }, { id: 'ph2', name: 'Accettato' }, { id: 'ph3', name: 'Perso' }] },
    { id: 'pl2', name: 'Test', phases: [{ id: 'ph9', name: 'Nuovo' }] },
  ],
};
assert.ok(isTeamleaderQuotesExport(quotesRaw));
assert.ok(!isTeamleaderQuotesExport(raw));
const qr = teamleaderQuoteRows(quotesRaw);
assert.equal(qr.deals, 2);
assert.deepEqual(qr.pipelines.map(p => [p.name, p.stages.map(s => s.name)]), [['Pipeline di vendita', ['Nuovo', 'Accettato', 'Perso']]]); // "Test" has no deals
const q12 = quoteFromImport(qr.rows.filter(r => r.quoteNumber === '12'), employees);
assert.equal(q12.quoteStatus, 'accettato');
assert.equal(q12.outcome, 'vinto');
assert.equal(q12.quoteAcceptedAt, '2026-09-22');
assert.equal(q12.quoteValidUntil, '2026-10-10');
assert.equal(q12.ownerId, 'e1');
// the 10% discount goes into the price; 0.052 is not read as fifty-two
assert.deepEqual(q12.items.map(i => [i.name, i.qty, i.price, i.vat]), [['Networking', 2, 900, 22], ['Spazio web', 2500, 0.052, 0]]);
assert.equal(q12.amount, 1930);
const r12 = qr.rows.find(r => r.quoteNumber === '12')!;
assert.deepEqual([r12.company, r12.contact, r12.stage, r12.source, r12.pipeline], ['Bianchi srl', 'Giulia Bianchi', 'Accettato', 'Passaparola', 'pl1']);
const r13 = qr.rows.filter(r => r.quoteNumber === '13');
assert.equal(r13.length, 1); // a quote without lines still makes its deal
assert.deepEqual([r13[0].company, r13[0].contact, r13[0].lostReason], ['', 'Giulia Bianchi', 'Fuori budget']);
const q13 = quoteFromImport(r13, employees);
assert.equal(q13.quoteStatus, 'emesso'); // expired but never sent
assert.equal(q13.outcome, 'perso');
assert.deepEqual(q13.items, []);

console.log('teamleader: ok');
