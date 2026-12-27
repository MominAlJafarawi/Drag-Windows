// Drag for Windows: tray, the wheel, jobs and all windows.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { app, BrowserWindow, Tray, Menu, screen, shell, ipcMain, dialog, nativeImage } = require('electron');

if (process.env.DRAG_DATA) app.setPath('userData', path.join(process.env.DRAG_DATA, 'electron'));
if (!app.requestSingleInstanceLock()) app.quit();

const settings = require('./src/core/settings');
const registry = require('./src/core/registry');
const recipes = require('./src/core/recipes');
const paths = require('./src/core/paths');
const naming = require('./src/core/naming');
const { cleanWork, extOf, formatBytes } = require('./src/core/run');
const { kindOf, standIn } = require('./src/core/kinds');
const { ghost } = require('./src/core/ghost');
const update = require('./src/core/update');
const { T } = settings;

const page = (name) => path.join(__dirname, 'app', name + '.html');
const icon = () => path.join(__dirname, 'app', 'assets', 'tray.png');
const webPreferences = { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false };
const windows = {};
const contexts = new Map(); // webContents id → data the window asks for
let tray = null;
let wheelState = null;
let wheelWatch = null;
let hookError = null;
const recent = [];

function log(line) {
  try {
    const file = path.join(paths.dataDir(), 'drag.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 512000) fs.renameSync(file, file + '.old');
    fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  } catch { /* logging never breaks the app */ }
}

function makeWindow(name, options, context = {}) {
  const win = new BrowserWindow({ show: false, backgroundColor: '#17181B', autoHideMenuBar: true, icon: icon(), title: 'Drag', webPreferences, ...options });
  win.setMenuBarVisibility(false);
  const id = win.webContents.id;
  contexts.set(id, context);
  win.on('closed', () => contexts.delete(id));
  win.loadFile(page(name));
  win.once('ready-to-show', () => (options.inactive ? win.showInactive() : win.show()));
  return win;
}
// One window per name; asking again brings it forward.
function single(name, options, context) {
  if (windows[name] && !windows[name].isDestroyed()) { windows[name].show(); windows[name].focus(); return windows[name]; }
  windows[name] = makeWindow(name, options, context);
  return windows[name];
}

// MARK: the wheel

const WHEEL = 560;
let wheelWin = null;
function createWheel() {
  wheelWin = new BrowserWindow({ width: WHEEL, height: WHEEL, show: false, frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, hasShadow: false, fullscreenable: false, webPreferences });
  wheelWin.setAlwaysOnTop(true, 'screen-saver');
  wheelWin.loadFile(page('wheel'));
}

// Tools shown before the dragged files are known come from stand-in names made from their types.
function wheelTools(wheel, files) {
  const list = files.length ? registry.toolsFor(wheel, files) : registry.all().filter((t) => t.wheel === wheel);
  return list.map(registry.view);
}
const wheelTitle = (w) => ({ convert: T('تحويل', 'Convert'), tools: T('أدوات', 'Tools'), actions: T('أفعال', 'Actions') }[w]);

// mode 'drag' follows a real drag; 'click' works on files already chosen.
function openWheel(wheel, mode = 'drag', files = []) {
  const same = wheelState && wheelWin.isVisible();
  if (!same) {
    const point = screen.getCursorScreenPoint();
    const area = screen.getDisplayNearestPoint(point).workArea;
    const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
    wheelWin.setBounds({ x: clamp(point.x - WHEEL / 2, area.x, area.x + area.width - WHEEL), y: clamp(point.y - WHEEL / 2, area.y, area.y + area.height - WHEEL), width: WHEEL, height: WHEEL });
    wheelState = { mode, files };
    if (mode === 'drag') watchWheel();
  }
  wheelState.wheel = wheel;
  wheelWin.webContents.send('wheel', { wheel, title: wheelTitle(wheel), mode: wheelState.mode, tools: wheelTools(wheel, wheelState.files), sound: settings.get('sound'), rtl: settings.get('language') === 'ar' });
  wheelWin.showInactive();
  wheelWin.moveTop();
  tourEvent('wheel', wheel);
}
// Closes a wheel that opened for something other than a file (see core/ghost).
function watchWheel() {
  clearInterval(wheelWatch);
  const { x, y, width, height } = wheelWin.getBounds();
  const isGhost = ghost({ x: x + width / 2, y: y + height / 2 });
  wheelWatch = setInterval(() => {
    if (!wheelState || wheelState.entered) return clearInterval(wheelWatch);
    if (isGhost(screen.getCursorScreenPoint(), Date.now())) closeWheel();
  }, 60);
}
function closeWheel() {
  clearInterval(wheelWatch);
  if (!wheelState) return;
  wheelState = null;
  wheelWin.webContents.send('wheel', null);
  wheelWin.hide();
}

// MARK: jobs

function start(toolId, files) {
  const tool = registry.tool(toolId);
  if (!tool) return;
  if (!registry.accepts(tool, files)) return toast({ title: tool[settings.get('language')], error: T('هالأداة ما بتنفع لهالملفات', 'This tool does not take these files') });
  if (tool.ui) return openUI(tool, files);
  if (tool.fields && tool.fields.length) return openOptions(tool, files);
  return execute(tool, files, {});
}

async function execute(tool, files, values) {
  const title = settings.get('language') === 'ar' ? tool.ar : tool.en;
  const busy = toast({ title, busy: true });
  try {
    const result = await tool.run(files, { ...registry.defaults(tool), ...values });
    busy.close();
    report(title, result);
    tourEvent('done', tool.id);
  } catch (e) {
    busy.close();
    log(`${tool.id} failed: ${e.message.slice(0, 300)}`);
    toast({ title, error: e.message });
  }
}
function report(title, { files = [], note }) {
  recent.unshift(...files);
  recent.length = Math.min(recent.length, 10);
  refreshMenu();
  if (settings.get('sound')) shell.beep();
  if (files.length && settings.get('reveal')) shell.showItemInFolder(files[0]);
  toast({ title, files, note });
}

// MARK: windows

const toasts = [];
function toast(data) {
  const area = screen.getPrimaryDisplay().workArea;
  const height = data.busy ? 96 : Math.min(330, 110 + Math.min((data.files || []).length, 3) * 26 + (data.note ? 44 : 0) + (data.error ? 70 : 0) + ((data.files || []).length ? 52 : 0));
  const win = makeWindow('toast', { width: 380, height, x: area.x + area.width - 396, y: area.y + area.height - height - 16, frame: false, resizable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, inactive: true }, { ...data, names: (data.files || []).map((f) => path.basename(f)) });
  toasts.forEach((t) => !t.isDestroyed() && t.close());
  toasts.length = 0;
  toasts.push(win);
  if (!data.busy) setTimeout(() => !win.isDestroyed() && !win.isFocused() && win.close(), data.error ? 9000 : 6500);
  return { close: () => !win.isDestroyed() && win.close() };
}

function openOptions(tool, files) {
  const view = { id: tool.id, title: settings.get('language') === 'ar' ? tool.ar : tool.en, fields: tool.fields, values: registry.defaults(tool), files: files.map((f) => path.basename(f)) };
  makeWindow('options', { width: 440, height: Math.min(720, 190 + tool.fields.length * 74), resizable: false, alwaysOnTop: true, minimizable: false }, { tool: view, paths: files });
}

function openUI(tool, files) {
  if (tool.ui.startsWith('editor:')) {
    const mode = tool.ui.slice(7);
    files.forEach((file) => makeWindow('editor', { width: 1100, height: 780, minWidth: 720, minHeight: 520 }, { mode, file, name: path.basename(file) }));
  } else if (tool.ui === 'organizer') {
    makeWindow('organizer', { width: 960, height: 700, minWidth: 640, minHeight: 420 }, { file: files[0], name: path.basename(files[0]) });
  } else if (tool.ui.startsWith('float')) {
    addToFloat(files, tool.ui === 'float:new');
    tourEvent('done', tool.id);
  }
}

const floats = [];
function addToFloat(files, fresh = false) {
  let win = floats.filter((w) => !w.isDestroyed()).pop();
  if (!win || fresh) {
    const point = screen.getCursorScreenPoint();
    const area = screen.getDisplayNearestPoint(point).workArea;
    win = makeWindow('float', { width: 300, height: 380, minWidth: 240, minHeight: 200, x: Math.min(point.x + 30, area.x + area.width - 310), y: Math.min(point.y - 40, area.y + area.height - 390),
      alwaysOnTop: true, maximizable: false, inactive: true }, { files: [] });
    floats.push(win);
  }
  const context = contexts.get(win.webContents.id);
  context.files = [...new Set([...context.files, ...files])];
  win.webContents.send('float', floatRows(context.files));
  win.showInactive();
}
const floatRows = (files) => files.filter((f) => fs.existsSync(f)).map((f) => ({ path: f, name: path.basename(f), kind: kindOf(f), size: fs.statSync(f).isDirectory() ? '' : formatBytes(fs.statSync(f).size) }));

function showSettings(tab) {
  const open = windows.settings && !windows.settings.isDestroyed();
  single('settings', { width: 720, height: 640, minWidth: 620, minHeight: 500 }, { tab });
  if (open && tab) windows.settings.webContents.send('tab', tab);
}
function showTour() {
  const area = screen.getPrimaryDisplay().workArea;
  const win = single('tour', { width: 520, height: 660, x: area.x + area.width - 540, y: area.y + Math.max(20, area.height - 690), resizable: false, maximizable: false, alwaysOnTop: true }, {});
  // Saved when shown, not when closed: a shutdown with the tour open must not bring it back.
  settings.set({ tourDone: true });
  win.on('closed', () => { windows.tour = null; });
}
function tourEvent(type, value) {
  if (windows.tour && !windows.tour.isDestroyed()) windows.tour.webContents.send('tour', { type, value });
}

// Sample files for practising in the tour.
async function practiceFolder() {
  const sharp = require('sharp');
  const dir = path.join(app.getPath('pictures'), 'Drag تجربة');
  fs.mkdirSync(dir, { recursive: true });
  const sample = path.join(dir, 'منتج-تجربة.jpg');
  if (!fs.existsSync(sample)) {
    const art = '<svg width="1200" height="1200" xmlns="http://www.w3.org/2000/svg"><rect width="1200" height="1200" fill="#E8DFD0"/><ellipse cx="600" cy="1010" rx="260" ry="40" fill="#cbbfa9"/>'
      + '<rect x="520" y="190" width="160" height="90" rx="18" fill="#17181B"/><rect x="545" y="270" width="110" height="100" fill="#2f7d63"/><rect x="420" y="350" width="360" height="660" rx="70" fill="#3AAE85"/>'
      + '<rect x="420" y="540" width="360" height="270" fill="#F5F1EA"/><circle cx="600" cy="640" r="58" fill="#E5A34B"/><rect x="500" y="725" width="200" height="22" rx="11" fill="#17181B"/><rect x="540" y="762" width="120" height="14" rx="7" fill="#8a847a"/></svg>';
    await sharp(Buffer.from(art)).jpeg({ quality: 92 }).toFile(sample);
  }
  return { dir, sample };
}

// MARK: tray

function chooseFiles(wheel) {
  dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'], title: T('اختار ملفات', 'Choose files') }).then((r) => {
    if (!r.canceled) openWheel(wheel, 'click', r.filePaths);
  });
}
function refreshMenu() {
  if (!tray) return;
  const found = updates.release;
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(found ? [{ label: T(`✨ تحديث جديد ${found.version}`, `✨ New update ${found.version}`), click: () => showSettings('update') }, { type: 'separator' }] : []),
    { label: T('Float جديد', 'New Float'), click: () => addToFloat([], true) },
    { label: T('اشتغل على ملف…', 'Work on a file…'), submenu: [
      { label: T('تحويل', 'Convert'), click: () => chooseFiles('convert') },
      { label: T('أدوات', 'Tools'), click: () => chooseFiles('tools') },
      { label: T('أفعال', 'Actions'), click: () => chooseFiles('actions') }] },
    ...(recent.length ? [{ label: T('آخر النتائج', 'Recent results'), submenu: recent.map((f) => ({ label: path.basename(f), click: () => shell.showItemInFolder(f) })) }] : []),
    { type: 'separator' },
    { label: T('الإعدادات', 'Settings'), click: () => showSettings() },
    { label: T('الجولة التعريفية', 'Show the tour'), click: showTour },
    { type: 'separator' },
    { label: T('خروج', 'Quit'), click: () => app.quit() },
  ]));
}

// MARK: updates

const updates = { status: 'idle', release: null, percent: 0, error: '' };
function updateState(patch) {
  Object.assign(updates, patch);
  if (windows.settings && !windows.settings.isDestroyed()) windows.settings.webContents.send('update', updates);
}
const busyUpdating = () => updates.status === 'checking' || updates.status === 'downloading';

async function checkUpdate(manual = false) {
  if (busyUpdating()) return;
  updateState({ status: 'checking', error: '' });
  try {
    const release = await update.check(app.getVersion());
    updateState({ status: release ? 'available' : 'latest', release });
    refreshMenu();
    if (release && settings.get('notifiedVersion') !== release.version) {
      settings.set({ notifiedVersion: release.version });
      toast({ title: T(`في تحديث جديد ${release.version}`, `Update ${release.version} is ready`), note: T('اضغط على أيقونة Drag جنب الساعة ← التحديثات', 'Click the Drag icon by the clock → Updates') });
    }
  } catch (e) {
    log('update check failed: ' + e.message);
    updateState(manual ? { status: 'failed', error: T('ما قدرت أفحص. تأكد من الإنترنت.', 'Could not check. Is the internet on?') } : { status: updates.release ? 'available' : 'idle' });
  }
}

async function installUpdate() {
  if (!updates.release || busyUpdating()) return;
  updateState({ status: 'downloading', percent: 0, error: '' });
  try {
    const file = await update.download(updates.release, path.join(app.getPath('temp'), 'DragUpdate'), (percent) => updateState({ percent }));
    if (!paths.isWin) return updateState({ status: 'available' });
    const installer = spawn(file, ['--updated'], { detached: true, stdio: 'ignore' });
    installer.once('error', (e) => { log('installer failed: ' + e.message); updateState({ status: 'failed', error: e.message }); });
    installer.once('spawn', () => { installer.unref(); app.quit(); });
  } catch (e) {
    log('update download failed: ' + e.message);
    updateState({ status: 'failed', error: T('ما نزل التحديث. جرّب مرة ثانية.', 'The update did not download. Try again.') });
  }
}

function applyLogin() {
  if (app.isPackaged && process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: settings.get('startWithWindows'), args: ['--hidden'] });
}

// MARK: calls from the windows

const calls = require('./src/calls')({
  app, dialog, shell, screen, nativeImage, settings, registry, recipes, paths, naming, contexts, standIn, icon,
  openWheel, closeWheel, wheelTools, getWheel: () => wheelState, start, execute, report, toast, addToFloat, floatRows,
  showSettings, showTour, practiceFolder, refreshMenu, applyLogin, hookError: () => hookError,
  updates: () => updates, checkUpdate, installUpdate,
});
ipcMain.handle('call', (event, name, ...args) => {
  if (!calls[name]) return null;
  return calls[name](event, ...args);
});

app.on('second-instance', () => (settings.get('tourDone') ? showSettings() : showTour()));
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  app.setAppUserModelId('com.momen.drag.win');
  try { cleanWork(); } catch { /* files in use */ }
  createWheel();
  tray = new Tray(icon());
  tray.setToolTip(T('Drag: اسحب ملف واضغط Shift أو Ctrl أو Alt', 'Drag: drag a file and press Shift, Ctrl or Alt'));
  tray.on('click', () => showSettings());
  refreshMenu();
  applyLogin();
  if (paths.isWin || process.env.DRAG_HOOK) {
    try {
      require('./src/hook').start({
        open: (wheel) => openWheel(wheel),
        // A short wait lets the drop arrive before the wheel goes away.
        release: () => setTimeout(() => wheelState && wheelState.mode === 'drag' && closeWheel(), 350),
        escape: closeWheel,
      });
    } catch (e) {
      hookError = e.message;
      log('hook failed: ' + e.message);
    }
  }
  if (process.env.DRAG_SHOW) return require('./tools/debugshow')({ execute, registry, openWheel, showSettings, showTour, addToFloat, start, toast, contexts, WHEEL, wheelWin: () => wheelWin });
  if (!settings.get('tourDone')) showTour();
  const auto = () => settings.get('autoUpdate') && checkUpdate();
  setTimeout(auto, 8000);
  setInterval(auto, 6 * 3600 * 1000);
});
app.on('will-quit', () => { if (paths.isWin) try { require('./src/hook').stop(); } catch { /* closing */ } });
