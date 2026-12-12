// PDF tools: pages to images, merge, split, compress, PDF/A, pictures to PDF.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { PDFDocument, degrees } = require('pdf-lib');
const naming = require('../core/naming');
const paths = require('../core/paths');
const { fail, run, size, extOf, formatBytes, temp, tempDir, remove } = require('../core/run');
const { field, all, allIn, note } = require('./shared');
const { open } = require('./images').lib;

async function load(file) {
  try {
    return await PDFDocument.load(fs.readFileSync(file));
  } catch (e) {
    if (/encrypted/i.test(e.message)) fail('الملف عليه كلمة سر', 'The PDF has a password');
    fail('ما قدرت أفتح الـ PDF', 'Cannot open the PDF');
  }
}
const save = async (doc, dest) => fs.writeFileSync(dest, await doc.save());
const byName = (a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true });

// A JPEG or PNG of a picture, small enough to embed.
async function embed(doc, file) {
  const base = await (await open(file)).png().toBuffer();
  const meta = await sharp(base).metadata();
  return meta.hasAlpha ? doc.embedPng(base) : doc.embedJpg(await sharp(base).jpeg({ quality: 92 }).toBuffer());
}
async function addImagePage(doc, file, mode) {
  const img = await embed(doc, file);
  if (mode === 'image') {
    const page = doc.addPage([img.width * 0.48, img.height * 0.48]);
    page.drawImage(img, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
    return;
  }
  const landscape = img.width > img.height;
  const [w, h] = landscape ? [841.89, 595.28] : [595.28, 841.89];
  const scale = Math.min((w - 40) / img.width, (h - 40) / img.height);
  const page = doc.addPage([w, h]);
  page.drawImage(img, { x: (w - img.width * scale) / 2, y: (h - img.height * scale) / 2, width: img.width * scale, height: img.height * scale });
}
async function imagesToPdf(inputs, mode) {
  const sorted = [...inputs].sort(byName);
  const doc = await PDFDocument.create();
  for (const file of sorted) await addImagePage(doc, file, mode);
  const dest = naming.output(sorted[0], 'pdf', { tag: sorted.length > 1 ? `${sorted.length}-Bilder` : undefined });
  await save(doc, dest);
  return { files: [dest] };
}

async function toImages(inputs, ext) {
  const render = require('../render');
  const files = [];
  for (const src of inputs) {
    const count = (await load(src)).getPageCount();
    const folder = count >= 5 ? naming.folderForMany(src, 'Seiten') : undefined;
    for (let n = 1; n <= count; n++) {
      const [data] = await render.pdfImages(src, 200, ext, [n]);
      const dest = naming.output(src, ext, { part: count > 1 ? n : undefined, folder });
      fs.writeFileSync(dest, data);
      files.push(dest);
    }
  }
  return { files };
}

// Ghostscript cannot take every non-English path on Windows, so it works on plain names in a temp folder.
async function ghostscript(src, dest, args, helpers = {}, programs = []) {
  const work = tempDir();
  try {
    fs.copyFileSync(src, path.join(work, 'in.pdf'));
    for (const [name, content] of Object.entries(helpers)) fs.writeFileSync(path.join(work, name), content);
    await run('gs', ['-dBATCH', '-dNOPAUSE', '-dQUIET', '-sDEVICE=pdfwrite', ...args, '-sOutputFile=out.pdf', ...programs, 'in.pdf'], { cwd: work });
    fs.copyFileSync(path.join(work, 'out.pdf'), dest);
  } finally {
    remove(work);
  }
}

function iccProfile() {
  const candidates = paths.isWin ? [path.join(paths.stage, 'bin/gs/iccprofiles/srgb.icc')]
    : (() => {
      const cellar = '/opt/homebrew/Cellar/ghostscript';
      return fs.existsSync(cellar) ? fs.readdirSync(cellar).map((v) => path.join(cellar, v, 'share/ghostscript/iccprofiles/srgb.icc')) : [];
    })();
  const found = candidates.find((f) => fs.existsSync(f));
  if (!found) fail('ملف الألوان sRGB مش موجود', 'sRGB profile missing');
  return found;
}
const pdfaDefinition = (title) => `%!
[ /Title (${title.replace(/[^\x20-\x7e]|[()\\]/g, '')}) /DOCINFO pdfmark
[/_objdef {icc_PDFA} /type /stream /OBJ pdfmark
[{icc_PDFA} << /N 3 >> /PUT pdfmark
[{icc_PDFA} (srgb.icc) (r) file /PUT pdfmark
[/_objdef {OutputIntent_PDFA} /type /dict /OBJ pdfmark
[{OutputIntent_PDFA} << /Type /OutputIntent /S /GTS_PDFA1 /DestOutputProfile {icc_PDFA} /OutputConditionIdentifier (sRGB) >> /PUT pdfmark
[{Catalog} << /OutputIntents [ {OutputIntent_PDFA} ] >> /PUT pdfmark
`;
const isPDFA = (file) => /pdfaid:part(>|=['"])2/.test(fs.readFileSync(file).toString('latin1'));

function pageRanges(text, count) {
  return String(text).split(',').flatMap((part) => {
    const [a, b = a] = part.split('-').map((n) => parseInt(n, 10));
    if (!(a >= 1 && a <= count)) return [];
    const end = Math.min(b, count);
    return end >= a ? [Array.from({ length: end - a + 1 }, (_, i) => a - 1 + i)] : [];
  });
}
async function pick(doc, indexes) {
  const out = await PDFDocument.create();
  (await out.copyPages(doc, indexes)).forEach((p) => out.addPage(p));
  return out;
}
// Reorder / rotate / remove: `pages` is [{index, rotation}] in the new order.
async function organise(src, pages) {
  if (!pages.length) fail('ما ضل ولا صفحة', 'No pages left');
  const out = await pick(await load(src), pages.map((p) => p.index));
  out.getPages().forEach((page, i) => page.setRotation(degrees((page.getRotation().angle + pages[i].rotation) % 360)));
  const dest = naming.output(src, 'pdf', { tag: 'sortiert' });
  await save(out, dest);
  return dest;
}

const toImageTool = (ext) => ({
  id: 'pdf.to.' + ext, wheel: 'convert', ar: ext.toUpperCase(), en: ext.toUpperCase(), icon: 'image', accepts: all('pdf'),
  run: (inputs) => toImages(inputs, ext),
});

module.exports = [
  {
    id: 'img.to.pdf', wheel: 'convert', ar: 'PDF', en: 'PDF', icon: 'doc', accepts: all('image'),
    run: (inputs) => imagesToPdf(inputs, 'a4'),
  },
  {
    id: 'img.pdf', wheel: 'tools', ar: 'صور ← PDF', en: 'Images → PDF', icon: 'pages', accepts: all('image'),
    fields: [field.choice('page', 'الصفحة', 'Page', 'a4', [['a4', 'A4'], ['image', 'قد الصورة', 'Image size']])],
    run: (inputs, o) => imagesToPdf(inputs, o.page),
  },
  toImageTool('png'),
  toImageTool('jpg'),
  {
    id: 'pdf.merge', wheel: 'tools', ar: 'دمج PDF', en: 'Merge PDF', icon: 'merge',
    accepts: (k) => k.length >= 2 && allIn(['pdf', 'image'])(k) && k.includes('pdf'),
    run: async (inputs) => {
      const sorted = [...inputs].sort(byName);
      const out = await PDFDocument.create();
      for (const file of sorted) {
        if (extOf(file) === 'pdf') {
          const doc = await load(file);
          (await out.copyPages(doc, doc.getPageIndices())).forEach((p) => out.addPage(p));
        } else await addImagePage(out, file, 'a4');
      }
      const dest = naming.output(sorted.find((f) => extOf(f) === 'pdf'), 'pdf', { tag: 'merged' });
      await save(out, dest);
      return { files: [dest], note: note(`${out.getPageCount()} صفحة`, `${out.getPageCount()} pages`) };
    },
  },
  {
    id: 'pdf.compress', wheel: 'tools', ar: 'ضغط PDF', en: 'Compress PDF', icon: 'compress', accepts: all('pdf'),
    fields: [field.choice('level', 'الضغط', 'Level', 'ebook', [['printer', 'خفيف (للطباعة)', 'Light (print)'], ['ebook', 'متوسط', 'Medium'], ['screen', 'قوي (للشاشة)', 'Strong (screen)']])],
    run: async (inputs, o) => {
      const files = [];
      const notes = [];
      for (const src of inputs) {
        const dest = naming.output(src, 'pdf', { tag: 'small' });
        await ghostscript(src, dest, [`-dPDFSETTINGS=/${o.level}`, '-dCompatibilityLevel=1.6']);
        if (size(dest) > size(src) * 0.97) {
          remove(dest);
          naming.release(dest);
          notes.push(note('الملف أصلاً صغير', 'The file is already small'));
        } else {
          files.push(dest);
          notes.push(`${formatBytes(size(src))} → ${formatBytes(size(dest))}`);
        }
      }
      return { files, note: notes.join(' · ') };
    },
  },
  {
    id: 'pdf.split', wheel: 'tools', ar: 'قسّم PDF', en: 'Split PDF', icon: 'split', accepts: (k) => k.length === 1 && k[0] === 'pdf',
    fields: [field.choice('mode', 'قسّم', 'Split', 'each', [['each', 'كل صفحة لحال', 'Every page'], ['ranges', 'مجموعات', 'Ranges']]),
      field.text('ranges', 'المجموعات', 'Ranges', '', '1-3, 4, 5-8')],
    run: async (inputs, o) => {
      const src = inputs[0];
      const doc = await load(src);
      const count = doc.getPageCount();
      const groups = o.mode === 'ranges' ? pageRanges(o.ranges, count) : doc.getPageIndices().map((i) => [i]);
      if (!groups.length) fail('اكتب صفحات صح، مثلاً 1-3, 4', 'Enter valid pages, e.g. 1-3, 4');
      const folder = groups.length >= 5 ? naming.folderForMany(src, 'Seiten') : undefined;
      const files = [];
      for (const [i, group] of groups.entries()) {
        const dest = naming.output(src, 'pdf', { part: i + 1, folder });
        await save(await pick(doc, group), dest);
        files.push(dest);
      }
      return { files, note: note(`${files.length} ملفات`, `${files.length} files`) };
    },
  },
  {
    id: 'pdf.pdfa', wheel: 'convert', ar: 'PDF/A أرشيف', en: 'PDF/A archive', icon: 'archive', accepts: all('pdf'),
    run: async (inputs) => {
      const files = [];
      for (const src of inputs) {
        const dest = naming.output(src, 'pdf', { tag: 'PDFA' });
        await ghostscript(src, dest, ['-dPDFA=2', '-dNOOUTERSAVE', '-sColorConversionStrategy=RGB', '-dPDFACompatibilityPolicy=1', '--permit-file-read=srgb.icc'],
          { 'srgb.icc': fs.readFileSync(iccProfile()), 'def.ps': pdfaDefinition(path.basename(src, '.pdf')) }, ['def.ps']);
        if (!isPDFA(dest)) { remove(dest); fail('الملف الناتج مش PDF/A', 'The result is not PDF/A'); }
        files.push(dest);
      }
      return { files, note: note('PDF/A-2b للأرشفة', 'PDF/A-2b for archiving') };
    },
  },
  {
    id: 'pdf.organize', wheel: 'tools', ar: 'رتّب الصفحات', en: 'Organize pages', icon: 'grid', ui: 'organizer',
    accepts: (k) => k.length === 1 && k[0] === 'pdf', run: async () => ({ files: [] }),
  },
];
module.exports.lib = { load, pageRanges, organise, isPDFA };
