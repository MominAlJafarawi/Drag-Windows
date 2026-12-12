// Output names and places, the same rules as the Mac app. Never overwrites.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { AsyncLocalStorage } = require('async_hooks');
const crypto = require('crypto');
const settings = require('./settings');

const reserved = new Set();
const recipeContext = new AsyncLocalStorage();
const guide = /^(\d{4}-\d{2}-\d{2})_(.+)_v(\d{2,})$/;

const desktop = () => process.env.DRAG_DESKTOP || path.join(os.homedir(), 'Desktop');

function writable(dir) {
  try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; }
}
function folderFor(source) {
  if (settings.get('outputPlace') === 'desktop') return desktop();
  const dir = path.dirname(source);
  return writable(dir) ? dir : desktop();
}

function clean(s) {
  return s.replace(/\(\d+\)/g, '')
    .replace(/[-_ ]?(final|copy|kopie|نهائي)(?![\p{L}\p{N}])/giu, '')
    .replace(/[\s_/\\:]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-. ]+|[-. ]+$/g, '');
}
function entity(source) {
  const parts = source.split(/[\\/]/);
  const i = parts.indexOf('01 العمل');
  if (i >= 0 && i + 2 < parts.length && !/^[_.]/.test(parts[i + 1])) return clean(parts[i + 1]);
  return clean(settings.get('defaultEntity'));
}
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const isFree = (p) => !fs.existsSync(p) && !reserved.has(p.toLowerCase());
const reserve = (p) => { reserved.add(p.toLowerCase()); return p; };
const release = (p) => reserved.delete(p.toLowerCase());
const pad = (n) => String(n).padStart(2, '0');

// A free output path for `source` with extension `ext`. `tag` says what was done.
function output(source, ext, { tag, part, folder } = {}) {
  const ctx = recipeContext.getStore();
  if (ctx) {
    const origin = ctx.origins.get(source) || { file: source, tags: [] };
    if (ctx.tempDir) {
      // Middle step of a recipe: a work file that remembers the original and what was done.
      const out = path.join(ctx.tempDir, crypto.randomUUID().slice(0, 8) + (part ? `_p${pad(part)}` : '') + (ext ? '.' + ext : ''));
      ctx.origins.set(out, { file: origin.file, tags: [...origin.tags, ...(tag ? [tag] : [])] });
      return out;
    }
    const tags = [ctx.tag, ...origin.tags, tag].filter(Boolean).join('-');
    const target = ctx.folder || folder || folderFor(origin.file);
    fs.mkdirSync(target, { recursive: true });
    return recipeContext.exit(() => output(origin.file, ext, { tag: tags || undefined, part, folder: target }));
  }

  const dir = folder || folderFor(source);
  const stem = path.basename(source, path.extname(source));
  const partSuffix = part ? `_p${pad(part)}` : '';
  const dot = ext ? '.' + ext : '';

  if (settings.get('namingMode') === 'simple') {
    const base = stem + (tag ? `-${tag}` : '') + partSuffix;
    for (let n = 1; ; n++) {
      const p = path.join(dir, (n === 1 ? base : `${base}-${n}`) + dot);
      if (isFree(p)) return reserve(p);
    }
  }

  let base;
  let version = 1;
  const m = stem.match(guide);
  if (m) {
    // Already named by the guide: keep the name, raise the version when needed.
    base = `${m[1]}_${m[2]}` + (tag ? `-${tag}` : '');
    version = Number(m[3]);
  } else {
    let topic = clean(stem);
    if (tag) topic += `-${tag}`;
    base = [today(), entity(source), topic].filter(Boolean).join('_');
  }
  for (; ; version++) {
    const p = path.join(dir, `${base}_v${pad(version)}${partSuffix}${dot}`);
    if (isFree(p)) return reserve(p);
  }
}

// A new folder for many results (5 or more files).
function folderForMany(source, tag) {
  const dir = output(source, '', { tag });
  release(dir);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = { output, folderForMany, folderFor, entity, clean, today, release, recipeContext, desktop };
