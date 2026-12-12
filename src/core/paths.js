// Where bundled programs, models and user data live.
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');

const stage = app.isPackaged ? process.resourcesPath
  : process.env.DRAG_STAGE || path.join(os.homedir(), 'Library/Caches/DragWinBuild/stage');

const dataDir = () => process.env.DRAG_DATA || app.getPath('userData');
const workDir = () => path.join(os.tmpdir(), 'Drag-work');
const isWin = process.platform === 'win32';

// Windows uses the bundled programs; on the Mac (development only) the Homebrew ones.
function bin(name) {
  if (isWin) {
    const map = {
      ffmpeg: 'bin/ffmpeg.exe', ffprobe: 'bin/ffprobe.exe', whisper: 'bin/whisper/whisper-cli.exe',
      gs: 'bin/gs/bin/gswin64c.exe', '7z': 'bin/7z/7z.exe',
    };
    return path.join(stage, map[name]);
  }
  const mac = { whisper: 'whisper-cli', '7z': '7zz' };
  return path.join('/opt/homebrew/bin', mac[name] || name);
}

const model = (file) => path.join(stage, 'models', file);
const tessdata = () => path.join(stage, 'tessdata');

// The speech model ships as a separate file beside the installer, which copies it into
// the data folder; the other places cover a file that was added later.
function whisperModel() {
  const dirs = [path.join(dataDir(), 'Models'), path.join(app.getPath('downloads')), path.join(app.getPath('desktop')),
    path.join(app.getPath('documents')), path.join(os.homedir(), 'Library/Application Support/Drag/Models')];
  dirs.push(path.dirname(process.execPath));
  for (const d of dirs) {
    try {
      const f = fs.readdirSync(d).find((n) => /^ggml-.*\.bin$/.test(n));
      if (f) return path.join(d, f);
    } catch { /* folder not there */ }
  }
  return null;
}

module.exports = { stage, dataDir, workDir, isWin, bin, model, tessdata, whisperModel };
