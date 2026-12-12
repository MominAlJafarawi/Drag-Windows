// Text documents as HTML: reading them, and writing Word and EPUB files.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zip = require('./zip');
const { fail, extOf } = require('./run');

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unescape = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return entities[e.toLowerCase()] ?? m;
  return String.fromCodePoint(parseInt(e[1] === 'x' ? e.slice(2) : e.slice(1), e[1] === 'x' ? 16 : 10));
});

function readText(file) {
  const b = fs.readFileSync(file);
  if (b[0] === 0xff && b[1] === 0xfe) return b.toString('utf16le', 2);
  return b.toString('utf8').replace(/^﻿/, '');
}

const paragraph = (line, tag = 'p') => `<${tag} dir="auto">${escape(line)}</${tag}>`;
function markdown(text) {
  return text.replace(/\r/g, '').split('\n').map((raw) => {
    const line = raw.replace(/\*\*|__/g, '');
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) return paragraph(h[2], 'h' + h[1].length);
    const item = line.match(/^\s*[-*+]\s+(.*)$/);
    if (item) return paragraph('• ' + item[1]);
    return line.trim() ? paragraph(line) : '';
  }).join('\n');
}

// The body of a document as HTML.
async function htmlBody(file) {
  const ext = extOf(file);
  if (ext === 'md' || ext === 'markdown') return markdown(readText(file));
  if (['txt', 'srt'].includes(ext)) return readText(file).replace(/\r/g, '').split('\n').map((l) => (l.trim() ? paragraph(l) : '')).join('\n');
  if (ext === 'html' || ext === 'htm') {
    const text = readText(file);
    const body = text.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    return (body ? body[1] : text).replace(/<script[\s\S]*?<\/script>/gi, '');
  }
  if (ext === 'epub') return epubBody(file);
  if (ext === 'docx') {
    const mammoth = require('mammoth');
    return (await mammoth.convertToHtml({ path: file })).value.replace(/<(p|h\d|li|td)>/g, '<$1 dir="auto">');
  }
  fail(`ملف ${ext} بدو Microsoft Word`, `.${ext} files need Microsoft Word`);
}

const page = (body, title = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${escape(title)}</title><style>
body{font:12pt/1.5 "Segoe UI",Arial,sans-serif;color:#111;margin:0}p{margin:0 0 6pt;white-space:pre-wrap;unicode-bidi:plaintext}
h1,h2,h3,h4{unicode-bidi:plaintext;line-height:1.3}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:3pt 6pt;text-align:start}img{max-width:100%}
</style></head><body>${body}</body></html>`;

// Block-level text of a body: [{heading: 0..6, text}]
function blocks(body) {
  const marked = body.replace(/<br\s*\/?>/gi, '\n').replace(/<(h[1-6])\b[^>]*>/gi, '\u0001$1\u0002')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\u0001').replace(/<\/t[dh]>/gi, '\t').replace(/<[^>]+>/g, '');
  return marked.split('\u0001').flatMap((part) => {
    const m = part.match(/^(?:h([1-6])\u0002)?([\s\S]*)$/);
    const text = unescape(m[2]).replace(/^\s+|\s+$/g, '');
    return text ? [{ heading: Number(m[1] || 0), text }] : [];
  });
}
const plainText = (body) => blocks(body).map((b) => b.text).join('\n') + '\n';
const isRTL = (s) => /^[^\p{L}]*[֐-ࣿיִ-ﻼ]/u.test(s);

function writeDocx(body, dest) {
  const sizes = [0, 36, 30, 26, 24, 22, 22];
  const run = (text, props) => text.split('\n').map((line, i) => `<w:r><w:rPr>${props}</w:rPr>${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${escape(line)}</w:t></w:r>`).join('');
  const paragraphs = blocks(body).map(({ heading, text }) => {
    const rtl = isRTL(text);
    const size = heading ? sizes[heading] : 22;
    const props = `${heading ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${rtl ? '<w:rtl/>' : ''}`;
    return `<w:p><w:pPr>${rtl ? '<w:bidi/>' : ''}<w:spacing w:after="120"/></w:pPr>${run(text, props)}</w:p>`;
  }).join('');
  zip.write(dest, [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', data: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:bottom="1134" w:left="1134" w:right="1134"/></w:sectPr></w:body></w:document>` },
  ]);
}

function writeEpub(body, title, dest) {
  const parts = blocks(body);
  const rtl = isRTL(parts.map((p) => p.text).join(' '));
  const lang = rtl ? 'ar' : 'de';
  const dir = rtl ? 'rtl' : 'ltr';
  const content = parts.map((p) => (p.heading ? `<h2 dir="auto">${escape(p.text)}</h2>` : `<p dir="auto">${escape(p.text)}</p>`)).join('\n');
  const xhtml = (inner) => `<?xml version="1.0" encoding="UTF-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" dir="${dir}"><head><title>${escape(title)}</title></head><body>${inner}</body></html>`;
  zip.write(dest, [
    { name: 'mimetype', data: 'application/epub+zip', store: true },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OEBPS/content.opf', data: `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:${crypto.randomUUID()}</dc:identifier><dc:title>${escape(title)}</dc:title><dc:language>${lang}</dc:language><meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="text" href="text.xhtml" media-type="application/xhtml+xml"/></manifest><spine page-progression-direction="${dir}"><itemref idref="text"/></spine></package>` },
    { name: 'OEBPS/nav.xhtml', data: xhtml(`<nav epub:type="toc"><ol><li><a href="text.xhtml">${escape(title)}</a></li></ol></nav>`) },
    { name: 'OEBPS/text.xhtml', data: xhtml(`<h1 dir="auto">${escape(title)}</h1>\n${content}`) },
  ]);
}

const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map((m) => [m[1], m[2]]));
const tags = (name, s) => [...s.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => attributes(m[0]));

// The chapters of an EPUB in reading order.
function epubBody(file) {
  const files = zip.read(file);
  const text = (name) => (files.has(name) ? files.get(name)().toString('utf8') : '');
  const opfPath = tags('rootfile', text('META-INF/container.xml'))[0]?.['full-path'];
  if (!opfPath) fail('ملف EPUB مش سليم', 'Invalid EPUB');
  const opf = text(opfPath);
  const manifest = Object.fromEntries(tags('item', opf).map((a) => [a.id, a.href]));
  const base = path.posix.dirname(opfPath);
  const body = tags('itemref', opf).map(({ idref }) => {
    if (!manifest[idref]) return '';
    const chapter = text(path.posix.join(base, decodeURIComponent(manifest[idref])));
    return (chapter.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '').replace(/<script[\s\S]*?<\/script>|<img[^>]*>/gi, '');
  }).join('\n');
  if (!body.trim()) fail('ما لقيت نص بالكتاب', 'No text found in the book');
  return body;
}

module.exports = { htmlBody, page, blocks, plainText, writeDocx, writeEpub, escape };
