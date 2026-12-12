// Saved chains of tools: one drop runs every step and keeps only the last result.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { dataDir } = require('./paths');
const naming = require('./naming');
const { fail, tempDir, remove, extOf } = require('./run');
const registry = require('./registry');

const starters = () => [
  { id: crypto.randomUUID(), name: 'منتج للسوشيال', folder: '', steps: [
    { tool: 'img.removebg', options: { crop: '1' } },
    { tool: 'img.frame', options: { size: 'all', fit: 'fit', bg: 'white', pad: '10' } }] },
  { id: crypto.randomUUID(), name: 'صور للموقع', folder: '', steps: [
    { tool: 'img.resize', options: { mode: 'long', value: '1600' } },
    { tool: 'img.compress', options: { kb: '250', format: 'webp' } }] },
];
let list = null;
const file = () => path.join(dataDir(), 'recipes.json');

function load() {
  if (list) return list;
  fs.mkdirSync(dataDir(), { recursive: true });
  try {
    const text = fs.readFileSync(file(), 'utf8');
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error('not a list');
    list = parsed.map((r) => ({ id: r.id || crypto.randomUUID(), name: r.name || 'Recipe', folder: r.folder || '', steps: r.steps || [] }));
    backup(text);
  } catch (e) {
    if (e.code !== 'ENOENT') {
      try { fs.renameSync(file(), path.join(dataDir(), `recipes.unreadable-${Date.now()}.json`)); } catch { /* keep going */ }
    }
    list = starters();
    save(list);
  }
  return list;
}
function save(next) {
  list = next;
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(file() + '.tmp', JSON.stringify(list, null, 2));
  fs.renameSync(file() + '.tmp', file());
}
// One copy per day, the last 7 kept.
function backup(text) {
  const dir = path.join(dataDir(), 'Backups');
  fs.mkdirSync(dir, { recursive: true });
  const today = path.join(dir, `recipes-${naming.today()}.json`);
  if (!fs.existsSync(today)) fs.writeFileSync(today, text);
  fs.readdirSync(dir).filter((n) => n.startsWith('recipes-')).sort().slice(0, -7).forEach((n) => fs.rmSync(path.join(dir, n)));
}
const reset = () => { list = null; };

const stepTools = () => registry.baseTools().filter((t) => !t.ui && t.wheel !== 'actions' && t.id !== 'vis.qr');
const baseTool = (id) => registry.baseTools().find((t) => t.id === id);

function asTools() {
  return load().flatMap((r) => {
    const first = r.steps.length && baseTool(r.steps[0].tool);
    if (!first) return [];
    return [{ id: 'recipe.' + r.id, wheel: 'tools', ar: r.name, en: r.name, icon: 'wand', accepts: first.accepts, run: (inputs) => runRecipe(r, inputs) }];
  });
}

async function runRecipe(recipe, inputs) {
  if (!recipe.steps.length) fail('الوصفة فاضية', 'The recipe has no steps');
  const work = tempDir();
  const ctx = { tag: naming.clean(recipe.name), folder: recipe.folder || null, origins: new Map(), tempDir: null };
  try {
    return await naming.recipeContext.run(ctx, async () => {
      let current = inputs;
      let note;
      for (const [i, step] of recipe.steps.entries()) {
        const t = baseTool(step.tool);
        if (!t) fail(`خطوة ${i + 1}: الأداة مش موجودة`, `Step ${i + 1}: tool not found`);
        if (!registry.accepts(t, current)) fail(`خطوة ${i + 1} ما بتقبل هالملفات`, `Step ${i + 1} cannot take these files`);
        const last = i === recipe.steps.length - 1;
        ctx.tempDir = last ? null : work;
        const values = { ...Object.fromEntries((t.fields || []).map((f) => [f.key, f.def])), ...step.options };
        const r = await t.run(current, values);
        if (r.note) note = r.note;
        if (r.files && r.files.length) current = r.files;
        else if (last) {
          // Nothing new from the last step: keep the last work result under a proper name.
          current = current.map((src) => {
            const dest = naming.output(src, extOf(src));
            fs.copyFileSync(src, dest);
            return dest;
          });
        }
      }
      return { files: current, note };
    });
  } finally {
    remove(work);
  }
}

module.exports = { load, save, reset, asTools, stepTools, runRecipe };
