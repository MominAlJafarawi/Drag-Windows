// Captions for reels: speech to SRT with local Whisper, and burning them into the picture.
const fs = require('fs');
const os = require('os');
const path = require('path');
const naming = require('../core/naming');
const paths = require('../core/paths');
const { fail, run, ffmpeg, probe, hasAudio, temp, tempDir, remove } = require('../core/run');
const { kindOfName } = require('../core/kinds');
const { field, media, note } = require('./shared');

const stamp = (v) => {
  const ms = Math.round(v * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
const seconds = (s) => {
  const m = s.trim().match(/^(\d+):(\d+):(\d+)[,.](\d+)$/);
  return m ? m[1] * 3600 + m[2] * 60 + Number(m[3]) + Number('0.' + m[4]) : null;
};
function parseSRT(text) {
  return text.replace(/^﻿/, '').replace(/\r\n/g, '\n').split(/\n\n+/).flatMap((block) => {
    const lines = block.split('\n').filter(Boolean);
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) return [];
    const [a, b] = lines[i].split('-->').map(seconds);
    const body = lines.slice(i + 1).join('\n').trim();
    return a != null && b != null && body ? [{ start: a, end: b, text: body }] : [];
  });
}
const writeSRT = (cues, file) => fs.writeFileSync(file, cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join('\n'));

async function transcribe(src, dest, lang, short) {
  const model = paths.whisperModel();
  if (!model) fail('ملف موديل الترجمة مش موجود. حط ملف ggml-….bin بمجلد التنزيلات.', 'Speech model missing. Put the ggml-….bin file in Downloads.');
  if (!(await hasAudio(src))) fail('الملف ما فيه صوت', 'This file has no audio');
  // whisper.cpp cannot open non-English paths on Windows, so it works on plain names in a temp folder.
  const work = tempDir();
  try {
    await ffmpeg(['-i', src, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', path.join(work, 'a.wav')]);
    const threads = String(Math.max(2, os.cpus().length - 2));
    const local = modelInPlace(model, work);
    await run('whisper', ['-m', local, '-f', 'a.wav', '-l', lang, '-osrt', '-of', 'out', '-np', '-t', threads, ...(short ? ['-ml', '42', '-sow'] : [])], { cwd: work });
    const cues = parseSRT(fs.readFileSync(path.join(work, 'out.srt'), 'utf8'));
    if (!cues.length) fail('ما انسمع كلام واضح بالملف', 'No clear speech found');
    writeSRT(cues, dest);
  } finally {
    remove(work);
  }
}
// The model path may contain Arabic letters (user folder): then link it under a plain name.
function modelInPlace(model, work) {
  if (/^[\x20-\x7e]+$/.test(model)) return model;
  const link = path.join(work, 'model.bin');
  try { fs.linkSync(model, link); } catch { fs.copyFileSync(model, link); }
  return link;
}

const assTime = (v) => {
  const cs = Math.round(v * 100);
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(cs / 360000)}:${p(Math.floor(cs / 6000) % 60)}:${p(Math.floor(cs / 100) % 60)}.${p(cs % 100)}`;
};
function ass(cues, width, height, { style, pos, size }) {
  const short = Math.min(width, height);
  const font = Math.round(short * (size === 's' ? 0.052 : size === 'l' ? 0.085 : 0.066));
  const colour = style === 'yellow' ? '&H0033DBFF' : '&H00FFFFFF';
  const box = style === 'box';
  const margin = Math.round(height * (pos === 'middle' ? 0.22 : 0.07));
  const look = box ? `3,${Math.round(font * 0.22)},0` : `1,${Math.max(2, Math.round(font * 0.09))},0`;
  const head = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nWrapStyle: 0\n\n[V4+ Styles]\n`
    + 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n'
    + `Style: C,Segoe UI,${font},${colour},${colour},${box ? '&H47000000' : '&H00000000'},${box ? '&H47000000' : '&H00000000'},1,0,0,0,100,100,0,0,${look},2,${Math.round(width * 0.07)},${Math.round(width * 0.07)},${margin},1\n\n[Events]\n`
    + 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
  const clean = (t) => t.replace(/[{}]/g, '').replace(/\n/g, '\\N');
  return head + cues.map((c) => `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},C,,0,0,0,,${clean(c.text)}`).join('\n') + '\n';
}

async function burnIn(src, cues, dest, options) {
  // Size as displayed (phone videos carry a rotation flag).
  const [w, h] = (await probe(src, 'stream=width,height', 'v:0')).split(/[,\n]/).map(Number);
  const rotation = Math.abs(Number((await probe(src, 'stream_side_data=rotation', 'v:0')).split(/[,\n]/)[0]) || 0);
  const [width, height] = rotation % 180 === 90 ? [h, w] : [w, h];
  const work = tempDir();
  try {
    fs.writeFileSync(path.join(work, 's.ass'), ass(cues, width, height, options));
    await ffmpeg(['-i', path.resolve(src), '-vf', 'ass=s.ass', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', path.resolve(dest)], { cwd: work });
  } finally {
    remove(work);
  }
}

const lang = field.choice('lang', 'لغة الكلام', 'Spoken language', 'auto', [['auto', 'تلقائي', 'Automatic'], ['ar', 'العربية'], ['de', 'Deutsch'], ['en', 'English']]);
const short = field.toggle('short', 'سطور قصيرة (للريلز)', 'Short lines (for reels)', '1');

module.exports = [
  {
    id: 'sub.srt', wheel: 'tools', ar: 'ترجمة مكتوبة', en: 'Subtitles', icon: 'captions', accepts: media, fields: [lang, short],
    run: async (inputs, o) => {
      const files = [];
      for (const src of inputs) {
        const dest = naming.output(src, 'srt');
        await transcribe(src, dest, o.lang, o.short === '1');
        files.push(dest);
      }
      return { files, note: note('راجع النص قبل النشر', 'Check the text before posting') };
    },
  },
  {
    id: 'sub.burn', wheel: 'tools', ar: 'حرق الترجمة', en: 'Burn subtitles', icon: 'burn',
    accepts: (k, p) => k.filter((x) => x === 'video').length === 1 && (k.length === 1 || (k.length === 2 && p.filter((f) => /\.srt$/i.test(f)).length === 1)),
    fields: [lang, short,
      field.choice('style', 'الشكل', 'Style', 'box', [['box', 'أبيض على شريط أسود', 'White on dark box'], ['outline', 'أبيض بحدود', 'White with outline'], ['yellow', 'أصفر بحدود', 'Yellow with outline']]),
      field.choice('pos', 'المكان', 'Position', 'middle', [['bottom', 'تحت', 'Bottom'], ['middle', 'تحت النص بشوي (ريلز)', 'Lower middle (reels)']]),
      field.choice('size', 'حجم الخط', 'Text size', 'm', [['s', 'صغير', 'Small'], ['m', 'وسط', 'Medium'], ['l', 'كبير', 'Large']])],
    run: async (inputs, o) => {
      const video = inputs.find((f) => kindOfName(f) === 'video');
      const files = [];
      let srt = inputs.find((f) => /\.srt$/i.test(f));
      if (!srt) {
        srt = naming.output(video, 'srt');
        await transcribe(video, srt, o.lang, o.short === '1');
        files.push(srt);
      }
      const cues = parseSRT(fs.readFileSync(srt, 'utf8'));
      if (!cues.length) fail('ملف الترجمة فاضي', 'The subtitle file is empty');
      const dest = naming.output(video, 'mp4', { tag: 'Untertitel' });
      await burnIn(video, cues, dest, o);
      return { files: [dest, ...files] };
    },
  },
];
module.exports.lib = { parseSRT, writeSRT, ass };
