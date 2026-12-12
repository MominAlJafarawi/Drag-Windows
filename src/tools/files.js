// Icons from one picture, zip and unzip.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const naming = require('../core/naming');
const zip = require('../core/zip');
const { fail, run, extOf, size, formatBytes, remove } = require('../core/run');
const { field, anything, all, note } = require('./shared');
const { open } = require('./images').lib;

async function square(src, crop) {
  const base = await (await open(src)).ensureAlpha().png().toBuffer();
  const { width, height } = await sharp(base).metadata();
  const side = crop ? Math.min(width, height) : Math.max(width, height);
  return sharp(base).resize(side, side, { fit: crop ? 'cover' : 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
}
const resized = (buffer, s) => sharp(buffer).resize(s, s).png().toBuffer();

// Apple's icon grid: art inset to 824 of 1024 with rounded corners.
async function macShape(buffer) {
  const mask = Buffer.from('<svg width="824" height="824"><rect width="824" height="824" rx="185" ry="185"/></svg>');
  const art = await sharp(buffer).resize(824, 824).flatten({ background: '#ffffff' }).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  return sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: art, left: 100, top: 100 }]).png().toBuffer();
}

function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ side, data }, i) => {
    const at = 6 + 16 * i;
    head[at] = side % 256;
    head[at + 1] = side % 256;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}
async function icns(buffer) {
  const chunks = [];
  for (const [type, side] of [['icp4', 16], ['icp5', 32], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024]]) {
    const data = await resized(buffer, side);
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(data.length + 8, 4);
    chunks.push(head, data);
  }
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'ascii');
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

async function icons(inputs, o) {
  const src = inputs[0];
  const base = await square(src, o.fit === 'crop');
  const folder = naming.folderForMany(src, 'Icons');
  const put = (name, data) => fs.writeFileSync(path.join(folder, name), data);
  const images = async (sides) => Promise.all(sides.map(async (side) => ({ side, data: await resized(base, side) })));
  if (o.set !== 'app') {
    put('apple-touch-icon.png', await resized(base, 180));
    put('icon-192.png', await resized(base, 192));
    put('icon-512.png', await resized(base, 512));
    put('favicon-32.png', await resized(base, 32));
    put('favicon.ico', ico(await images([16, 32, 48])));
    put('html-tags.txt', '<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" href="/favicon-32.png" sizes="32x32">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n');
  }
  if (o.set !== 'web') {
    put('app.ico', ico(await images([16, 32, 48, 64, 128, 256])));
    const art = o.mac === '1' ? await macShape(base) : await resized(base, 1024);
    put('AppIcon.icns', await icns(art));
    put('AppIcon-1024.png', art);
  }
  return { files: [folder] };
}

const hidden = (name) => name === '.DS_Store' || name.startsWith('._') || name === '__MACOSX' || name === 'Thumbs.db' || name === 'desktop.ini';
function entriesOf(file, name, out) {
  const stat = fs.lstatSync(file);
  if (stat.isSymbolicLink()) return out;
  if (stat.isDirectory()) {
    out.push({ name: name + '/', data: '' });
    for (const child of fs.readdirSync(file)) if (!hidden(child)) entriesOf(path.join(file, child), `${name}/${child}`, out);
  } else out.push({ name, file, bytes: stat.size });
  return out;
}
function uniqueName(dir, name) {
  if (!fs.existsSync(path.join(dir, name))) return name;
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  for (let i = 2; ; i++) if (!fs.existsSync(path.join(dir, `${stem} ${i}${ext}`))) return `${stem} ${i}${ext}`;
}

async function compress(inputs) {
  const entries = [];
  const used = new Set();
  for (const input of inputs) {
    let name = path.basename(input);
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${i}-${path.basename(input)}`;
    used.add(name.toLowerCase());
    entriesOf(input, name, entries);
  }
  const dest = naming.output(inputs[0], 'zip', { tag: inputs.length > 1 ? `${inputs.length}-Dateien` : undefined });
  zip.write(dest, entries);
  const before = entries.reduce((sum, e) => sum + (e.bytes || 0), 0);
  return { files: [dest], note: `${formatBytes(before)} → ${formatBytes(size(dest))}` };
}

async function extract(inputs) {
  const out = [];
  for (const src of inputs) {
    const parent = naming.folderFor(src);
    const work = fs.mkdtempSync(path.join(parent, '.drag-extract-'));
    try {
      const skip = ['-xr!__MACOSX', '-xr!.DS_Store', '-xr!._*'];
      await run('7z', ['x', '-y', '-p-', `-o${work}`, ...skip, path.resolve(src)]);
      // tar.gz comes out as a .tar first: unpack that too.
      const inner = fs.readdirSync(work);
      if (inner.length === 1 && extOf(inner[0]) === 'tar' && extOf(src) !== 'tar') {
        const tar = path.join(work, inner[0]);
        await run('7z', ['x', '-y', `-o${work}`, ...skip, tar]);
        remove(tar);
      }
    } catch (e) {
      remove(work);
      if (/password|encrypted/i.test(e.message)) fail('الملف عليه كلمة سر', 'The archive has a password');
      throw e;
    }
    const items = fs.readdirSync(work);
    const stem = path.basename(src).replace(/(\.tar)?\.[^.]+$/i, '');
    const single = items.length === 1;
    const dest = path.join(parent, uniqueName(parent, single ? items[0] : stem));
    fs.renameSync(single ? path.join(work, items[0]) : work, dest);
    if (single) remove(work);
    out.push(dest);
  }
  return { files: out };
}

module.exports = [
  {
    id: 'img.icons', wheel: 'convert', ar: 'أيقونات', en: 'Icons', icon: 'app', accepts: (k) => k.length === 1 && k[0] === 'image',
    fields: [field.choice('set', 'لشو', 'For', 'all', [['all', 'الكل', 'All'], ['web', 'موقع (favicon وأيقونات الموبايل)', 'Website'], ['app', 'برنامج (ico و icns)', 'App (ico, icns)']]),
      field.choice('fit', 'إذا الصورة مش مربعة', 'If not square', 'pad', [['pad', 'حطها بالنص مع فراغ شفاف', 'Centre with space'], ['crop', 'قص من النص', 'Crop the centre']]),
      field.toggle('mac', 'شكل ماك للأيقونة (مربع مدوّر)', 'Rounded Mac shape', '1')],
    run: icons,
  },
  { id: 'arc.zip', wheel: 'actions', ar: 'اضغط zip', en: 'Zip', icon: 'zip', accepts: anything, run: compress },
  { id: 'arc.extract', wheel: 'actions', ar: 'فك الضغط', en: 'Extract', icon: 'unzip', accepts: all('archive'), run: extract },
];
module.exports.lib = { ico, uniqueName };
