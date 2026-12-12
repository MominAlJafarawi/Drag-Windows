boot().then(async () => {
  const list = el('div.list');
  const footer = el('div');
  const draw = (rows) => {
    list.replaceChildren(...(rows.length ? rows.map((r) => el('div.item', {
      draggable: true, title: r.path,
      ondragstart: (e) => { e.preventDefault(); window.drag.call('floatDrag', r.path); },
      ondblclick: () => window.drag.call('floatOpen', r.path),
    }, icon(r.kind === 'folder' ? 'folder' : ['image', 'video', 'audio'].includes(r.kind) ? r.kind : 'doc'),
    el('div.grow', null, el('div.ellipsis', { dir: 'ltr' }, r.name), el('div.muted', null, el('bdi', { dir: 'ltr' }, r.size))),
    el('button.quiet', { title: T('شيل من القائمة (الملف بيضل)', 'Remove from list (file stays)'), onclick: async () => draw(await window.drag.call('floatRemove', r.path)) }, '✕')))
      : [el('div.empty', null, T('اسحب ملفات لهون', 'Drop files here'))]));
    footer.replaceChildren(...(rows.length ? [
      el('div.row.grip', { draggable: true, ondragstart: (e) => { e.preventDefault(); window.drag.call('floatDrag'); } }, T(`⠿ اسحبهم كلهم (${rows.length})`, `⠿ Drag all (${rows.length})`)),
      el('div.tools', { style: 'margin-top:6px' }, [['convert', 'تحويل', 'Convert'], ['tools', 'أدوات', 'Tools'], ['actions', 'أفعال', 'Actions']]
        .map(([w, ar, en]) => el('button', { onclick: () => window.drag.call('floatTools', w) }, T(ar, en))))] : []));
  };
  document.body.append(list, footer);
  window.drag.on('float', draw);
  document.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; document.body.classList.add('over'); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    document.body.classList.remove('over');
    draw(await window.drag.call('floatAdd', [...e.dataTransfer.files].map((f) => window.drag.pathOf(f))));
  });
  draw(await window.drag.call('floatList'));
});
