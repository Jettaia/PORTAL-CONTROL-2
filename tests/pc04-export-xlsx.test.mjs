import test from 'node:test';
import assert from 'node:assert/strict';
import { contractsWorkbook } from '../src/pc04-export-xlsx.js';

// Read the actual ZIP entries emitted by the public generator (stored OOXML).
function entries(buffer) {
  assert.ok(Buffer.isBuffer(buffer));
  const files = new Map();
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(buffer.readUInt16LE(offset + 8), 0);
    const size = buffer.readUInt32LE(offset + 18);
    const nameSize = buffer.readUInt16LE(offset + 26);
    const extraSize = buffer.readUInt16LE(offset + 28);
    const start = offset + 30 + nameSize + extraSize;
    files.set(buffer.subarray(offset + 30, offset + 30 + nameSize).toString(), buffer.subarray(start, start + size).toString());
    offset = start + size;
  }
  assert.equal(buffer.readUInt32LE(offset), 0x02014b50);
  return files;
}
const record = { DataServico: '2026-11-09', Valor: '100.25', Status: 'LIBERADA' };
const group = { nome: 'João & Filhos', registros: [record], subtotal: '100.25' };
const base = { grupos: [group], total: '100.25' };
const cell = (sheet, address) => sheet.match(new RegExp(`<c r="${address}"[^>]*>[\\s\\S]*?</c>`))?.[0];

test('exports a single worksheet with four headings, real dates and currency', () => {
  const files = entries(contractsWorkbook(base));
  const sheet = files.get('xl/worksheets/sheet1.xml');
  assert.match(files.get('xl/workbook.xml'), /name="Contratações"/);
  assert.equal((files.get('xl/workbook.xml').match(/<sheet /g) || []).length, 1);
  for (const [column, title] of [['A', 'DATA'], ['B', 'NOME'], ['C', 'VALOR'], ['D', 'TOTAL']]) {
    assert.match(cell(sheet, column + '1'), new RegExp(`>${title}</t>`));
  }
  assert.match(cell(sheet, 'B2'), /João &amp; Filhos/);
  const serial = (Date.UTC(2026, 10, 9) - Date.UTC(1899, 11, 30)) / 86400000;
  assert.match(cell(sheet, 'A2'), new RegExp(`<v>${serial}</v>`));
  assert.doesNotMatch(cell(sheet, 'A2'), /inlineStr/);
  assert.match(cell(sheet, 'C2'), /<v>100.25<\/v>/);
  assert.match(cell(sheet, 'D2'), /<v>100.25<\/v>/);
  assert.match(cell(sheet, 'D3'), /<v>100.25<\/v>/);
  assert.match(cell(sheet, 'A3'), /TOTAL GERAL/);
  assert.match(sheet, /ySplit="1" topLeftCell="A2"/);
  assert.doesNotMatch(sheet, /autoFilter|Editar|precisão|CPF/);
  assert.match(files.get('xl/styles.xml'), /dd\/mm\/yyyy/);
  assert.match(files.get('xl/styles.xml'), /R\$/);
  assert.match(files.get('xl/styles.xml'), /wrapText="1"/);
  assert.match(files.get('xl/styles.xml'), /FFD9D9D9/);
  const formats = [...files.get('xl/styles.xml').match(/<cellXfs[^>]*>(.*?)<\/cellXfs>/s)[1].matchAll(/<xf\b[^>]*>[\s\S]*?<\/xf>/g)].map(match => match[0]);
  assert.match(formats[Number(cell(sheet, 'A2').match(/s="(\d+)"/)[1])], /numFmtId="165"/);
  assert.match(formats[Number(cell(sheet, 'C2').match(/s="(\d+)"/)[1])], /numFmtId="164"/);
  for (const [name, xml] of files) {
    assert.doesNotMatch(name, /vba|externalLink/);
    assert.doesNotMatch(xml, /<f>|TargetMode="External"/);
  }
});

test('preserves large decimal values and precomputed total as text with a conditional explanation', () => {
  const total = '9999999999999999.99';
  const report = { total, grupos: [{ ...group, subtotal: total, registros: [{ ...record, Valor: total }] }] };
  const sheet = entries(contractsWorkbook(report)).get('xl/worksheets/sheet1.xml');
  for (const address of ['C2', 'D2', 'D3']) assert.match(cell(sheet, address), /t="inlineStr".*9999999999999999.99/);
  assert.match(sheet, /precisão.*texto/);
});

test('never turns user strings into formulas and strips illegal XML controls', () => {
  const report = { ...base, grupos: ['=HYPERLINK("https://example.org")', '+SUM(A1)', '-10+20', '@SUM(A1)'].map(nome => ({ ...group, nome: nome + '\u0000\u000b<svg>&' })) };
  const sheet = entries(contractsWorkbook(report)).get('xl/worksheets/sheet1.xml');
  for (const row of [2, 4, 6, 8]) assert.match(cell(sheet, `B${row}`), /t="inlineStr"/);
  assert.match(sheet, /&lt;svg&gt;&amp;/);
  assert.doesNotMatch(sheet, /[\u0000\u000b]|<f>|<svg>/);
});

test('empty results retain headers and a zero numeric total', () => {
  const sheet = entries(contractsWorkbook({ grupos: [], total: '0.00' })).get('xl/worksheets/sheet1.xml');
  assert.match(cell(sheet, 'D1'), />TOTAL<\/t>/);
  assert.match(cell(sheet, 'A2'), />TOTAL GERAL<\/t>/);
  assert.match(cell(sheet, 'D2'), /<v>0.00<\/v>/);
});

test('15-digit amounts stay numeric and fractional cents beyond that boundary remain exact text', () => {
  const values = ['1234567890123.45', '12345678901234.56', '1000000000000000.00', '1000000000000000.01', '-123.45', '0.01'];
  const report = { ...base, grupos: [{ ...group, registros: values.map(Valor => ({ ...record, Valor })) }] };
  const sheet = entries(contractsWorkbook(report)).get('xl/worksheets/sheet1.xml');
  for (const row of [2, 4, 6, 7]) assert.doesNotMatch(cell(sheet, `C${row}`), /inlineStr/);
  assert.match(cell(sheet, 'C3'), /t="inlineStr".*12345678901234.56/);
  assert.match(cell(sheet, 'C5'), /t="inlineStr".*1000000000000000.01/);
});

test('date-only cells handle leap days and never silently roll invalid dates forward', () => {
  const dates = ['2024-02-29', '2026-02-29', null, '1900-01-01', '1900-03-01'];
  const sheet = entries(contractsWorkbook({ ...base, grupos: [{ ...group, registros: dates.map(DataServico => ({ ...record, DataServico })) }] })).get('xl/worksheets/sheet1.xml');
  assert.match(cell(sheet, 'A2'), /<v>45351<\/v>/);
  assert.match(cell(sheet, 'A3'), /inlineStr.*2026-02-29/);
  assert.match(cell(sheet, 'A4'), /inlineStr/);
  assert.match(cell(sheet, 'A5'), /<v>1<\/v>/);
  assert.match(cell(sheet, 'A6'), /<v>61<\/v>/);
});

test('cancelled rows stay in their own worksheet with numeric dates and amounts', () => {
  const cancelledGroup = { nome: 'Prestador cancelado', registros: [{ ...record, Valor: '75.50', Status: 'CANCELADA' }] };
  const report = { ...base, gruposCancelados: [cancelledGroup] };
  const files = entries(contractsWorkbook(report));
  const main = files.get('xl/worksheets/sheet1.xml');
  const cancelled = files.get('xl/worksheets/sheet2.xml');
  assert.match(files.get('xl/workbook.xml'), /name="Contratações" sheetId="1" r:id="rId1".*name="Canceladas" sheetId="2" r:id="rId2"/);
  assert.match(files.get('[Content_Types].xml'), /PartName="\/xl\/worksheets\/sheet2.xml"/);
  assert.match(files.get('xl/_rels/workbook.xml.rels'), /Id="rId2"[^>]+Target="worksheets\/sheet2.xml"/);
  assert.match(cell(main, 'D3'), /<v>100.25<\/v>/);
  assert.doesNotMatch(main, /Prestador cancelado|75\.50/);
  assert.match(cell(cancelled, 'A2'), /s="5"><v>\d+<\/v>/);
  assert.match(cell(cancelled, 'B2'), /Prestador cancelado/);
  assert.match(cell(cancelled, 'C2'), /<v>75.50<\/v>/);
  assert.doesNotMatch(cancelled, /TOTAL|João|<c r="D/);

  const onlyCancelled = entries(contractsWorkbook({ ...report, total: '0.00', grupos: [] }));
  assert.match(onlyCancelled.get('xl/workbook.xml'), /<sheets><sheet name="Canceladas"[^>]+\/><\/sheets>/);
  assert.equal(onlyCancelled.get('xl/worksheets/sheet1.xml'), cancelled);
});
