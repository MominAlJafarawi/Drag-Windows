// Picture tools built on sharp (libvips).
const fs = require('fs');
const sharp = require('sharp');
const naming = require('../core/naming');
const { fail, extOf, size, formatBytes } = require('../core/run');
const { field, all, imagesNot, number, note } = require('./shared');

sharp.cache(false);
const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true });

// An upright sharp pipeline for any picture, HEIC included.
async function open(file) {
  let input = file;
  if (['heic', 'heif'].includes(extOf(file))) {
    const convert = require('heic-convert');
    input = Buffer.from(await convert({ buffer: fs.readFileSync(file), format: 'PNG' }));
  }
  return sharp(input, { limitInputPixels: false, failOn: 'none' }).autoOrient();
}

// Upright raw pixels, for tools that work on the pixels themselves.
async function raw(file) {
  const { data, info } = await (await open(file)).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
const fromRaw = (r) => sharp(r.data, { raw: { width: r.width, height: r.height, channels: 4 } });

function encoder(img, ext, quality = 90) {
  if (ext === 'jpg' || ext === 'jpeg') return img.flatten({ background: '#ffffff' }).jpeg({ quality, mozjpeg: true });
  if (ext === 'png') return img.png({ compressionLevel: 9 });
  if (ext === 'webp') return img.webp({ quality });
  if (ext === 'avif') return img.avif({ quality: Math.round(quality * 0.75) });
  if (ext === 'tif' || ext === 'tiff') return img.tiff();
  if (ext === 'gif') return img.gif();
  return img.flatten({ background: '#ffffff' }).jpeg({ quality, mozjpeg: true });
}
// The extension a result gets when it should stay "the same format".
const sameExt = (file) => (['jpg', 'jpeg', 'png', 'webp', 'avif', 'tif', 'tiff'].includes(extOf(file)) ? extOf(file) : 'jpg');

async function each(inputs, fn) {
  const files = [];
  for (const src of inputs) files.push(await fn(src));
  return { files };
}

const formats = [['jpg', 'JPG', ['jpg', 'jpeg']], ['png', 'PNG', ['png']], ['webp', 'WebP', ['webp']], ['avif', 'AVIF', ['avif']]];
const converters = formats.map(([ext, title, same]) => ({
  id: 'img.to.' + ext, wheel: 'convert', ar: title, en: title, icon: 'image', accepts: imagesNot(same),
  run: (inputs) => each(inputs.filter((f) => !same.includes(extOf(f))), async (src) => {
    const dest = naming.output(src, ext);
    await encoder((await open(src)).keepMetadata(), ext, 92).toFile(dest);
    return dest;
  }),
}));

async function compressOne(src, targetKB, format) {
  const ext = format === 'same' ? sameExt(src) : format;
  const lossy = ['jpg', 'jpeg', 'webp', 'avif'].includes(ext);
  const source = await (await open(src)).png().toBuffer();
  const meta = await sharp(source).metadata();
  let scale = 1;
  let data = null;
  for (let round = 0; round < 10; round++) {
    const at = (q) => {
      let img = sharp(source);
      if (scale < 1) img = img.resize({ width: Math.max(16, Math.round(meta.width * scale)) });
      return encoder(img, ext, q).toBuffer();
    };
    if (lossy) {
      let low = 35;
      let high = 92;
      data = null;
      while (low <= high) {
        const q = (low + high) >> 1;
        const out = await at(q);
        if (out.length <= targetKB * 1000) { data = out; low = q + 1; } else high = q - 1;
      }
    } else {
      const out = await at(90);
      data = out.length <= targetKB * 1000 ? out : null;
    }
    if (data) break;
    scale *= 0.82;
  }
  if (!data) fail('ما قدرت أوصل لهالحجم، جرّب رقم أكبر', 'Cannot reach that size, try a bigger number');
  const dest = naming.output(src, ext, { tag: `${targetKB}KB` });
  fs.writeFileSync(dest, data);
  return dest;
}

const frameSizes = { square: ['Post', 1080, 1080], portrait: ['Feed', 1080, 1350], story: ['Story', 1080, 1920], landscape: ['Wide', 1920, 1080] };

async function frameOne(src, o, id) {
  const [tag, w, h] = frameSizes[id];
  const source = await (await open(src)).png().toBuffer();
  let canvas;
  if (o.fit === 'fill') {
    canvas = sharp(source).resize(w, h, { fit: 'cover' });
  } else {
    const pad = Math.round(Math.min(w, h) * number(o.pad, 6) / 100);
    const art = await sharp(source).resize(w - 2 * pad, h - 2 * pad, { fit: 'inside' }).png().toBuffer();
    const colour = o.bg === 'black' ? '#000000' : o.bg === 'custom' ? hex(o.hex) : '#ffffff';
    const base = o.bg === 'blur'
      ? sharp(source).resize(w, h, { fit: 'cover' }).flatten({ background: '#ffffff' }).blur(30).modulate({ brightness: 0.92 })
      : sharp({ create: { width: w, height: h, channels: 3, background: colour } });
    canvas = sharp(await base.png().toBuffer()).composite([{ input: art, gravity: 'centre' }]);
  }
  const dest = naming.output(src, 'jpg', { tag });
  await canvas.flatten({ background: '#ffffff' }).jpeg({ quality: 92, mozjpeg: true }).toFile(dest);
  return dest;
}

function hex(value) {
  const m = String(value).trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) fail('اللون لازم يكون زي ‎#F4EFE6', 'Color must look like #F4EFE6');
  return '#' + m[1];
}

// Removes camera and location blocks from a JPEG without re-compressing it.
function stripJpeg(buf) {
  if (buf.readUInt16BE(0) !== 0xffd8) return null;
  const keep = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length && buf[i] === 0xff) {
    const marker = buf[i + 1];
    if (marker === 0xda) { keep.push(buf.subarray(i)); return Buffer.concat(keep); }
    const len = buf.readUInt16BE(i + 2) + 2;
    if (![0xe1, 0xed, 0xfe].includes(marker)) keep.push(buf.subarray(i, i + len));
    i += len;
  }
  return null;
}

async function stripOne(src) {
  const ext = extOf(src);
  const dest = naming.output(src, ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg', { tag: 'clean' });
  if (ext === 'jpg' || ext === 'jpeg') {
    const meta = await sharp(src).metadata();
    const clean = (meta.orientation || 1) === 1 ? stripJpeg(fs.readFileSync(src)) : null;
    if (clean) { fs.writeFileSync(dest, clean); return dest; }
  }
  await encoder((await open(src)).keepIccProfile(), extOf(dest), 95).toFile(dest);
  return dest;
}

async function collage(inputs, o) {
  const files = [...inputs].sort(byName);
  const width = Math.round(number(o.width, 2160));
  const gap = Math.round(number(o.gap, 16));
  const columns = o.layout === 'row' ? files.length : o.layout === 'column' ? 1 : Math.ceil(Math.sqrt(files.length));
  const cell = Math.floor((width - gap * (columns + 1)) / columns);
  if (cell < 16) fail('العرض صغير على هالعدد من الصور', 'Width is too small for this many pictures');
  const rows = Math.ceil(files.length / columns);
  const layers = [];
  for (const [i, file] of files.entries()) {
    const input = await (await open(file)).resize(cell, cell, { fit: 'cover' }).png().toBuffer();
    layers.push({ input, left: gap + (i % columns) * (cell + gap), top: gap + Math.floor(i / columns) * (cell + gap) });
  }
  const dest = naming.output(files[0], 'jpg', { tag: 'Collage' });
  await sharp({ create: { width: gap + columns * (cell + gap), height: gap + rows * (cell + gap), channels: 3, background: hex(o.hex) } })
    .composite(layers).jpeg({ quality: 92, mozjpeg: true }).toFile(dest);
  return { files: [dest] };
}

async function logoOne(src, o) {
  if (!o.logo || !fs.existsSync(o.logo)) fail('اختار ملف اللوجو', 'Choose a logo file');
  const base = await (await open(src)).png().toBuffer();
  const { width, height } = await sharp(base).metadata();
  const target = Math.max(8, Math.round(width * number(o.size, 18) / 100));
  const opacity = number(o.opacity, 100) / 100;
  const source = extOf(o.logo) === 'svg' ? sharp(o.logo, { density: 300 }) : await open(o.logo);
  const { data, info } = await source.resize({ width: target, height, fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = Math.round(data[i] * opacity);
  const margin = Math.round(width * number(o.margin, 4) / 100);
  const left = o.pos.endsWith('l') ? margin : o.pos === 'c' ? Math.round((width - info.width) / 2) : width - info.width - margin;
  const top = o.pos.startsWith('t') ? margin : o.pos === 'c' ? Math.round((height - info.height) / 2) : height - info.height - margin;
  const ext = ['png', 'webp'].includes(extOf(src)) ? 'png' : 'jpg';
  const dest = naming.output(src, ext, { tag: 'Logo' });
  const layer = { input: data, raw: { width: info.width, height: info.height, channels: 4 }, left: Math.max(0, left), top: Math.max(0, top) };
  await encoder(sharp(base).composite([layer]), ext, 92).toFile(dest);
  return dest;
}

const editor = (mode, ar, en, icon) => ({ id: 'edit.' + mode, wheel: 'tools', ar, en, icon, ui: 'editor:' + mode, accepts: (k) => all('image')(k) && k.length <= 5, run: async () => ({ files: [] }) });

module.exports = [
  ...converters,
  {
    id: 'img.compress', wheel: 'tools', ar: 'ضغط', en: 'Compress', icon: 'compress', accepts: all('image'),
    fields: [field.number('kb', 'الحجم الأقصى', 'Max size', '500', 20, 20000, 'KB'),
      field.choice('format', 'الصيغة', 'Format', 'same', [['same', 'نفس الصيغة', 'Same'], ['jpg', 'JPEG'], ['webp', 'WebP']])],
    run: (inputs, o) => each(inputs, (src) => compressOne(src, Math.round(number(o.kb, 500)), o.format)),
  },
  {
    id: 'img.resize', wheel: 'tools', ar: 'مقاس', en: 'Resize', icon: 'resize', accepts: all('image'),
    fields: [field.choice('mode', 'حسب', 'By', 'long', [['long', 'الضلع الأطول', 'Longest side'], ['width', 'العرض', 'Width'], ['percent', 'نسبة مئوية', 'Percent']]),
      field.number('value', 'القيمة', 'Value', '1920', 1, 20000, 'px / %')],
    run: (inputs, o) => each(inputs, async (src) => {
      const value = number(o.value, 1920);
      const img = await open(src);
      const source = await img.png().toBuffer();
      const meta = await sharp(source).metadata();
      const scale = o.mode === 'percent' ? value / 100 : o.mode === 'width' ? value / meta.width : value / Math.max(meta.width, meta.height);
      const w = Math.max(1, Math.round(meta.width * scale));
      const h = Math.max(1, Math.round(meta.height * scale));
      const ext = sameExt(src);
      const dest = naming.output(src, ext, { tag: `${w}x${h}` });
      await encoder(sharp(source).resize(w, h, { fit: 'fill' }), ext, 92).toFile(dest);
      return dest;
    }),
  },
  {
    id: 'img.frame', wheel: 'tools', ar: 'مقاسات سوشيال', en: 'Social sizes', icon: 'frames', accepts: all('image'),
    fields: [
      field.choice('size', 'المقاس', 'Size', 'all', [['all', 'Post و Story مع بعض', 'Post + Story'], ['square', 'Post 1:1 · 1080×1080'],
        ['portrait', 'Post 4:5 · 1080×1350'], ['story', 'Story 9:16 · 1080×1920'], ['landscape', 'Wide 16:9 · 1920×1080']]),
      field.choice('fit', 'الصورة', 'Image', 'fit', [['fit', 'كاملة بدون قص', 'Whole, no crop'], ['fill', 'تعبّي الإطار (قص)', 'Fill (crop)']]),
      field.choice('bg', 'الخلفية', 'Background', 'blur', [['blur', 'نفس الصورة مغبّشة', 'Blurred image'], ['white', 'أبيض', 'White'], ['black', 'أسود', 'Black'], ['custom', 'لون (HEX)', 'Color (HEX)']]),
      field.text('hex', 'HEX', 'HEX', '#F4EFE6'), field.number('pad', 'هامش', 'Margin', '6', 0, 30, '%')],
    run: async (inputs, o) => {
      const sizes = o.size === 'all' ? ['square', 'story'] : [o.size];
      const files = [];
      for (const src of inputs) for (const id of sizes) files.push(await frameOne(src, o, id));
      return { files };
    },
  },
  {
    id: 'img.strip', wheel: 'tools', ar: 'امسح بيانات الصورة', en: 'Strip metadata', icon: 'nolocation', accepts: all('image'),
    run: async (inputs) => ({ ...(await each(inputs, stripOne)), note: note('انمسح الموقع ومعلومات الكاميرا', 'Location and camera data removed') }),
  },
  editor('crop', 'قص', 'Crop', 'crop'),
  editor('redact', 'تعتيم', 'Redact', 'eyeoff'),
  editor('annotate', 'ارسم واكتب', 'Annotate', 'pen'),
  {
    id: 'img.collage', wheel: 'tools', ar: 'كولاج', en: 'Collage', icon: 'grid', accepts: all('image', 2),
    fields: [field.choice('layout', 'الترتيب', 'Layout', 'grid', [['grid', 'شبكة', 'Grid'], ['row', 'صف واحد', 'One row'], ['column', 'عمود واحد', 'One column']]),
      field.number('width', 'العرض', 'Width', '2160', 400, 8000, 'px'), field.number('gap', 'المسافة', 'Gap', '16', 0, 200, 'px'),
      field.text('hex', 'لون الخلفية', 'Background', '#FFFFFF')],
    run: collage,
  },
  {
    id: 'img.logo', wheel: 'tools', ar: 'حط اللوجو', en: 'Add logo', icon: 'seal', accepts: all('image'),
    fields: [field.file('logo', 'ملف اللوجو (PNG شفاف أو SVG)', 'Logo file (transparent PNG or SVG)'),
      field.choice('pos', 'المكان', 'Position', 'br', [['br', 'تحت يمين', 'Bottom right'], ['bl', 'تحت يسار', 'Bottom left'], ['tr', 'فوق يمين', 'Top right'], ['tl', 'فوق يسار', 'Top left'], ['c', 'بالنص', 'Center']]),
      field.number('size', 'حجمه من عرض الصورة', 'Size (of image width)', '18', 3, 80, '%'),
      field.number('margin', 'بعده عن الطرف', 'Margin', '4', 0, 20, '%'), field.number('opacity', 'الوضوح', 'Opacity', '100', 10, 100, '%')],
    run: (inputs, o) => each(inputs, (src) => logoOne(src, o)),
  },
];
module.exports.lib = { open, raw, fromRaw, encoder, sameExt, hex, stripJpeg };
