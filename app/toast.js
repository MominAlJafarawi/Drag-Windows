boot().then(({ title, busy, error, note, names = [] }) => {
  const header = el('div.row', null, el('h1.grow.ellipsis', null, title), el('button.quiet', { onclick: () => window.drag.call('close') }, '✕'));
  if (busy) return document.body.append(header, el('div.muted', null, T('عم يشتغل…', 'Working…')), el('div.bar', null, el('i')));
  document.body.append(...[header,
    error ? el('div.error', null, error) : null,
    el('div.files', null, names.slice(0, 3).map((n, i) => el('div.ellipsis', { dir: 'ltr', onclick: () => window.drag.call('reveal', i) }, n)),
      names.length > 3 ? el('div.muted', null, T(`و ${names.length - 3} كمان`, `and ${names.length - 3} more`)) : null),
    note ? el('div.note', null, note) : null,
    names.length ? el('div.actions', null, el('button.primary', { onclick: () => window.drag.call('reveal', 0) }, T('ورّيني', 'Show')),
      el('button', { onclick: () => window.drag.call('toFloat') }, T('حطهم بـ Float', 'Add to Float'))) : null].filter(Boolean));
});
