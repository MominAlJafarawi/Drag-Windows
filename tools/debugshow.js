// Development only: DRAG_SHOW=wheel:tools|tour:N|settings:tab|options:id|editor:crop|organizer|float|toast
// opens that window, saves a screenshot to DRAG_SHOT and quits.
const fs = require('fs');
const { BrowserWindow } = require('electron');

module.exports = async (app) => {
  const [what, arg] = process.env.DRAG_SHOW.split(':');
  const files = (process.env.DRAG_FILES || '').split('|').filter(Boolean);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(800);
  const errors = [];
  const watch = (w) => w.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') errors.push(e.message); });
  require('electron').app.on('browser-window-created', (_e, w) => watch(w));
  watch(app.wheelWin());
  if (what === 'run') {
    const [id, text] = [arg, []];
    const notify = (e) => text.push(e);
    await app.execute(app.registry.tool(id), files, {}).catch(notify);
    await wait(800);
    const toast = BrowserWindow.getAllWindows().find((w) => w.getSize()[0] === 380);
    console.log(id, 'toast:', JSON.stringify(await toast?.webContents.executeJavaScript('document.body.innerText')), 'errors:', JSON.stringify(text));
    return require('electron').app.exit(0);
  }
  if (what === 'wheel') app.openWheel(arg || 'tools', 'click', files);
  if (what === 'tour') app.showTour();
  if (what === 'settings') app.showSettings(arg);
  if (what === 'options') app.start(arg, files);
  if (what === 'editor') app.start('edit.' + arg, files);
  if (what === 'organizer') app.start('pdf.organize', files);
  if (what === 'float') app.addToFloat(files, true);
  if (what === 'toast') app.start('img.compress', files), await wait(200), BrowserWindow.getAllWindows().find((w) => w.getSize()[0] === 440)?.webContents.executeJavaScript("window.drag.call('run',{kb:'200',format:'same'})");
  await wait(2500);
  const target = what === 'wheel' ? app.wheelWin() : BrowserWindow.getAllWindows().find((w) => w !== app.wheelWin() && w.isVisible() && !/render/.test(w.webContents.getURL()));
  if (what === 'tour' && arg) {
    for (let i = 0; i < Number(arg); i++) await target.webContents.executeJavaScript("document.querySelector('.nav button.primary:last-child')?.parentElement; [...document.querySelectorAll('.nav')].at(-1).querySelector('button.primary').click()");
    await wait(1600);
  }
  if (target) fs.writeFileSync(process.env.DRAG_SHOT, (await target.webContents.capturePage()).toPNG());
  console.log('errors:', JSON.stringify(errors));
  require('electron').app.exit(target ? 0 : 1);
};
