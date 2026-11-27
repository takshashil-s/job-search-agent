/**
 * src/lib/xlsx.js -- reading the first worksheet of an .xlsx. The test builds
 * small spreadsheets itself (an .xlsx is a zip of XML), stored and deflated.
 */
import { deflateRawSync, crc32 } from 'node:zlib';
import { readXlsx } from '../src/lib/xlsx.js';
import { suite } from './helpers.mjs';

const t = suite('xlsx: reading government spreadsheets');

function zip(files, deflate) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const data = deflate ? deflateRawSync(raw) : raw;
    const nameBuf = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(deflate ? 8 : 0, 8);
    head.writeUInt32LE(crc32(raw), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(nameBuf.length, 26);
    locals.push(head, nameBuf, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(deflate ? 8 : 0, 10);
    cen.writeUInt32LE(crc32(raw), 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(raw.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    centrals.push(cen, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

const files = {
  'xl/sharedStrings.xml': '<sst><si><t>Employer</t></si><si><t>Stripe &amp; Co</t></si><si><r><t>Rich </t></r><r><t>Text Ltd</t></r></si></sst>',
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Count</t></is></c></row>
    <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>40</v></c></row>
    <row r="3"><c r="A3" t="s"><v>2</v></c><c r="C3"><v>7</v></c></row>
    <row r="4"><c r="A4" t="str"><v>Formula &lt;result&gt;</v></c></row>
  </sheetData></worksheet>`,
};

for (const deflate of [true, false]) {
  t.section(deflate ? 'deflated (as Excel writes them)' : 'stored');
  const rows = readXlsx(zip(files, deflate));
  t.eq('shared strings and inline strings', rows[0], ['Employer', 'Count']);
  t.eq('entities decoded, numbers as text', rows[1], ['Stripe & Co', '40']);
  t.eq('rich-text runs joined, a skipped column left blank', rows[2], ['Rich Text Ltd', '', '7']);
  t.eq('a formula\'s cached text', rows[3], ['Formula <result>']);
}
t.throws('not a zip', () => readXlsx(Buffer.from('<html>not found</html>')));

t.done();
