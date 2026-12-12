boot().then(({ tool }) => {
  const values = { ...tool.values };
  const form = el('form', { onsubmit: (e) => { e.preventDefault(); window.drag.call('run', values); } },
    tool.fields.map((f) => control(f, values[f.key], (v) => { values[f.key] = v; })),
    el('button', { type: 'submit', hidden: true }));
  document.body.append(
    el('header', null, el('h1', null, tool.title), el('div.muted.ellipsis', null, tool.files.join('، '))),
    form,
    el('div.actions', null, el('button', { onclick: () => window.drag.call('close') }, T('إلغاء', 'Cancel')),
      el('button.primary', { onclick: () => form.requestSubmit() }, T('نفّذ', 'Run'))));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.drag.call('close'); });
});
