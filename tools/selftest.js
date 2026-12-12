// Runs every tool on generated files. `electron tools/selftest.js <folder>` (development, on the Mac).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { app, BrowserWindow } = require('electron');

const dir = process.argv.find((a) => a.startsWith('--out='))?.slice(6) || path.join(os.tmpdir(), 'drag-win-selftest');
fs.rmSync(dir, { recursive: true, force: true });
const fx = path.join(dir, 'Fixtures');
fs.mkdirSync(fx, { recursive: true });
process.env.DRAG_DATA = path.join(dir, 'data');
process.env.DRAG_DESKTOP = dir;

app.on('window-all-closed', () => {});
app.whenReady().then(main).catch((e) => { console.log('CRASH', e); app.exit(1); });

async function main() {
  const sharp = require('sharp');
  const settings = require('../src/core/settings');
  const registry = require('../src/core/registry');
  const naming = require('../src/core/naming');
  const recipes = require('../src/core/recipes');
  const { ffmpeg, probe, duration, hasAudio } = require('../src/core/run');
  const zip = require('../src/core/zip');
  settings.set({ language: 'en' });

  const f = (n) => path.join(fx, n);
  const photo = f('photo.jpg');
  await sharp({ create: { width: 1500, height: 1000, channels: 3, background: '#3b7dd8' } })
    .composite([{ input: Buffer.from('<svg width="1500" height="1000"><circle cx="750" cy="500" r="320" fill="#d8402f"/></svg>') }])
    .withExif({ IFD0: { Make: 'TestCam' } }).jpeg().toFile(photo);
  const textImage = f('text.png');
  await sharp(Buffer.from('<svg width="1200" height="300"><rect width="1200" height="300" fill="white"/><text x="40" y="180" font-size="90" font-family="Arial">Angebot Hannover 2026</text></svg>')).png().toFile(textImage);
  const video = f('clip.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-shortest', '-pix_fmt', 'yuv420p', video]);
  const tone = f('tone.wav');
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', tone]);
  const speech = f('speech.m4a');
  execFileSync('/usr/bin/say', ['-v', 'Anna', '-o', f('speech.aiff'), 'Guten Tag. Wir installieren heute eine Photovoltaikanlage in Hannover.']);
  await ffmpeg(['-i', f('speech.aiff'), speech]);
  const notes = f('notes.md');
  fs.writeFileSync(notes, '# Angebot Hannover\nWir installieren eine **Photovoltaikanlage**.\n- Module\n## ملاحظات\nهذا نص عربي للتجربة.\n');
  const csv = f('list.csv');
  fs.writeFileSync(csv, 'Name;Preis\n"Modul; groß";120\n');

  const results = [];
  const test = async (name, fn) => {
    const start = Date.now();
    try {
      const problem = await fn();
      results.push(!problem);
      console.log(`${problem ? 'FAIL' : 'PASS'}  ${name}${problem ? '  — ' + problem : ''}  (${Date.now() - start} ms)`);
    } catch (e) {
      results.push(false);
      console.log(`FAIL  ${name}  — ${e.stack.split('\n').slice(0, 3).join(' | ')}`);
    }
  };
  const tool = (id) => registry.tool(id) || (() => { throw new Error('no tool ' + id); })();
  const use = async (id, inputs, opts = {}) => {
    const t = tool(id);
    if (!registry.accepts(t, inputs)) throw new Error(`${id} does not accept these files`);
    return t.run(inputs, { ...registry.defaults(t), ...opts });
  };
  const meta = (p) => sharp(p).metadata();
  const sum = (p) => require('crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  const originals = [photo, textImage, video, tone].map((p) => [p, sum(p)]);

  await test('guide naming: date, entity from path, version', async () => {
    const source = path.join(fx, '01 العمل', 'PVPro', 'bild final (1).jpg');
    fs.mkdirSync(path.dirname(source), { recursive: true });
    const a = naming.output(source, 'png');
    const b = naming.output(source, 'png');
    return /\d{4}-\d\d-\d\d_PVPro_bild_v01\.png$/.test(a) && b.endsWith('_v02.png') ? null : `${a} ${b}`;
  });
  await test('every tool has a unique id and both titles', () => {
    const all = registry.all();
    const ids = new Set(all.map((t) => t.id));
    return ids.size === all.length && all.every((t) => t.ar && t.en && t.icon) ? null : 'ids';
  });
  await test('convert to png / webp / avif', async () => {
    for (const ext of ['png', 'webp', 'avif']) {
      const [out] = (await use('img.to.' + ext, [photo])).files;
      if ((await meta(out)).width !== 1500) return ext;
    }
    return null;
  });
  await test('compress to 40 KB', async () => {
    const [out] = (await use('img.compress', [photo], { kb: '40' })).files;
    return fs.statSync(out).size <= 40000 ? null : String(fs.statSync(out).size);
  });
  await test('resize longest side 600', async () => {
    const [out] = (await use('img.resize', [photo], { value: '600' })).files;
    const m = await meta(out);
    return m.width === 600 && m.height === 400 ? null : `${m.width}x${m.height}`;
  });
  await test('social sizes: post and story', async () => {
    const { files } = await use('img.frame', [photo]);
    const sizes = await Promise.all(files.map(async (p) => { const m = await meta(p); return `${m.width}x${m.height}`; }));
    return sizes.join() === '1080x1080,1080x1920' ? null : sizes.join();
  });
  await test('strip metadata without re-compressing', async () => {
    const [out] = (await use('img.strip', [photo])).files;
    return !(await meta(out)).exif && fs.statSync(out).size < fs.statSync(photo).size ? null : 'exif left';
  });
  await test('collage and logo', async () => {
    const [c] = (await use('img.collage', [photo, textImage], { width: '800' })).files;
    const [l] = (await use('img.logo', [photo], { logo: textImage })).files;
    return (await meta(c)).width > 700 && (await meta(l)).width === 1500 ? null : 'size';
  });
  await test('remove background (silueta)', async () => {
    const [out] = (await use('img.removebg', [photo], { crop: '1' })).files;
    const { data, info } = await sharp(out).raw().toBuffer({ resolveWithObject: true });
    const corner = data[3];
    const centre = data[(Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4 + 3];
    return info.width < 1500 && corner < 60 && centre > 200 ? null : `w ${info.width} corner ${corner} centre ${centre}`;
  });
  await test('face detector runs (none on a circle)', async () => {
    const boxes = await require('../src/tools/vision').lib.faceBoxes(textImage);
    return boxes.length === 0 ? null : JSON.stringify(boxes);
  });
  await test('OCR reads the picture', async () => {
    await use('vis.ocr', [textImage], { lang: 'de', save: '1' });
    const file = fs.readdirSync(fx).find((n) => n.includes('Text') && n.endsWith('.txt'));
    const text = fs.readFileSync(f(file), 'utf8');
    return text.includes('Hannover') ? null : text;
  });
  await test('QR round trip', async () => {
    const qr = path.join(__dirname, 'qr-fixture.png');
    if (!fs.existsSync(qr)) return 'fixture missing';
    const found = await require('../src/tools/vision').lib.readQR(qr);
    return found[0] === 'https://pvprosolar.de' ? null : String(found);
  });
  await test('images → PDF, merge, split, ranges', async () => {
    const [a] = (await use('img.pdf', [photo, textImage])).files;
    const [b] = (await use('pdf.merge', [a, photo])).files;
    const parts = (await use('pdf.split', [b], { mode: 'ranges', ranges: '1-2, 3' })).files;
    const pdf = require('../src/tools/pdf').lib;
    const counts = await Promise.all([a, b, ...parts].map(async (p) => (await pdf.load(p)).getPageCount()));
    return counts.join() === '2,3,2,1' ? null : counts.join();
  });
  const somePdf = () => f(fs.readdirSync(fx).find((n) => /2-Bilder_v\d+\.pdf$/.test(n)));
  await test('PDF → PNG pages (pdf.js)', async () => {
    const { files } = await use('pdf.to.png', [somePdf()]);
    const m = await meta(files[0]);
    return files.length === 2 && m.width > 1500 ? null : `${files.length} ${m.width}`;
  });
  await test('PDF compress and PDF/A (Ghostscript)', async () => {
    const r = await use('pdf.compress', [somePdf()], { level: 'screen' });
    const [a] = (await use('pdf.pdfa', [somePdf()])).files;
    return r.note && require('../src/tools/pdf').lib.isPDFA(a) ? null : 'note ' + r.note;
  });
  await test('PDF organise: rotate, remove, reorder', async () => {
    const pdf = require('../src/tools/pdf').lib;
    const out = await pdf.organise(somePdf(), [{ index: 1, rotation: 90 }, { index: 0, rotation: 0 }]);
    const doc = await pdf.load(out);
    return doc.getPageCount() === 2 && doc.getPage(0).getRotation().angle === 90 ? null : 'order';
  });
  await test('video convert, reframe 9:16, speed, trim', async () => {
    const [mov] = (await use('vid.to.mov', [video])).files;
    const [reel] = (await use('vid.reframe', [video])).files;
    const [fast] = (await use('vid.speed', [video], { factor: '2' })).files;
    const [cut] = (await use('media.trim', [video], { start: '1', end: '3' })).files;
    const size = await probe(reel, 'stream=width,height', 'v:0');
    return size === '1080,1920' && Math.abs((await duration(fast)) - 2) < 0.3 && Math.abs((await duration(cut)) - 2) < 0.3 && fs.existsSync(mov) ? null : size;
  });
  await test('split, frames, GIF, mute, compress', async () => {
    const parts = (await use('vid.split', [video], { every: '1' })).files;
    const shots = (await use('vid.frames', [video], { count: '6' })).files;
    const [gif] = (await use('vid.gif', [video], { width: '320' })).files;
    const [mute] = (await use('vid.mute', [video])).files;
    await use('vid.compress', [video], { height: '480' });
    return parts.length === 4 && shots.length === 6 && fs.existsSync(gif) && !(await hasAudio(mute)) ? null : `${parts.length} ${shots.length}`;
  });
  await test('audio: mp3, normalize, bleep, mono', async () => {
    const [mp3] = (await use('aud.to.mp3', [video])).files;
    await use('media.normalize', [tone]);
    await use('media.bleep', [tone], { ranges: '0:01-0:02' });
    const [mono] = (await use('media.channels', [video], { mode: 'mono' })).files;
    return fs.existsSync(mp3) && (await probe(mono, 'stream=channels', 'a:0')) === '1' ? null : 'channels';
  });
  await test('speech → SRT (Whisper)', async () => {
    const [srt] = (await use('sub.srt', [speech])).files;
    const text = fs.readFileSync(srt, 'utf8');
    return text.includes('Hannover') ? null : text.slice(0, 120);
  });
  await test('caption style file (ASS)', () => {
    const s = require('../src/tools/subtitles').lib.ass([{ start: 0.5, end: 2, text: 'مرحبا {x}' }], 1080, 1920, { style: 'box', pos: 'middle', size: 'm' });
    return s.includes('PlayResY: 1920') && s.includes('Dialogue: 0,0:00:00.50,0:00:02.00,C,,0,0,0,,مرحبا x') ? null : s.slice(-120);
  });
  if (execFileSync('/opt/homebrew/bin/ffmpeg', ['-hide_banner', '-filters']).toString().includes(' ass ')) {
    await test('burn captions', async () => ((await use('sub.burn', [speech.replace('speech.m4a', 'clip.mp4')])).files.length ? null : 'none'));
  } else console.log('SKIP  burn captions (this Mac ffmpeg has no libass; runs on Windows)');
  await test('markdown → PDF, Word, EPUB and back', async () => {
    const [pdf] = (await use('office.pdf', [notes])).files;
    const [docx] = (await use('doc.convert', [notes], { to: 'docx' })).files;
    const [epub] = (await use('doc.convert', [notes], { to: 'epub' })).files;
    const [fromWord] = (await use('doc.convert', [docx], { to: 'txt' })).files;
    const [fromBook] = (await use('doc.convert', [epub], { to: 'txt' })).files;
    const [bookPdf] = (await use('office.pdf', [epub])).files;
    const a = fs.readFileSync(fromWord, 'utf8');
    const b = fs.readFileSync(fromBook, 'utf8');
    execFileSync('/usr/bin/textutil', ['-convert', 'txt', '-output', f('textutil.txt'), docx]);
    const w = fs.readFileSync(f('textutil.txt'), 'utf8');
    return [a, b, w].every((t) => t.includes('Photovoltaikanlage') && t.includes('عربي')) && fs.statSync(pdf).size > 3000 && fs.statSync(bookPdf).size > 3000 ? null : `${a}|${b}|${w}`;
  });
  await test('CSV → PDF', async () => ((await use('office.pdf', [csv])).files.length ? null : 'none'));
  await test('icons', async () => {
    const [folder] = (await use('img.icons', [photo])).files;
    const have = fs.readdirSync(folder);
    const need = ['favicon.ico', 'apple-touch-icon.png', 'icon-512.png', 'app.ico', 'AppIcon.icns', 'AppIcon-1024.png'];
    if (!need.every((n) => have.includes(n))) return have.join();
    execFileSync('/usr/bin/iconutil', ['-c', 'iconset', '-o', f('check.iconset'), path.join(folder, 'AppIcon.icns')]);
    return (await meta(path.join(folder, 'apple-touch-icon.png'))).width === 180 ? null : 'size';
  });
  await test('zip (Arabic names) and extract', async () => {
    const box = f('مجلد');
    fs.mkdirSync(path.join(box, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(box, 'ملف.txt'), 'eins');
    fs.writeFileSync(path.join(box, 'sub', 'b.txt'), 'zwei');
    fs.writeFileSync(path.join(box, '.DS_Store'), 'x');
    const [z] = (await use('arc.zip', [box])).files;
    execFileSync('/usr/bin/unzip', ['-tq', z]);
    const names = [...zip.read(z).keys()];
    if (names.some((n) => n.includes('DS_Store'))) return names.join();
    const [out] = (await use('arc.extract', [z])).files;
    return path.basename(out) === 'مجلد 2' && fs.readFileSync(path.join(out, 'ملف.txt'), 'utf8') === 'eins' ? null : out;
  });
  await test('extract cannot write outside its folder', async () => {
    fs.mkdirSync(f('evil'), { recursive: true });
    zip.write(f('evil/bad.zip'), [{ name: '../../escaped.txt', data: 'bad' }, { name: 'fine.txt', data: 'ok' }]);
    await use('arc.extract', [f('evil/bad.zip')]).catch(() => {});
    return fs.existsSync(path.join(dir, 'escaped.txt')) || fs.existsSync(f('escaped.txt')) ? 'file escaped' : null;
  });
  await test('recipe: resize then compress, one result', async () => {
    const list = recipes.load();
    const r = await recipes.runRecipe(list[1], [photo]);
    return r.files.length === 1 && r.files[0].endsWith('.webp') && /1600|صور/.test(r.files[0]) ? null : r.files.join();
  });
  await test('unreadable recipes file is moved aside, not overwritten', () => {
    fs.writeFileSync(path.join(process.env.DRAG_DATA, 'recipes.json'), '{broken');
    recipes.reset();
    const list = recipes.load();
    return list.length === 2 && fs.readdirSync(process.env.DRAG_DATA).some((n) => n.startsWith('recipes.unreadable')) ? null : 'lost';
  });
  await test('wheel lists tools while files are still unnamed', () => {
    const { standIn } = require('../src/core/kinds');
    const ids = registry.toolsFor('tools', [standIn('image/jpeg')]).map((t) => t.id);
    return ids.includes('img.removebg') && !ids.includes('vid.reframe') ? null : ids.join();
  });
  await test('wheel closes for a drag without a file, stays for a still or far pointer', () => {
    const { ghost } = require('../src/core/ghost');
    const run = (points) => { const g = ghost({ x: 0, y: 0 }); return points.some(([x, y, t]) => g({ x, y }, t)); };
    if (!run([[0, 0, 0], [50, 0, 100], [60, 0, 400]])) return 'moved over the wheel: should close';
    if (run([[0, 0, 0], [5, 5, 900], [8, 8, 2000]])) return 'still pointer: should stay';
    if (run([[0, 0, 0], [20, 0, 100], [200, 0, 900]])) return 'left the centre: should stay';
    return null;
  });
  await test('update: only newer, own-repository, checksummed installers', async () => {
    const update = require('../src/core/update');
    const body = Buffer.from('installer');
    const sha = require('crypto').createHash('sha256').update(body).digest('hex');
    const release = (link, digest) => ({ tag_name: 'v9.1.0', assets: [{ name: 'Drag-Setup-9.1.0.exe', browser_download_url: link, digest, size: body.length }] });
    const good = `https://github.com/${update.REPO}/releases/download/v9.1.0/Drag-Setup-9.1.0.exe`;
    const answer = async () => ({ ok: true, json: async () => release(good, 'sha256:' + sha), body: [body] });
    if (!update.newer('1.10.0', '1.9.0') || update.newer('1.1.0', '1.1.0')) return 'order';
    if (update.parse(release('https://example.com/Drag-Setup-9.1.0.exe', 'sha256:' + sha))) return 'foreign link accepted';
    if (update.parse(release(good, ''))) return 'no checksum accepted';
    if (await update.check('9.1.0', answer)) return 'same version offered';
    const found = await update.check('1.0.0', answer);
    const file = await update.download(found, f('update'), () => {}, answer);
    if (fs.readFileSync(file, 'utf8') !== 'installer') return 'bad file';
    const damaged = await update.download({ ...found, sha256: '00' }, f('update-bad'), () => {}, answer).catch((e) => e.message);
    return damaged === 'checksum' && !fs.readdirSync(f('update-bad')).length ? null : 'damaged file kept';
  });
  await test('original files are unchanged', () => (originals.every(([p, h]) => sum(p) === h) ? null : 'changed'));

  await require('../src/tools/vision').lib.stop();
  require('../src/render').close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  app.exit(passed === results.length ? 0 : 1);
}
