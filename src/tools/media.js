// Video and audio tools (ffmpeg).
const naming = require('../core/naming');
const { fail, run, ffmpeg, duration, hasAudio, parseTime, extOf, size, remove } = require('../core/run');
const { kindOfName } = require('../core/kinds');
const { field, all, media, number, note } = require('./shared');
const fs = require('fs');

const isVideo = (f) => kindOfName(f) === 'video';
const H264 = ['-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
const AAC = ['-c:a', 'aac', '-b:a', '192k'];

function codecArgs(ext) {
  return {
    mp3: ['-c:a', 'libmp3lame', '-q:a', '2'], m4a: AAC, aac: AAC, wav: ['-c:a', 'pcm_s16le'], flac: ['-c:a', 'flac'],
    opus: ['-c:a', 'libopus', '-b:a', '128k'], ogg: ['-c:a', 'libvorbis', '-q:a', '5'],
  }[ext] || AAC;
}
// One output per input; `ext` null keeps the input's format.
async function each(inputs, ext, tag, fn) {
  const files = [];
  for (const src of inputs) {
    const dest = naming.output(src, ext || extOf(src), { tag });
    await fn(src, dest);
    files.push(dest);
  }
  return { files };
}

function makeGIF(src, dest, width, fps, extra = []) {
  const filter = `fps=${fps},scale='min(${width},iw)':-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`;
  return ffmpeg([...extra, '-i', src, '-vf', filter, '-loop', '0', dest]);
}

const videoTargets = [['mp4', 'MP4'], ['mov', 'MOV'], ['gif', 'GIF']];
const audioTargets = [['mp3', 'MP3'], ['m4a', 'M4A'], ['wav', 'WAV'], ['flac', 'FLAC'], ['opus', 'Opus']];
const converters = [
  ...videoTargets.map(([ext, title]) => ({
    id: 'vid.to.' + ext, wheel: 'convert', ar: title, en: title, icon: 'video',
    accepts: (k, p) => all('video')(k) && !p.every((f) => extOf(f) === ext),
    run: (inputs) => each(inputs.filter((f) => extOf(f) !== ext), ext, null, (src, dst) =>
      ext === 'gif' ? makeGIF(src, dst, 640, 12) : ffmpeg(['-i', src, ...H264, ...AAC, dst])),
  })),
  ...audioTargets.map(([ext, title]) => ({
    id: 'aud.to.' + ext, wheel: 'convert', ar: title, en: title, icon: 'audio',
    accepts: (k, p) => media(k) && !p.every((f) => extOf(f) === ext),
    run: (inputs) => each(inputs.filter((f) => extOf(f) !== ext), ext, null, async (src, dst) => {
      if (!(await hasAudio(src))) fail('الملف ما فيه صوت', 'This file has no audio');
      await ffmpeg(['-i', src, '-vn', ...codecArgs(ext), dst]);
    }),
  })),
];

const dims = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };
function atempo(f) {
  const parts = [];
  let rest = f;
  while (rest > 2) { parts.push('atempo=2'); rest /= 2; }
  while (rest < 0.5) { parts.push('atempo=0.5'); rest /= 0.5; }
  parts.push('atempo=' + rest);
  return parts.join(',');
}
const parseRanges = (s) => String(s).split(',').flatMap((part) => {
  const [a, b, extra] = part.split('-').map(parseTime);
  return a != null && b != null && extra === undefined && b > a ? [[a, b]] : [];
});

async function split(inputs, o) {
  const src = inputs[0];
  const total = await duration(src);
  if (!total) fail('ما قدرت أعرف طول الملف', 'Cannot read the duration');
  let cuts = [];
  if (o.mode === 'at') {
    cuts = String(o.at).split(',').map(parseTime).filter((t) => t > 0 && t < total).sort((a, b) => a - b);
    if (!cuts.length) fail('اكتب وقت واحد على الأقل جوّا طول الملف', 'Enter at least one time inside the file');
  } else {
    const every = Math.max(1, number(o.every, 60));
    for (let t = every; t < total - 0.5; t += every) cuts.push(t);
    if (!cuts.length) fail('الملف أقصر من طول الجزء', 'The file is shorter than one part');
  }
  const bounds = [0, ...cuts, total];
  const folder = bounds.length - 1 >= 5 ? naming.folderForMany(src, 'Teile') : undefined;
  const files = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const dest = naming.output(src, extOf(src), { part: i + 1, folder });
    const codecs = isVideo(src) ? [...H264, ...AAC] : codecArgs(extOf(src));
    await ffmpeg(['-ss', String(bounds[i]), '-i', src, '-t', String(bounds[i + 1] - bounds[i]), ...codecs, dest]);
    files.push(dest);
  }
  return { files, note: note(`${files.length} أجزاء`, `${files.length} parts`) };
}

async function frames(inputs, o) {
  const files = [];
  const count = Math.max(1, Math.round(number(o.count, 6)));
  for (const src of inputs) {
    const total = await duration(src);
    if (!total) fail('ما قدرت أعرف طول الفيديو', 'Cannot read the duration');
    const folder = count >= 5 ? naming.folderForMany(src, 'Frames') : undefined;
    for (let i = 0; i < count; i++) {
      const dest = naming.output(src, o.format, { part: count > 1 ? i + 1 : undefined, folder });
      await ffmpeg(['-ss', String((total * (i + 0.5)) / count), '-i', src, '-frames:v', '1', '-q:v', '2', dest]);
      files.push(dest);
    }
  }
  return { files };
}

module.exports = [
  ...converters,
  {
    id: 'vid.compress', wheel: 'tools', ar: 'ضغط الفيديو', en: 'Compress video', icon: 'compress', accepts: all('video'),
    fields: [field.choice('quality', 'الجودة', 'Quality', '27', [['23', 'عالية', 'High'], ['27', 'متوسطة', 'Medium'], ['31', 'صغير الحجم', 'Small file']]),
      field.choice('height', 'أقصى ارتفاع', 'Max height', '1080', [['0', 'بدون تغيير', 'Keep'], ['1080', '1080p'], ['720', '720p'], ['480', '480p']]),
      field.choice('codec', 'الترميز', 'Codec', 'libx264', [['libx264', 'H.264 (بيشتغل بكل مكان)', 'H.264 (plays everywhere)'], ['libx265', 'HEVC (أصغر)', 'HEVC (smaller)']])],
    run: async (inputs, o) => {
      const files = [];
      let kept = 0;
      for (const src of inputs) {
        const dest = naming.output(src, 'mp4', { tag: 'small' });
        const h = Number(o.height);
        const scale = h ? ['-vf', `scale=-2:'min(${h},ih)'`] : [];
        const tag = o.codec === 'libx265' ? ['-tag:v', 'hvc1'] : [];
        await ffmpeg(['-i', src, ...scale, '-c:v', o.codec, '-crf', o.quality, ...tag, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', dest]);
        if (size(dest) >= size(src)) { remove(dest); naming.release(dest); kept++; } else files.push(dest);
      }
      return { files, note: kept ? note('الملف أصلاً صغير', 'The file is already small') : undefined };
    },
  },
  {
    id: 'media.trim', wheel: 'tools', ar: 'قص المقطع', en: 'Trim', icon: 'scissors', accepts: media,
    fields: [field.text('start', 'من (مثلاً 0:05)', 'From (e.g. 0:05)', '0:00'), field.text('end', 'لـ (فاضي = للآخر)', 'To (empty = end)', '')],
    run: (inputs, o) => each(inputs, null, 'cut', async (src, dst) => {
      const start = parseTime(o.start || '0');
      const end = o.end ? parseTime(o.end) : await duration(src);
      if (start == null || end == null || end <= start) fail('الأوقات مش مظبوطة', 'Times are not valid');
      const codecs = isVideo(src) ? [...H264, ...AAC] : codecArgs(extOf(src));
      await ffmpeg(['-ss', String(start), '-i', src, '-t', String(end - start), ...codecs, dst]);
    }),
  },
  {
    id: 'vid.gif', wheel: 'tools', ar: 'اعمل GIF', en: 'Make GIF', icon: 'gif', accepts: all('video'),
    fields: [field.number('width', 'العرض', 'Width', '640', 120, 1920, 'px'), field.number('fps', 'إطارات بالثانية', 'Frames per second', '12', 5, 30),
      field.text('start', 'من', 'From', '0:00'), field.number('length', 'المدة (0 = الكل)', 'Length (0 = all)', '0', 0, 600, 's')],
    run: (inputs, o) => each(inputs, 'gif', null, (src, dst) => {
      const length = number(o.length, 0);
      const extra = ['-ss', String(parseTime(o.start || '0') || 0), ...(length ? ['-t', String(length)] : [])];
      return makeGIF(src, dst, Math.round(number(o.width, 640)), Math.round(number(o.fps, 12)), extra);
    }),
  },
  {
    id: 'media.normalize', wheel: 'tools', ar: 'ظبّط الصوت', en: 'Normalize audio', icon: 'wave', accepts: media,
    fields: [field.toggle('silence', 'قص السكوت من الأول والآخر (صوت بس)', 'Cut silent ends (audio only)')],
    run: (inputs, o) => each(inputs, null, 'norm', async (src, dst) => {
      if (!(await hasAudio(src))) fail('الملف ما فيه صوت', 'This file has no audio');
      const loud = 'loudnorm=I=-16:TP=-1.5:LRA=11';
      if (isVideo(src)) return ffmpeg(['-i', src, '-af', loud, '-c:v', 'copy', ...AAC, dst]);
      const cut = 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,';
      return ffmpeg(['-i', src, '-af', (o.silence === '1' ? cut : '') + loud, '-ar', '48000', ...codecArgs(extOf(src)), dst]);
    }),
  },
  {
    id: 'vid.mute', wheel: 'tools', ar: 'شيل الصوت', en: 'Remove audio', icon: 'mute', accepts: all('video'),
    run: (inputs) => each(inputs, null, 'mute', (src, dst) => ffmpeg(['-i', src, '-an', '-c:v', 'copy', dst])),
  },
  {
    id: 'vid.reframe', wheel: 'tools', ar: 'مقاس ريل', en: 'Reel format', icon: 'reel', accepts: all('video'),
    fields: [field.choice('ratio', 'المقاس', 'Format', '9:16', [['9:16', 'Reel / Story 9:16'], ['4:5', 'Post 4:5'], ['1:1', 'Post 1:1'], ['16:9', 'YouTube 16:9']]),
      field.choice('fit', 'الفيديو', 'Video', 'blur', [['blur', 'كامل، والخلفية مغبّشة', 'Whole, blurred behind'], ['crop', 'قص من النص ليعبّي', 'Crop the centre'], ['black', 'كامل مع خلفية سودا', 'Whole on black']])],
    run: (inputs, o) => {
      const [w, h] = dims[o.ratio] || dims['9:16'];
      return each(inputs, 'mp4', o.ratio.replace(':', 'x'), (src, dst) => {
        const fill = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
        const fit = `scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2`;
        const filter = o.fit === 'crop' ? `[0:v]${fill},setsar=1[v]`
          : o.fit === 'black' ? `[0:v]${fit},pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[v]`
            : `[0:v]split[a][b];[a]${fill},gblur=sigma=30,eq=brightness=-0.06[bg];[b]${fit}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`;
        return ffmpeg(['-i', src, '-filter_complex', filter, '-map', '[v]', '-map', '0:a?', ...H264, ...AAC, dst]);
      });
    },
  },
  {
    id: 'vid.speed', wheel: 'tools', ar: 'السرعة', en: 'Speed', icon: 'speed', accepts: media,
    fields: [field.choice('factor', 'السرعة', 'Speed', '1.5', [['0.5', '0.5×'], ['0.75', '0.75×'], ['1.25', '1.25×'], ['1.5', '1.5×'], ['2', '2×'], ['4', '4×']])],
    run: (inputs, o) => each(inputs, null, o.factor + 'x', async (src, dst) => {
      const f = number(o.factor, 1.5);
      if (f < 0.25 || f > 8) fail('السرعة لازم بين 0.25 و 8', 'Speed must be 0.25 to 8');
      if (!isVideo(src)) return ffmpeg(['-i', src, '-filter:a', atempo(f), ...codecArgs(extOf(src)), dst]);
      const audio = (await hasAudio(src)) ? ['-filter:a', atempo(f), ...AAC] : ['-an'];
      return ffmpeg(['-i', src, '-filter:v', `setpts=PTS/${f}`, ...audio, ...H264, dst]);
    }),
  },
  {
    id: 'vid.split', wheel: 'tools', ar: 'قسّم', en: 'Split', icon: 'split', accepts: (k) => k.length === 1 && media(k),
    fields: [field.choice('mode', 'قسّم حسب', 'Split by', 'every', [['every', 'كل كذا ثانية', 'Every N seconds'], ['at', 'عند أوقات معينة', 'At given times']]),
      field.number('every', 'طول كل جزء', 'Part length', '60', 1, 3600, 's'), field.text('at', 'الأوقات (مثلاً 0:15, 0:40)', 'Times (e.g. 0:15, 0:40)')],
    run: split,
  },
  {
    id: 'vid.frames', wheel: 'tools', ar: 'لقطات صور', en: 'Frames', icon: 'frames', accepts: all('video'),
    fields: [field.number('count', 'كم لقطة', 'How many', '6', 1, 100), field.choice('format', 'الصيغة', 'Format', 'jpg', [['jpg', 'JPEG'], ['png', 'PNG']])],
    run: frames,
  },
  {
    id: 'media.bleep', wheel: 'tools', ar: 'بيب', en: 'Bleep', icon: 'bleep', accepts: media,
    fields: [field.text('ranges', 'الأوقات (مثلاً 0:05-0:06)', 'Ranges (e.g. 0:05-0:06)', '', '0:05-0:06'),
      field.choice('sound', 'الصوت', 'Sound', 'beep', [['beep', 'بيب', 'Beep'], ['mute', 'سكوت', 'Silence']])],
    run: (inputs, o) => {
      const ranges = parseRanges(o.ranges);
      if (!ranges.length) fail('اكتب الأوقات زي 0:05-0:06', 'Enter ranges like 0:05-0:06');
      const cond = ranges.map(([a, b]) => `between(t,${a},${b})`).join('+');
      return each(inputs, null, 'bleep', async (src, dst) => {
        if (!(await hasAudio(src))) fail('الملف ما فيه صوت', 'This file has no audio');
        const graph = o.sound === 'beep'
          ? `[0:a]volume=enable='${cond}':volume=0[m];sine=frequency=1000:sample_rate=48000,volume=0.25,volume=enable='not(${cond})':volume=0[t];[m][t]amix=inputs=2:duration=first:normalize=0[a]`
          : `[0:a]volume=enable='${cond}':volume=0[a]`;
        const map = isVideo(src) ? ['-map', '0:v', '-map', '[a]', '-c:v', 'copy', ...AAC] : ['-map', '[a]', ...codecArgs(extOf(src))];
        await ffmpeg(['-i', src, '-filter_complex', graph, ...map, dst]);
      });
    },
  },
  {
    id: 'media.channels', wheel: 'tools', ar: 'قنوات الصوت', en: 'Audio channels', icon: 'headphones', accepts: media,
    fields: [field.choice('mode', 'شو بدك', 'What', 'mono', [['mono', 'مونو (نفس الصوت بالسماعتين)', 'Mono'], ['left', 'خد اليسار بس', 'Left only'], ['right', 'خد اليمين بس', 'Right only'], ['swap', 'بدّل يمين ويسار', 'Swap']])],
    run: (inputs, o) => {
      const pan = { left: 'pan=stereo|c0=c0|c1=c0', right: 'pan=stereo|c0=c1|c1=c1', swap: 'pan=stereo|c0=c1|c1=c0' }[o.mode] || 'aformat=channel_layouts=mono';
      return each(inputs, null, o.mode, async (src, dst) => {
        if (!(await hasAudio(src))) fail('الملف ما فيه صوت', 'This file has no audio');
        const codecs = isVideo(src) ? ['-c:v', 'copy', ...AAC] : codecArgs(extOf(src));
        await ffmpeg(['-i', src, '-af', pan, ...codecs, dst]);
      });
    },
  },
];
module.exports.lib = { atempo, parseRanges, codecArgs };
