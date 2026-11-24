import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readXlsx } from './xlsx.ts';

// A minimal .xlsx built by hand: a zip (deflated and stored entries) of the XML parts Excel writes.
function zip(files: Record<string, string>): ArrayBuffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const stored = name.endsWith('.rels'); // exercise both compression methods
    const data = stored ? raw : deflateRawSync(raw);
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    centrals.push(central, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...locals, cd, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

const book = zip({
  'xl/workbook.xml': '<workbook><sheets><sheet name="Clienti" sheetId="2" r:id="rId7"/><sheet name="Altro" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId7" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
  'xl/sharedStrings.xml': '<sst><si><t>Nome</t></si><si><t>Importo</t></si><si><r><t>Rossi </t></r><r><t xml:space="preserve">&amp; Figli</t></r></si><si><t>Chiusura</t></si></sst>',
  'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>foglio sbagliato</t></is></c></row></sheetData></worksheet>',
  'xl/worksheets/sheet2.xml':
    '<worksheet><sheetData>' +
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>3</v></c></row>' +
    '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>1234.5</v></c><c r="C2" s="1"><v>46337</v></c></row>' +
    '<row r="3"/><row r="4"><c r="A4" s="1"/></row>' + // blank rows are skipped
    '<row r="5"><c r="A5" t="inlineStr"><is><t>Bianchi</t></is></c><c r="C5" s="2"><v>46000</v></c></row>' + // gap in column B; 45658 is 1/1/2025 in Excel
    '</sheetData></worksheet>',
});

assert.deepEqual(await readXlsx(book), [
  ['Nome', 'Importo', 'Chiusura'],
  ['Rossi & Figli', '1234,5', '11/11/2026'],
  ['Bianchi', '', '09/12/2025'],
]);
// Hostile files are refused quickly instead of freezing the page.
const hostile = (sheet: string, shared = '') => readXlsx(zip({ 'xl/worksheets/sheet1.xml': sheet, 'xl/sharedStrings.xml': shared }));
await assert.rejects(hostile('<row><c r="ZZZZZZ1"><v>1</v></c></row>'), /danneggiato/);
await assert.rejects(hostile('<row><c r="XFD1"><v>1</v></c></row>'.repeat(400)), /troppo grande/);
await assert.rejects(hostile(' '.repeat(60 * 1024 * 1024)), /troppo grande/);
const started = Date.now();
for (const tag of ['si', 't', 'rPh', 'row', 'c', 'v']) await hostile(`<row><c>${`<${tag}>`.repeat(100_000)}</c></row>`, `<si>${`<${tag}>`.repeat(100_000)}</si>`);
assert.ok(Date.now() - started < 5000);
assert.deepEqual(await hostile('<row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row>', '<sst><si><t>uno</t><rPh><t>x</t></rPh><t>!</t></si><si/></sst>'), [['uno!', '']]);

await assert.rejects(readXlsx(new TextEncoder().encode('non è uno zip').buffer as ArrayBuffer), /non è un \.xlsx valido/);

console.log('xlsx: all checks passed');
