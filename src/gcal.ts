// Someone's own Google Calendar, read from its private iCal address: only what the calendar page shows (no guests, no reminders).

/** One event on one day, in Rome time. */
export interface GEvent {
  id: string; // unique per day shown
  day: string; // "YYYY-MM-DD"
  time: string; // "HH:MM", '' all day
  end: string; // "HH:MM", '' all day
  title: string;
  where: string;
}

/** The private address Google gives under Impostazioni › Integra calendario: nothing else is ever fetched. */
export const GCAL_RE = /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/?#\s]+\/(private-[0-9a-f]+|public)\/basic\.ics$/;

const DAY = 86_400_000;
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const ROME = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** An iCal date as Rome wall-clock time, kept as UTC milliseconds so day arithmetic ignores daylight saving. */
function when(value: string): { t: number; allDay: boolean } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z?))?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, z] = m;
  if (h === undefined) return { t: Date.UTC(+y, +mo - 1, +d), allDay: true };
  const t = Date.UTC(+y, +mo - 1, +d, +h, +mi);
  if (!z) return { t, allDay: false }; // shortcut: any TZID is read as Rome time, convert it if people abroad use the CRM
  const p = Object.fromEntries(ROME.formatToParts(t).map(x => [x.type, x.value]));
  return { t: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute), allDay: false };
}

/** The days of month `m` that are weekday `b` ("TU" every Tuesday, "2TU" the second, "-1FR" the last Friday). */
function monthDays(y: number, m: number, b: string): number[] {
  const first = new Date(Date.UTC(y, m, 1));
  const days: number[] = [];
  for (let t = +first; new Date(t).getUTCMonth() === first.getUTCMonth(); t += DAY) if (WD[new Date(t).getUTCDay()] === b.slice(-2)) days.push(t);
  const nth = Number(b.slice(0, -2)) || 0;
  return nth ? [days[nth > 0 ? nth - 1 : days.length + nth]].filter(x => x !== undefined) : days;
}

/** The starts of a repeating event up to `hi`. shortcut: BYMONTHDAY, BYSETPOS and yearly BYDAY are ignored; add them if someone's events go missing. */
function occurrences(start: number, rule: string, hi: number): number[] {
  const r = Object.fromEntries(rule.split(';').map(kv => kv.split('='))) as Record<string, string>;
  const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = Number(r.COUNT) || Infinity;
  const until = r.UNTIL && when(r.UNTIL);
  const last = Math.min(hi, until ? until.t + (until.allDay ? DAY - 1 : 0) : hi);
  const byday = r.BYDAY ? r.BYDAY.split(',') : [];
  const d0 = new Date(start);
  const timeOfDay = start - Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate());
  const out: number[] = [];
  for (let i = 0; i < 5000; i++) {
    let cands: number[];
    if (r.FREQ === 'DAILY') cands = [start + i * interval * DAY];
    else if (r.FREQ === 'WEEKLY') {
      const monday = start - ((d0.getUTCDay() + 6) % 7) * DAY + i * interval * 7 * DAY;
      cands = byday.length ? byday.map(b => monday + ((WD.indexOf(b.slice(-2)) + 6) % 7) * DAY).sort((a, b) => a - b) : [start + i * interval * 7 * DAY];
    } else if (r.FREQ === 'MONTHLY' || r.FREQ === 'YEARLY') {
      const m = d0.getUTCMonth() + i * interval * (r.FREQ === 'YEARLY' ? 12 : 1);
      if (r.FREQ === 'MONTHLY' && byday.length) cands = byday.flatMap(b => monthDays(d0.getUTCFullYear(), m, b)).sort((a, b) => a - b).map(t => t + timeOfDay);
      else {
        const t = Date.UTC(d0.getUTCFullYear(), m, d0.getUTCDate()) + timeOfDay;
        cands = new Date(t).getUTCDate() === d0.getUTCDate() ? [t] : []; // the 31st skips shorter months
      }
    } else return [start];
    for (const t of cands) {
      if (t < start) continue;
      if (t > last || out.length >= count) return out;
      out.push(t);
    }
  }
  return out;
}

const text = (v = '') => v.replace(/\\([\\,;nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? ' ' : c)).trim();
const iso = (t: number) => new Date(t).toISOString();

/** The events of an .ics file falling between two days (both included), sorted. */
export function icsEvents(ics: string, from: string, to: string): GEvent[] {
  const raw: Record<string, string[]>[] = [];
  let cur: Record<string, string[]> | null = null;
  let inner = 0; // inside a VALARM or similar block of the event
  for (const line of ics.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT') {
      if (cur) raw.push(cur);
      cur = null;
    } else if (cur && line.startsWith('BEGIN:')) inner++;
    else if (cur && line.startsWith('END:')) inner--;
    else if (cur && !inner) {
      const i = line.indexOf(':');
      if (i > 0) (cur[line.slice(0, i).split(';')[0].toUpperCase()] ??= []).push(line.slice(i + 1));
    }
  }
  const lo = Date.parse(`${from}T00:00:00Z`), hi = Date.parse(`${to}T00:00:00Z`) + DAY;
  // A single changed (or cancelled) occurrence of a repeating event replaces the original one.
  const moved = new Set(raw.filter(e => e['RECURRENCE-ID']).map(e => `${e.UID?.[0]}|${when(e['RECURRENCE-ID'][0])?.t}`));
  const out: GEvent[] = [];
  for (const e of raw) {
    const s = e.DTSTART && when(e.DTSTART[0]);
    if (!s || e.STATUS?.[0] === 'CANCELLED') continue;
    const len = (e.DTEND && when(e.DTEND[0])?.t) ? when(e.DTEND[0])!.t - s.t : s.allDay ? DAY : 0;
    const skip = new Set((e.EXDATE ?? []).flatMap(v => v.split(',')).map(v => when(v)?.t));
    const starts = e.RRULE && !e['RECURRENCE-ID'] ? occurrences(s.t, e.RRULE[0], hi) : [s.t];
    for (const t of starts) {
      if (skip.has(t) || (!e['RECURRENCE-ID'] && moved.has(`${e.UID?.[0]}|${t}`))) continue;
      // An all-day event over several days shows on each of them.
      const days = s.allDay ? Math.min(62, Math.max(1, Math.round(len / DAY))) : 1;
      for (let k = 0; k < days; k++) {
        const day = t + k * DAY;
        if (day + (s.allDay ? DAY : 1) <= lo || day >= hi) continue;
        out.push({
          id: `${e.UID?.[0] ?? ''}@${day}`, day: iso(day).slice(0, 10), time: s.allDay ? '' : iso(t).slice(11, 16), end: s.allDay ? '' : iso(t + len).slice(11, 16),
          title: text(e.SUMMARY?.[0]) || '(senza titolo)', where: text(e.LOCATION?.[0]),
        });
      }
    }
  }
  return out.sort((a, b) => (a.day + (a.time || ' ') < b.day + (b.time || ' ') ? -1 : 1));
}
