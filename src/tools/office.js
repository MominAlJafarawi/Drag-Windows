// Documents, office files and e-books. Microsoft Office is used through PowerShell when installed.
const fs = require('fs');
const path = require('path');
const naming = require('../core/naming');
const documents = require('../core/documents');
const paths = require('../core/paths');
const { fail, exec, temp, remove, extOf } = require('../core/run');
const { kindOfName } = require('../core/kinds');
const { field, allIn, note } = require('./shared');

const apps = { document: 'Word', presentation: 'PowerPoint', spreadsheet: 'Excel' };
const found = {};
async function installed(app) {
  if (!paths.isWin) return false;
  if (found[app] === undefined) {
    found[app] = await exec('reg', ['query', `HKCR\\${app}.Application\\CurVer`]).then(() => true, () => false);
  }
  return found[app];
}

// File paths travel in environment variables so that no quoting can break them.
const scripts = {
  Word: `$a = New-Object -ComObject Word.Application; $a.DisplayAlerts = 0
try { $d = $a.Documents.Open($env:DRAG_SRC, $false, $true); $d.SaveAs2($env:DRAG_DST, [int]$env:DRAG_FMT); $d.Close($false) } finally { $a.Quit() }`,
  Excel: `$a = New-Object -ComObject Excel.Application; $a.DisplayAlerts = $false
try { $d = $a.Workbooks.Open($env:DRAG_SRC, 0, $true)
if ($env:DRAG_FMT -eq 'pdf') { $d.ExportAsFixedFormat(0, $env:DRAG_DST) } else { $d.SaveAs($env:DRAG_DST, [int]$env:DRAG_FMT) }
$d.Close($false) } finally { $a.Quit() }`,
  // PowerPoint has one shared instance: quit only when the user has nothing else open in it.
  PowerPoint: `$a = New-Object -ComObject PowerPoint.Application
try { $d = $a.Presentations.Open($env:DRAG_SRC, -1, 0, 0)
if ($env:DRAG_FMT -eq 'images') { $d.Export($env:DRAG_DST, 'PNG') } else { $d.SaveAs($env:DRAG_DST, [int]$env:DRAG_FMT) }
$d.Close() } finally { if ($a.Presentations.Count -eq 0) { $a.Quit() } }`,
};
async function office(app, src, dest, format) {
  if (!(await installed(app))) fail(`هالعملية بدها Microsoft ${app}`, `This needs Microsoft ${app}`);
  const code = Buffer.from(`$ErrorActionPreference = 'Stop'\n${scripts[app]}`, 'utf16le').toString('base64');
  Object.assign(process.env, { DRAG_SRC: path.resolve(src), DRAG_DST: path.resolve(dest), DRAG_FMT: String(format) });
  await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', code]);
  if (!fs.existsSync(dest)) fail(`${app} ما طلّع الملف`, `${app} did not write the file`);
}

function csvTable(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').replace(/\r/g, '');
  const separator = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === separator || c === '\n') { rows[rows.length - 1].push(cell); cell = ''; if (c === '\n') rows.push([]); }
    else cell += c;
  }
  if (cell) rows[rows.length - 1].push(cell);
  return `<table>${rows.filter((r) => r.length).map((r) => `<tr>${r.map((c) => `<td dir="auto">${documents.escape(c)}</td>`).join('')}</tr>`).join('')}</table>`;
}

async function toPDF(src, dest, useWord) {
  const kind = kindOfName(src);
  const ext = extOf(src);
  if (kind === 'presentation') return office('PowerPoint', src, dest, 32);
  if (kind === 'spreadsheet' && ext !== 'csv') return office('Excel', src, dest, 'pdf');
  if (['doc', 'rtf', 'odt'].includes(ext) || (ext === 'docx' && useWord && (await installed('Word')))) return office('Word', src, dest, 17);
  const body = ext === 'csv' ? csvTable(src) : await documents.htmlBody(src);
  return require('../render').htmlToPdf(documents.page(body, path.basename(src)), dest);
}

const textKinds = ['docx', 'txt', 'md', 'markdown', 'html', 'htm', 'srt', 'epub'];

module.exports = [
  {
    id: 'office.pdf', wheel: 'convert', ar: 'PDF', en: 'PDF', icon: 'doc', accepts: allIn(['document', 'presentation', 'spreadsheet', 'ebook']),
    fields: [field.toggle('word', 'ملفات Word: افتحها بـ Word (أدق للتنسيق)', 'Word files: use Word (keeps layout)', '1')],
    run: async (inputs, o) => {
      const files = [];
      for (const src of inputs) {
        const dest = naming.output(src, 'pdf');
        await toPDF(src, dest, o.word === '1');
        files.push(dest);
      }
      return { files };
    },
  },
  {
    id: 'doc.convert', wheel: 'convert', ar: 'حوّل المستند', en: 'Convert document', icon: 'text',
    accepts: (k, p) => k.length > 0 && p.every((f) => textKinds.includes(extOf(f))),
    fields: [field.choice('to', 'لـ', 'To', 'docx', [['docx', 'Word (docx)'], ['epub', 'EPUB (كتاب)', 'EPUB (e-book)'], ['txt', 'نص عادي (txt)', 'Plain text'], ['html', 'HTML']])],
    run: async (inputs, o) => {
      const files = [];
      for (const src of inputs) {
        if (extOf(src) === o.to) continue;
        const body = await documents.htmlBody(src);
        const title = path.basename(src, path.extname(src));
        const dest = naming.output(src, o.to);
        if (o.to === 'docx') documents.writeDocx(body, dest);
        else if (o.to === 'epub') documents.writeEpub(body, title, dest);
        else fs.writeFileSync(dest, o.to === 'txt' ? documents.plainText(body) : documents.page(body, title));
        files.push(dest);
      }
      if (!files.length) fail('الملفات أصلاً بهالصيغة', 'The files are already in that format');
      return { files };
    },
  },
  {
    id: 'office.convert', wheel: 'convert', ar: 'أوفيس', en: 'Office', icon: 'swap',
    accepts: (k, p) => k.length > 0 && p.every((f) => ['pptx', 'ppt', 'odp', 'xlsx', 'xls', 'ods', 'doc', 'rtf', 'odt'].includes(extOf(f))),
    fields: [field.choice('to', 'لـ', 'To', 'modern', [['modern', 'PowerPoint / Excel / Word (pptx, xlsx, docx)'], ['csv', 'CSV (جداول بس)', 'CSV (spreadsheets)'], ['images', 'صور للشرائح (عروض بس)', 'Slide images']])],
    run: async (inputs, o) => {
      const files = [];
      for (const src of inputs) {
        const kind = kindOfName(src);
        const app = apps[kind];
        if (o.to === 'csv') {
          if (kind !== 'spreadsheet') fail('CSV للجداول بس', 'CSV is for spreadsheets only');
          const dest = naming.output(src, 'csv');
          await office(app, src, dest, 62);
          files.push(dest);
        } else if (o.to === 'images') {
          if (kind !== 'presentation') fail('صور الشرائح للعروض بس', 'Slide images are for presentations only');
          const folder = naming.folderForMany(src, 'Folien');
          await office(app, src, folder, 'images');
          files.push(folder);
        } else {
          const [ext, format] = { document: ['docx', 16], presentation: ['pptx', 24], spreadsheet: ['xlsx', 51] }[kind];
          if (extOf(src) === ext) continue;
          const dest = naming.output(src, ext);
          await office(app, src, dest, format);
          files.push(dest);
        }
      }
      if (!files.length) fail('الملفات أصلاً بهالصيغة', 'The files are already in that format');
      return { files, note: note('عن طريق Microsoft Office', 'Using Microsoft Office') };
    },
  },
];
module.exports.lib = { csvTable, toPDF };
