// Settings as one JSON file. An unreadable file is moved aside, never overwritten.
const fs = require('fs');
const path = require('path');
const { dataDir } = require('./paths');

const defaults = {
  language: 'ar', sound: true, reveal: false, tourDone: false, startWithWindows: true,
  namingMode: 'guide', defaultEntity: '', outputPlace: 'beside', lastOptions: {}, autoUpdate: true, notifiedVersion: '',
};
let data = null;

const file = () => path.join(dataDir(), 'settings.json');

function load() {
  if (data) return data;
  data = { ...defaults };
  try {
    data = { ...defaults, ...JSON.parse(fs.readFileSync(file(), 'utf8')) };
  } catch (e) {
    if (e.code !== 'ENOENT') {
      try { fs.renameSync(file(), file().replace('.json', `.unreadable-${Date.now()}.json`)); } catch { /* keep going */ }
    }
  }
  return data;
}

function set(patch) {
  data = { ...load(), ...patch };
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(file() + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(file() + '.tmp', file());
}

const get = (k) => load()[k];
const T = (ar, en) => (load().language === 'ar' ? ar : en);
const reset = () => { data = null; };

module.exports = { load, set, get, T, reset };
