// Runs inside the hidden window: PDF pages to images and text with pdf.js.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const root = path.dirname(require.resolve('pdfjs-dist/package.json'));
const url = (p) => pathToFileURL(path.join(root, p)).href;
let lib = null;
async function open(file) {
  if (!lib) {
    lib = await import(url('legacy/build/pdf.mjs'));
    lib.GlobalWorkerOptions.workerSrc = url('legacy/build/pdf.worker.mjs');
  }
  const data = new Uint8Array(fs.readFileSync(file));
  return lib.getDocument({ data, cMapUrl: url('cmaps/'), cMapPacked: true, standardFontDataUrl: url('standard_fonts/'), wasmUrl: url('wasm/') }).promise;
}

window.renderPdf = async (file, dpi, type, pages, limit) => {
  const doc = await open(file);
  const wanted = pages || Array.from({ length: Math.min(doc.numPages, limit) }, (_, i) => i + 1);
  const out = [];
  for (const n of wanted) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: dpi / 72 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    out.push(canvas.toDataURL(type === 'jpg' ? 'image/jpeg' : 'image/png', 0.92));
    canvas.width = 0;
  }
  await doc.loadingTask.destroy();
  return out;
};

window.textPdf = async (file) => {
  const doc = await open(file);
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    out.push(content.items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join(''));
  }
  await doc.loadingTask.destroy();
  return out;
};
