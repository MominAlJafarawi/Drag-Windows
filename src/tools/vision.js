// On-device vision: background removal, faces, text in pictures and PDFs, QR codes.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const naming = require('../core/naming');
const paths = require('../core/paths');
const { fail, extOf } = require('../core/run');
const { field, all, allIn, number, note } = require('./shared');
const { open, raw, fromRaw, sameExt } = require('./images').lib;

const sessions = {};
async function session(file) {
  const ort = require('onnxruntime-node');
  if (!sessions[file]) sessions[file] = await ort.InferenceSession.create(paths.model(file), { logSeverityLevel: 3 });
  return { ort, model: sessions[file] };
}

// Picture resized to w×h as a normalised CHW tensor.
async function tensor(file, w, h, mean, std, scale) {
  const data = await (await open(file)).flatten({ background: '#ffffff' }).resize(w, h, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer();
  const out = new Float32Array(3 * w * h);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) out[c * w * h + i] = (data[i * 3 + c] / scale - mean[c]) / std[c];
  return out;
}

// Background removal with the silueta model.
async function cutout(src, crop) {
  const { ort, model } = await session('silueta.onnx');
  const input = await tensor(src, 320, 320, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225], 255);
  const result = await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, 320, 320]) });
  const mask = result[model.outputNames[0]].data;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < 320 * 320; i++) { min = Math.min(min, mask[i]); max = Math.max(max, mask[i]); }
  const small = Buffer.alloc(320 * 320);
  for (let i = 0; i < small.length; i++) small[i] = Math.round(((mask[i] - min) / (max - min || 1)) * 255);
  const img = await raw(src);
  const alpha = await sharp(small, { raw: { width: 320, height: 320, channels: 1 } }).resize(img.width, img.height, { fit: 'fill' }).extractChannel(0).raw().toBuffer();
  let x0 = img.width; let y0 = img.height; let x1 = -1; let y1 = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const i = y * img.width + x;
      const a = alpha[i] < 12 ? 0 : alpha[i];
      img.data[i * 4 + 3] = Math.round((img.data[i * 4 + 3] * a) / 255);
      if (a > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  if (x1 < 0) fail('ما لقيت شي واضح بالصورة', 'No clear subject in the picture');
  let out = fromRaw(img);
  if (crop) out = out.extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 });
  return out.png();
}

// Face boxes in pixels of the upright picture.
async function faceBoxes(src) {
  const { ort, model } = await session('face.onnx');
  const input = await tensor(src, 320, 240, [127, 127, 127], [128, 128, 128], 1);
  const result = await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, 240, 320]) });
  const scores = result.scores.data;
  const boxes = result.boxes.data;
  const found = [];
  for (let i = 0; i < scores.length / 2; i++) {
    if (scores[i * 2 + 1] > 0.7) found.push({ s: scores[i * 2 + 1], b: [boxes[i * 4], boxes[i * 4 + 1], boxes[i * 4 + 2], boxes[i * 4 + 3]] });
  }
  found.sort((a, b) => b.s - a.s);
  const overlap = (a, b) => {
    const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
    const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
    return (w * h) / (area(a) + area(b) - w * h || 1);
  };
  const keep = [];
  for (const f of found) if (!keep.some((k) => overlap(k.b, f.b) > 0.3)) keep.push(f);
  const { info } = await (await open(src)).png().toBuffer({ resolveWithObject: true });
  return keep.map(({ b }) => {
    const w = (b[2] - b[0]) * info.width;
    const h = (b[3] - b[1]) * info.height;
    return clampBox({ x: b[0] * info.width - w * 0.15, y: b[1] * info.height - h * 0.2, w: w * 1.3, h: h * 1.35 }, info.width, info.height);
  });
}
function clampBox(r, W, H) {
  const x = Math.max(0, Math.round(r.x));
  const y = Math.max(0, Math.round(r.y));
  return { x, y, w: Math.min(W - x, Math.round(r.w)), h: Math.min(H - y, Math.round(r.h)) };
}

// Hides rectangles of a picture by pixelation, blur or a black box.
async function redact(src, rects, style) {
  const base = await (await open(src)).png().toBuffer();
  const meta = await sharp(base).metadata();
  const layers = [];
  for (const r of rects.map((x) => clampBox(x, meta.width, meta.height)).filter((x) => x.w > 1 && x.h > 1)) {
    const region = { left: r.x, top: r.y, width: r.w, height: r.h };
    let patch;
    if (style === 'black') patch = sharp({ create: { width: r.w, height: r.h, channels: 3, background: '#000000' } });
    else if (style === 'blur') patch = sharp(await sharp(base).extract(region).blur(Math.max(8, Math.min(r.w, r.h) / 6)).png().toBuffer());
    else {
      const block = Math.max(2, Math.round(Math.max(r.w, r.h) / 12));
      const tiny = await sharp(base).extract(region).resize(Math.max(1, Math.round(r.w / block)), Math.max(1, Math.round(r.h / block))).png().toBuffer();
      patch = sharp(tiny).resize(r.w, r.h, { kernel: 'nearest', fit: 'fill' });
    }
    layers.push({ input: await patch.png().toBuffer(), left: r.x, top: r.y });
  }
  return sharp(base).composite(layers);
}

let worker = null;
let workerLang = '';
async function reader(lang) {
  const { createWorker } = require('tesseract.js');
  if (worker && workerLang === lang) return worker;
  if (worker) await worker.terminate();
  worker = await createWorker(lang.split('+'), 1, { langPath: paths.tessdata(), gzip: false, cacheMethod: 'none' });
  workerLang = lang;
  return worker;
}
async function recognise(buffer, lang) {
  const w = await reader(lang === 'auto' ? 'ara+deu+eng' : { ar: 'ara+eng', de: 'deu', en: 'eng' }[lang]);
  return (await w.recognize(buffer, {}, { blocks: true })).data;
}
const forReading = async (src) => (await open(src)).flatten({ background: '#ffffff' }).grayscale().png().toBuffer();

// Line boxes of any text, for "find text" in the redaction editor.
async function textBoxes(src) {
  const data = await recognise(await (await open(src)).flatten({ background: '#ffffff' }).png().toBuffer(), 'auto');
  const lines = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  return lines.filter((l) => l.text.trim().length > 1 && l.confidence > 30)
    .map((l) => ({ x: l.bbox.x0, y: l.bbox.y0, w: l.bbox.x1 - l.bbox.x0, h: l.bbox.y1 - l.bbox.y0 }));
}

async function textOf(src, lang) {
  if (extOf(src) !== 'pdf') return (await recognise(await forReading(src), lang)).text.trim();
  const render = require('../render');
  const own = await render.pdfText(src);
  const pages = [];
  for (const [i, text] of own.entries()) {
    if (text.trim().length > 20) { pages.push(text.trim()); continue; }
    const [png] = await render.pdfImages(src, 250, 'png', [i + 1]);
    pages.push((await recognise(png, lang)).text.trim());
  }
  return pages.join('\n\n').trim();
}

async function readQR(src) {
  const jsQR = require('jsqr');
  const buffers = extOf(src) === 'pdf'
    ? await require('../render').pdfImages(src, 150, 'png', null, 20)
    : [await (await open(src)).png().toBuffer()];
  const found = [];
  for (const buffer of buffers) {
    for (const width of [null, 1000, 600]) {
      let img = sharp(buffer).flatten({ background: '#ffffff' });
      if (width) img = img.resize({ width, withoutEnlargement: true });
      const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const code = jsQR(new Uint8ClampedArray(data), info.width, info.height);
      if (code && code.data) { found.push(code.data); break; }
    }
  }
  return found;
}

module.exports = [
  {
    id: 'img.removebg', wheel: 'tools', ar: 'شيل الخلفية', en: 'Remove BG', icon: 'cutout', accepts: all('image'),
    fields: [field.toggle('crop', 'قص على الشي', 'Crop to subject')],
    run: async (inputs, o) => {
      const files = [];
      for (const src of inputs) {
        const out = await cutout(src, o.crop === '1');
        const dest = naming.output(src, 'png', { tag: 'ohne-BG' });
        await out.toFile(dest);
        files.push(dest);
      }
      return { files };
    },
  },
  {
    id: 'vis.faces', wheel: 'tools', ar: 'خبّي الوجوه', en: 'Hide faces', icon: 'face', accepts: all('image'),
    fields: [field.choice('style', 'الطريقة', 'Style', 'pixel', [['pixel', 'مربعات', 'Pixels'], ['blur', 'تغبيش', 'Blur'], ['black', 'أسود', 'Black']])],
    run: async (inputs, o) => {
      const files = [];
      let count = 0;
      for (const src of inputs) {
        const boxes = await faceBoxes(src);
        if (!boxes.length) continue;
        count += boxes.length;
        const ext = sameExt(src);
        const dest = naming.output(src, ext, { tag: 'anonym' });
        await require('./images').lib.encoder(await redact(src, boxes, o.style), ext, 92).toFile(dest);
        files.push(dest);
      }
      if (!files.length) fail('ما لقيت وجوه بالصور', 'No faces found');
      return { files, note: note(`${count} وجه`, `${count} face(s)`) };
    },
  },
  {
    id: 'vis.ocr', wheel: 'tools', ar: 'طلّع النص', en: 'Extract text', icon: 'textscan', accepts: allIn(['image', 'pdf']),
    fields: [field.choice('lang', 'اللغة', 'Language', 'auto', [['auto', 'تلقائي', 'Automatic'], ['ar', 'العربية'], ['de', 'Deutsch'], ['en', 'English']]),
      field.toggle('save', 'احفظه كملف txt', 'Save as a .txt file', '1')],
    run: async (inputs, o) => {
      const files = [];
      const texts = [];
      for (const src of inputs) {
        const text = await textOf(src, o.lang);
        if (!text) continue;
        texts.push(text);
        if (o.save === '1') {
          const dest = naming.output(src, 'txt', { tag: 'Text' });
          fs.writeFileSync(dest, text + '\n');
          files.push(dest);
        }
      }
      if (!texts.length) fail('ما لقيت نص', 'No text found');
      require('electron').clipboard.writeText(texts.join('\n\n'));
      return { files, note: note('النص انتسخ، الصقه وين ما بدك', 'Text copied to the clipboard') };
    },
  },
  {
    id: 'vis.qr', wheel: 'tools', ar: 'اقرأ QR', en: 'Read QR', icon: 'qr', accepts: allIn(['image', 'pdf']),
    run: async (inputs) => {
      const found = [];
      for (const src of inputs) found.push(...(await readQR(src)));
      if (!found.length) fail('ما لقيت QR', 'No QR code found');
      require('electron').clipboard.writeText(found.join('\n'));
      return { files: [], note: note('انتسخ: ', 'Copied: ') + found.join(' · ').slice(0, 200) };
    },
  },
];
module.exports.lib = { cutout, faceBoxes, textBoxes, redact, readQR, textOf, stop: async () => { if (worker) { await worker.terminate(); worker = null; } } };
