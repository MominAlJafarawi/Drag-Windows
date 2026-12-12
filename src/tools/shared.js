// Field and accept helpers used by every tool file.
const { T } = require('../core/settings');
const { extOf } = require('../core/run');

const field = {
  number: (key, ar, en, def, min, max, unit = '') => ({ key, ar, en, type: 'number', def, min, max, unit }),
  choice: (key, ar, en, def, options) => ({ key, ar, en, type: 'choice', def, options }),
  text: (key, ar, en, def = '', placeholder = '') => ({ key, ar, en, type: 'text', def, placeholder }),
  toggle: (key, ar, en, def = '0') => ({ key, ar, en, type: 'toggle', def }),
  file: (key, ar, en) => ({ key, ar, en, type: 'file', def: '' }),
};
const all = (kind, min = 1) => (k) => k.length >= min && k.every((x) => x === kind);
const allIn = (kinds) => (k) => k.length > 0 && k.every((x) => kinds.includes(x));
const anything = (k) => k.length > 0;
const imagesNot = (exts) => (k, p) => all('image')(k) && !p.every((f) => exts.includes(extOf(f)));
const media = allIn(['video', 'audio']);
const number = (v, fallback) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
};
const note = (ar, en) => T(ar, en);

module.exports = { field, all, allIn, anything, imagesNot, media, number, note };
