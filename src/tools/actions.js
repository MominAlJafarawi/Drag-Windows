// Things to do with files: Float, clipboard, folders, move and copy.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { exec, extOf } = require('../core/run');
const paths = require('../core/paths');
const { anything, note } = require('./shared');
const { uniqueName } = require('./files').lib;

async function place(inputs, move) {
  const { dialog } = require('electron');
  const picked = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'], title: note(move ? 'انقل إلى' : 'انسخ إلى', move ? 'Move to' : 'Copy to') });
  if (picked.canceled) return { files: [] };
  const dir = picked.filePaths[0];
  const files = [];
  for (const src of inputs) {
    if (path.dirname(src) === dir && move) continue;
    // A taken name gets " 2": nothing is ever replaced.
    const dest = path.join(dir, uniqueName(dir, path.basename(src)));
    if (move) {
      try { fs.renameSync(src, dest); } catch (e) {
        if (e.code !== 'EXDEV') throw e;
        fs.cpSync(src, dest, { recursive: true, errorOnExist: true, force: false });
        fs.rmSync(src, { recursive: true });
      }
    } else fs.cpSync(src, dest, { recursive: true, errorOnExist: true, force: false });
    files.push(dest);
  }
  return { files, note: note(`انحطوا بـ ${path.basename(dir)}`, `Put in ${path.basename(dir)}`) };
}

const action = (id, ar, en, icon, run, extra = {}) => ({ id: 'act.' + id, wheel: 'actions', ar, en, icon, accepts: anything, run, ...extra });

module.exports = [
  action('float', 'حطهم بـ Float', 'Add to Float', 'float', async () => ({ files: [] }), { ui: 'float:add' }),
  action('newfloat', 'Float جديد', 'New Float', 'plusfloat', async () => ({ files: [] }), { ui: 'float:new' }),
  action('copypath', 'انسخ المسار', 'Copy path', 'link', async (inputs) => {
    require('electron').clipboard.writeText(inputs.join('\n'));
    return { files: [], note: note('المسار انتسخ', 'Path copied') };
  }),
  action('copyfiles', 'انسخ الملفات', 'Copy files', 'copy', async (inputs) => {
    if (paths.isWin) {
      process.env.DRAG_LIST = inputs.join('\n');
      await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath ($env:DRAG_LIST -split "`n")']);
    } else require('electron').clipboard.writeText(inputs.join('\n'));
    return { files: [], note: note('انتسخوا، الصقهم وين ما بدك', 'Copied, paste anywhere') };
  }),
  action('reveal', 'ورّيني بالمجلد', 'Show in folder', 'folder', async (inputs) => {
    require('electron').shell.showItemInFolder(inputs[0]);
    return { files: [] };
  }),
  action('terminal', 'PowerShell هون', 'PowerShell here', 'terminal', async (inputs) => {
    const dir = fs.statSync(inputs[0]).isDirectory() ? inputs[0] : path.dirname(inputs[0]);
    if (paths.isWin) spawn('cmd.exe', ['/c', 'start', '', 'powershell.exe', '-NoExit'], { cwd: dir, detached: true, stdio: 'ignore' }).unref();
    else spawn('open', ['-a', 'Terminal', dir], { detached: true, stdio: 'ignore' }).unref();
    return { files: [] };
  }),
  action('moveto', 'انقل إلى…', 'Move to…', 'move', (inputs) => place(inputs, true)),
  action('copyto', 'انسخ إلى…', 'Copy to…', 'copyto', (inputs) => place(inputs, false)),
];
