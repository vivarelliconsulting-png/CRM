import assert from 'node:assert/strict';
import { GCAL_RE, icsEvents } from './gcal.ts';

const ics = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT', 'UID:a', 'DTSTART:20261127T090000Z', 'DTEND:20261127T100000Z', 'SUMMARY:Dentista\\, controllo', 'LOCATION:Via Roma 1', 'BEGIN:VALARM', 'DESCRIPTION:non io', 'END:VALARM', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:b', 'DTSTART;VALUE=DATE:20261130', 'DTEND;VALUE=DATE:20261202', 'SUMMARY:Ferie', 'END:VEVENT',
  // Every Monday and Wednesday at 8:30, one Wednesday skipped, one Monday moved, until 9 December.
  'BEGIN:VEVENT', 'UID:c', 'DTSTART;TZID=Europe/Rome:20261123T083000', 'DTEND;TZID=Europe/Rome:20261123T090000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261209T235959Z',
  'EXDATE;TZID=Europe/Rome:20261125T083000', 'SUMMARY:Pal', ' estra', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:c', 'RECURRENCE-ID;TZID=Europe/Rome:20261130T083000', 'DTSTART;TZID=Europe/Rome:20261130T180000', 'DTEND;TZID=Europe/Rome:20261130T183000', 'SUMMARY:Palestra (sera)', 'END:VEVENT',
  // The last Friday of each month, three times.
  'BEGIN:VEVENT', 'UID:d', 'DTSTART;TZID=Europe/Rome:20261030T150000', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3', 'SUMMARY:Riunione', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e', 'DTSTART:20261128T100000Z', 'STATUS:CANCELLED', 'SUMMARY:Annullato', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const got = icsEvents(ics, '2026-11-23', '2026-12-31').map(e => `${e.day} ${e.time || 'tutto'} ${e.title}`);
assert.deepEqual(got, [
  '2026-11-23 08:30 Palestra',
  '2026-11-27 10:00 Dentista, controllo', // 9:00 UTC is 10:00 in Rome in November
  '2026-11-27 15:00 Riunione',
  '2026-11-30 tutto Ferie',
  '2026-11-30 18:00 Palestra (sera)',
  '2026-12-01 tutto Ferie', // DTEND of an all-day event is the day after
  '2026-12-02 08:30 Palestra',
  '2026-12-07 08:30 Palestra',
  '2026-12-09 08:30 Palestra',
  '2026-12-25 15:00 Riunione',
]);
const dentist = icsEvents(ics, '2026-11-27', '2026-11-27').find(e => e.title.startsWith('Dentista'))!;
assert.equal(dentist.end, '11:00');
assert.equal(dentist.where, 'Via Roma 1');
assert.deepEqual(icsEvents(ics, '2026-12-03', '2026-12-06'), []);

assert.ok(GCAL_RE.test('https://calendar.google.com/calendar/ical/mario.rossi%40gmail.com/private-0123abcd/basic.ics'));
for (const bad of ['http://calendar.google.com/calendar/ical/x/private-01/basic.ics', 'https://evil.com/calendar/ical/x/private-01/basic.ics', 'https://calendar.google.com.evil.com/calendar/ical/x/private-01/basic.ics', 'https://calendar.google.com/calendar/ical/x/private-01/basic.ics?x=1']) {
  assert.ok(!GCAL_RE.test(bad), bad);
}
console.log('gcal: all checks passed');
