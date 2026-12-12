// Running bundled programs, and small shared helpers.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { bin, workDir } = require('./paths');
const { T } = require('./settings');

class DragError extends Error {}
const fail = (ar, en) => { throw new DragError(T(ar, en)); };

function exec(file, args, { cwd } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(file, args, { cwd, windowsHide: true });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    p.on('error', (e) => reject(new DragError(T(`ما قدرت أشغّل ${path.basename(file)}: ${e.message}`, `Cannot run ${path.basename(file)}: ${e.message}`))));
    p.on('close', (code) => {
      if (code === 0) return resolve({ out, err });
      const tail = (err || out).trim().split('\n').slice(-3).join(' ').slice(0, 200);
      reject(new DragError(T(`فشلت العملية (${path.basename(file)}): ${tail}`, `${path.basename(file)} failed: ${tail}`)));
    });
  });
}

const run = (name, args, opts) => exec(bin(name), args, opts);
const ffmpeg = (args, opts) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], opts);

async function probe(file, entries, stream) {
  const args = ['-v', 'error', ...(stream ? ['-select_streams', stream] : []), '-show_entries', entries, '-of', 'csv=p=0', file];
  return (await run('ffprobe', args)).out.trim();
}
const duration = async (f) => parseFloat(await probe(f, 'format=duration')) || 0;
const hasAudio = async (f) => (await probe(f, 'stream=codec_type', 'a')).includes('audio');

function temp(ext) {
  fs.mkdirSync(workDir(), { recursive: true });
  return path.join(workDir(), crypto.randomUUID() + (ext ? '.' + ext : ''));
}
function tempDir() {
  const d = temp();
  fs.mkdirSync(d, { recursive: true });
  return d;
}
const cleanWork = () => fs.rmSync(workDir(), { recursive: true, force: true });
const remove = (p) => fs.rmSync(p, { recursive: true, force: true });

function parseTime(s) {
  const parts = String(s).trim().replace(',', '.').split(':');
  if (!parts[0] || parts.length > 3 || parts.some((p) => p === '' || isNaN(p))) return null;
  return parts.reduce((a, p) => a * 60 + Number(p), 0);
}
function formatBytes(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1e3)) + ' KB';
}
const size = (f) => fs.statSync(f).size;
const extOf = (f) => path.extname(f).slice(1).toLowerCase();

module.exports = { DragError, fail, exec, run, ffmpeg, probe, duration, hasAudio, temp, tempDir, cleanWork, remove, parseTime, formatBytes, size, extOf };
