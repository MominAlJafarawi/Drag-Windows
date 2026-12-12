// Everything a window may ask the app to do.
const fs = require('fs');
const path = require('path');

module.exports = (app) => {
  const { settings, registry, recipes, paths, naming, contexts, dialog, shell, nativeImage } = app;
  const { BrowserWindow } = require('electron');
  const windowOf = (e) => BrowserWindow.fromWebContents(e.sender);
  const contextOf = (e) => contexts.get(e.sender.id) || {};
  const existing = (files) => (files || []).filter((f) => typeof f === 'string' && f && fs.existsSync(f));

  return {
    context: (e) => ({ ...contextOf(e), language: settings.get('language'), platform: process.platform }),
    close: (e) => windowOf(e)?.close(),
    pickFile: async (e, images) => {
      const r = await dialog.showOpenDialog(windowOf(e), { properties: ['openFile'], filters: images ? [{ name: 'Images', extensions: ['png', 'svg', 'jpg', 'webp'] }] : [] });
      return r.canceled ? '' : r.filePaths[0];
    },
    pickFolder: async (e) => {
      const r = await dialog.showOpenDialog(windowOf(e), { properties: ['openDirectory', 'createDirectory'] });
      return r.canceled ? '' : r.filePaths[0];
    },

    // wheel
    wheelEnter: (_e, types) => {
      const state = app.getWheel();
      if (!state || state.mode !== 'drag') return null;
      // Text or a link being dragged carries no file.
      if (!types.length) return app.closeWheel();
      state.entered = true;
      state.files = types.map(app.standIn);
      return app.wheelTools(state.wheel, state.files);
    },
    wheelPick: (_e, toolId, dropped) => {
      const state = app.getWheel();
      if (!state) return;
      const files = existing(state.mode === 'click' ? state.files : dropped);
      app.closeWheel();
      if (files.length) app.start(toolId, files);
    },
    wheelClose: () => app.closeWheel(),

    // options
    run: (e, values) => {
      const { tool, paths: files } = contextOf(e);
      const found = registry.tool(tool.id);
      settings.set({ lastOptions: { ...settings.get('lastOptions'), [tool.id]: values } });
      windowOf(e).close();
      app.execute(found, files, values);
    },

    // toast
    reveal: (e, index = 0) => { const f = contextOf(e).files?.[index]; if (f) shell.showItemInFolder(f); },
    toFloat: (e) => { app.addToFloat(contextOf(e).files || []); windowOf(e).close(); },

    // float
    floatList: (e) => app.floatRows(contextOf(e).files || []),
    floatAdd: (e, files) => {
      const c = contextOf(e);
      c.files = [...new Set([...c.files, ...existing(files)])];
      return app.floatRows(c.files);
    },
    floatRemove: (e, file) => {
      const c = contextOf(e);
      c.files = file ? c.files.filter((f) => f !== file) : [];
      return app.floatRows(c.files);
    },
    floatDrag: (e, file) => {
      const files = existing(file ? [file] : contextOf(e).files);
      if (files.length) e.sender.startDrag({ file: files[0], files, icon: nativeImage.createFromPath(app.icon()) });
    },
    floatOpen: (e, file) => { if ((contextOf(e).files || []).includes(file)) shell.openPath(file); },
    floatTools: (e, wheel) => { const files = existing(contextOf(e).files); if (files.length) app.openWheel(wheel, 'click', files); },

    // editor
    editorImage: async (e) => {
      const { file } = contextOf(e);
      const { open } = require('./tools/images').lib;
      const { data, info } = await (await open(file)).png().toBuffer({ resolveWithObject: true });
      return { url: 'data:image/png;base64,' + data.toString('base64'), width: info.width, height: info.height };
    },
    editorFind: async (e, what) => {
      const vision = require('./tools/vision').lib;
      const { file } = contextOf(e);
      return what === 'faces' ? vision.faceBoxes(file) : vision.textBoxes(file);
    },
    editorSave: async (e, job) => {
      const { file, mode } = contextOf(e);
      const images = require('./tools/images').lib;
      const ext = images.sameExt(file);
      const tags = { crop: 'crop', redact: 'anonym', annotate: 'notiert' };
      try {
        let picture;
        if (mode === 'redact') picture = await require('./tools/vision').lib.redact(file, job.rects, job.style);
        else {
          const base = await (await images.open(file)).png().toBuffer();
          const sharp = require('sharp');
          picture = mode === 'crop'
            ? sharp(base).extract({ left: job.rect.x, top: job.rect.y, width: job.rect.w, height: job.rect.h })
            : sharp(base).composite([{ input: Buffer.from(job.overlay.split(',')[1], 'base64') }]);
        }
        const dest = naming.output(file, ext, { tag: tags[mode] });
        await images.encoder(picture, ext, 92).toFile(dest);
        windowOf(e).close();
        app.report(settings.T('محرر الصور', 'Image editor'), { files: [dest] });
        return null;
      } catch (error) {
        return error.message;
      }
    },

    // PDF organiser
    pages: async (e) => {
      const { file } = contextOf(e);
      const images = await require('./render').pdfImages(file, 40, 'jpg', null, 300);
      return images.map((b) => 'data:image/jpeg;base64,' + b.toString('base64'));
    },
    savePages: async (e, pages) => {
      try {
        const dest = await require('./tools/pdf').lib.organise(contextOf(e).file, pages);
        windowOf(e).close();
        app.report(settings.T('رتّب الصفحات', 'Organize pages'), { files: [dest] });
        return null;
      } catch (error) {
        return error.message;
      }
    },

    // settings
    state: () => ({
      settings: settings.load(),
      recipes: recipes.load(),
      tools: recipes.stepTools().map((t) => ({ id: t.id, ar: t.ar, en: t.en, fields: t.fields || [] })),
      model: paths.whisperModel(),
      hookError: app.hookError(),
      version: app.app.getVersion(),
      update: app.updates(),
    }),
    setSetting: (_e, key, value) => {
      const allowed = ['language', 'sound', 'reveal', 'startWithWindows', 'namingMode', 'defaultEntity', 'outputPlace', 'autoUpdate'];
      if (!allowed.includes(key)) return;
      settings.set({ [key]: value });
      app.applyLogin();
      app.refreshMenu();
    },
    saveRecipes: (_e, list) => { if (Array.isArray(list)) recipes.save(list); },
    checkUpdate: () => app.checkUpdate(true),
    installUpdate: () => app.installUpdate(),
    showTour: () => app.showTour(),
    showSettings: (_e, tab) => app.showSettings(tab),

    // tour
    practice: async () => {
      const { dir, sample } = await app.practiceFolder();
      shell.showItemInFolder(sample);
      return dir;
    },
    practiceClick: async (_e, wheel) => {
      const { sample } = await app.practiceFolder();
      app.openWheel(wheel, 'click', [sample]);
    },
  };
};
