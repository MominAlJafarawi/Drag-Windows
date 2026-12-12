// A hidden window does what needs a browser: drawing PDF pages and printing HTML to PDF.
const fs = require('fs');
const path = require('path');
const { BrowserWindow } = require('electron');
const { fail, temp, remove } = require('./core/run');

let win = null;
let loading = null;
async function page() {
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { sandbox: false, contextIsolation: false, nodeIntegration: true, backgroundThrottling: false } });
    loading = win.loadFile(path.join(__dirname, '..', 'app', 'render.html'));
  }
  await loading;
  return win.webContents;
}
const call = async (fn, ...args) => (await page()).executeJavaScript(`window.${fn}(...${JSON.stringify(args)})`);

async function pdfImages(file, dpi, type, pages = null, limit = 500) {
  const urls = await call('renderPdf', file, dpi, type, pages, limit);
  return urls.map((u) => Buffer.from(u.slice(u.indexOf(',') + 1), 'base64'));
}
const pdfText = (file) => call('textPdf', file);

// Prints an HTML document on A4 pages.
async function htmlToPdf(html, dest) {
  const source = temp('html');
  fs.writeFileSync(source, html);
  const printer = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
  try {
    await printer.loadFile(source);
    const data = await printer.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.79, bottom: 0.79, left: 0.79, right: 0.79 } });
    fs.writeFileSync(dest, data);
  } catch (e) {
    fail('ما قدرت أعمل الـ PDF: ' + e.message, 'Cannot create the PDF: ' + e.message);
  } finally {
    printer.destroy();
    remove(source);
  }
}
const close = () => { if (win && !win.isDestroyed()) win.destroy(); win = null; };

module.exports = { pdfImages, pdfText, htmlToPdf, close };
