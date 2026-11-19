// Reads the first worksheet of an Excel .xlsx file into rows of strings, the same shape parseCsv returns.
// No library: an .xlsx is a zip of XML files, and the browser (and Node) can inflate zip entries with DecompressionStream.

/** Lazily readable entries of a zip archive, by path. */
function zipEntries(b: Uint8Array): Map<string, () => Promise<string>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1; // "end of central directory" record, within the last 64 KB
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Il file non è un .xlsx valido.');
  const out = new Map<string, () => Promise<string>>();
  const utf8 = new TextDecoder();
  let p = v.getUint32(eocd + 16, true);
  for (let k = v.getUint16(eocd + 10, true); k > 0; k--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Il file .xlsx è danneggiato.');
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = utf8.decode(b.subarray(p + 46, p + 46 + nameLen)).replace(/^\//, '');
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = b.slice(start, start + size);
    out.set(name, async () =>
      utf8.decode(method === 0 ? data : new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())),
    );
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()],
  );
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
/** All <t> text of a shared or inline string (rich text has several runs); phonetic hints (<rPh>) are not content. */
const textOf = (xml: string) =>
  [...xml.replace(/<(\w+:)?rPh\b[\s\S]*?<\/(\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => unescapeXml(m[1])).join('');

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** Excel numbers as the importers expect them: decimals with a comma (Italian), dates as dd/mm/yyyy. */
function formatNumber(raw: string, isDate: boolean, date1904: boolean): string {
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  if (isDate) {
    const d = new Date(Math.round((n - (date1904 ? 24107 : 25569)) * 86400000));
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  }
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace('.', ',');
}

const columnIndex = (ref: string) => [...ref.replace(/\d+$/, '').toUpperCase()].reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0) - 1;

export async function readXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const zip = zipEntries(new Uint8Array(buf));
  const read = async (path: string) => (await zip.get(path)?.()) ?? '';

  // The first sheet in the workbook's order, through its relationship id.
  const workbook = await read('xl/workbook.xml');
  const firstSheet = workbook.match(/<(?:\w+:)?sheet\b[^>]*>/)?.[0] ?? '';
  const relId = firstSheet.match(/\sr:id="([^"]*)"/)?.[1];
  const rel = [...(await read('xl/_rels/workbook.xml.rels')).matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].map(m => m[0]).find(r => attr(r, 'Id') === relId);
  const target = rel ? attr(rel, 'Target') ?? '' : '';
  const sheetPath = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml';
  const sheet = await read(sheetPath);
  if (!sheet) throw new Error('Nel file .xlsx non ho trovato nessun foglio.');

  const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)].map(m => textOf(m[1]));
  const date1904 = /date1904="(1|true)"/.test(workbook);

  // Which cell styles are dates: built-in date formats, or custom ones with day/year codes.
  const styles = await read('xl/styles.xml');
  const customDate = new Set(
    [...styles.matchAll(/<(?:\w+:)?numFmt\b[^>]*>/g)]
      .filter(m => /[dy]/i.test((attr(m[0], 'formatCode') ?? '').replace(/"[^"]*"|\[[^\]]*\]/g, '')))
      .map(m => Number(attr(m[0], 'numFmtId'))),
  );
  const xfs = styles.match(/<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/)?.[0] ?? '';
  const dateStyle = [...xfs.matchAll(/<(?:\w+:)?xf\b[^>]*>/g)].map(m => {
    const id = Number(attr(m[0], 'numFmtId') ?? 0);
    return BUILTIN_DATE_FORMATS.has(id) || customDate.has(id);
  });

  const rows: string[][] = [];
  for (const [, inner] of sheet.matchAll(/<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const row: string[] = [];
    let next = 0;
    for (const [, tagAttrs, body = ''] of inner.matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attr(tagAttrs, 'r');
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      const type = attr(tagAttrs, 't');
      const v = body.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1] ?? '';
      row[col] =
        type === 's' ? shared[Number(v)] ?? ''
        : type === 'inlineStr' ? textOf(body)
        : type === 'b' ? (v === '1' ? 'Sì' : 'No')
        : type === 'str' || type === 'e' ? unescapeXml(v)
        : v === '' ? ''
        : formatNumber(v, dateStyle[Number(attr(tagAttrs, 's') ?? 0)] ?? false, date1904);
    }
    const filled = Array.from(row, c => c ?? '');
    if (filled.some(c => c.trim())) rows.push(filled); // blank lines are skipped, as in parseCsv
  }
  return rows;
}
