// Saves every Teamleader Focus project (with its work breakdown) and quote (with its deal and lines) to files — for a CRM that cannot reach Teamleader itself
// (e.g. the online version): Progetti › Da Teamleader › «Carica file» takes teamleader-raw.json.
// The two CSV files are the same data for Progetti › Importa and then Task › Importa, or for Excel.
//
// Usage: start Chrome with  chrome.exe --remote-debugging-port=9333 --user-data-dir=<a separate folder>,
//        log into https://focus.teamleader.eu, then  node tools/teamleader-export.mjs [output folder] [port]
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fetchTeamleader } from '../server/teamleader.ts';
import { teamleaderRows, teamleaderQuoteRows } from '../src/teamleader.ts';
import { PROJECT_FIELDS, TASK_FIELDS, QUOTE_FIELDS } from '../src/csvFields.ts';

const outDir = resolve(process.argv[2] ?? 'teamleader-export');
const raw = await fetchTeamleader(Number(process.argv[3]) || 9333);
const { projects, tasks } = teamleaderRows(raw);

/** Rows keyed by field → CSV with the CRM's column labels (";" and a BOM, as Excel likes). */
const csv = (rows, fields) => {
  const cell = v => { const s = String(v ?? ''); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [fields.map(f => f.label), ...rows.map(r => fields.map(f => r[f.key]))].map(r => r.map(cell).join(';')).join('\r\n');
};
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'teamleader-raw.json'), JSON.stringify(raw));
writeFileSync(join(outDir, 'teamleader-progetti.csv'), csv(projects, PROJECT_FIELDS));
writeFileSync(join(outDir, 'teamleader-task.csv'), csv(tasks, TASK_FIELDS));
console.log(`${projects.length} progetti (${projects.filter(p => p.template).length} modelli), ${tasks.length} task → ${outDir}`);

// Quotes: teamleader-preventivi.json for Preventivi › Da Teamleader › «Carica file»; the CSV for Preventivi › Importa or Excel.
const quotesRaw = await fetchTeamleader(Number(process.argv[3]) || 9333, 'quotes');
const quotes = teamleaderQuoteRows(quotesRaw);
writeFileSync(join(outDir, 'teamleader-preventivi.json'), JSON.stringify(quotesRaw));
writeFileSync(join(outDir, 'teamleader-preventivi.csv'), csv(quotes.rows, QUOTE_FIELDS));
console.log(`${quotes.deals} preventivi, ${quotes.rows.filter(r => r.line).length} righe → ${outDir}`);
