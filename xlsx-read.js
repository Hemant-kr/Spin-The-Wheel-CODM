// Reads the first sheet of an .xlsx file with Node's own tools only.
// Row 1 holds the gun types, the names go underneath. Returns [{ name, guns: [] }].
const zlib = require('zlib');

function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not an xlsx');
  const entries = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let i = buf.readUInt16LE(end + 10); i > 0; i--) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('damaged zip');
    const nameLen = buf.readUInt16LE(at + 28);
    entries.set(buf.toString('utf8', at + 46, at + 46 + nameLen),
      { method: buf.readUInt16LE(at + 10), size: buf.readUInt32LE(at + 20), start: buf.readUInt32LE(at + 42) });
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return name => {
    const e = entries.get(name);
    if (!e) return null;
    const from = e.start + 30 + buf.readUInt16LE(e.start + 26) + buf.readUInt16LE(e.start + 28);
    const raw = buf.subarray(from, from + e.size);
    const out = e.method ? zlib.inflateRawSync(raw, { maxOutputLength: 20e6 }) : raw;
    return out.toString('utf8').replace(/<(\/?)[A-Za-z]\w*:/g, '<$1'); // drop namespace prefixes
  };
}

const ENT = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
const attr = (s, n) => (s.match(new RegExp('(?:^|[\\s:])' + n + '="([^"]*)"')) || [])[1];
const texts = s => decode([...s.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(''));

module.exports = function readWeapons(buf) {
  const file = unzip(buf);
  const sheet = (file('xl/workbook.xml') || '').match(/<sheet\s[^>]*>/);
  if (!sheet) throw new Error('no sheet');
  const id = attr(sheet[0], 'r:id') || attr(sheet[0], 'id');
  const rel = [...(file('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\s[^>]*>/g)].map(m => m[0]).find(r => attr(r, 'Id') === id);
  const target = rel ? attr(rel, 'Target') : 'worksheets/sheet1.xml';
  const xml = file(target[0] === '/' ? target.slice(1) : 'xl/' + target);
  if (!xml) throw new Error('no sheet data');
  const shared = [...(file('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));

  const rows = [];
  for (const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells = [];
    let col = -1;
    for (const c of (row[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], 'r');
      col = ref ? [...ref.replace(/\d/g, '')].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : col + 1;
      if (col > 200) break;
      const type = attr(c[1], 't'), v = ((c[2] || '').match(/<v[^>]*>([\s\S]*?)<\/v>/) || [])[1] ?? '';
      const val = type === 's' ? shared[+v] : type === 'inlineStr' ? texts(c[2] || '') : type === 'e' ? '' : decode(v);
      cells[col] = String(val ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    }
    if (cells.some(Boolean)) rows.push(cells);
  }
  const seen = new Set(), types = new Map();
  const [head = [], ...body] = rows;
  for (let c = 0; c < head.length; c++) {
    if (!head[c]) continue;
    const guns = types.get(head[c]) || [];
    for (const r of body) {
      const g = r[c];
      if (g && !seen.has(g.toLowerCase()) && seen.size < 600) { seen.add(g.toLowerCase()); guns.push(g); }
    }
    if (guns.length && types.size < 30) types.set(head[c], guns);
  }
  if (!types.size) throw new Error('no weapons found');
  return [...types].map(([name, guns]) => ({ name, guns }));
};
