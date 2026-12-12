boot().then(async ({ name }) => {
  document.title = `Drag · ${name}`;
  document.body.append(el('div.hint', { style: 'margin:auto' }, T('عم يفتح الصفحات…', 'Loading pages…')));
  const images = await window.drag.call('pages');
  let pages = images.map((src, index) => ({ index, rotation: 0, src }));
  const selected = new Set();
  let moving = null;
  const count = el('b');
  const problem = el('span.error');
  const grid = el('div.pages');
  const rotate = el('button', { onclick: () => { selected.forEach((p) => { p.rotation = (p.rotation + 90) % 360; }); draw(); } }, T('دوّر ↻', 'Rotate ↻'));
  const remove = el('button', { onclick: () => { pages = pages.filter((p) => !selected.has(p)); selected.clear(); draw(); } }, T('شيل المحدد', 'Remove selected'));
  const save = el('button.primary', { onclick: async () => {
    save.disabled = true;
    const error = await window.drag.call('savePages', pages.map(({ index, rotation }) => ({ index, rotation })));
    if (error) { problem.textContent = error; save.disabled = false; }
  } }, T('احفظ نسخة', 'Save copy'));

  function draw() {
    count.textContent = T(`${pages.length} صفحة`, `${pages.length} pages`);
    rotate.disabled = remove.disabled = !selected.size;
    grid.replaceChildren(...pages.map((p, i) => el('div.page', {
      className: 'page' + (selected.has(p) ? ' on' : ''), draggable: true,
      onclick: (e) => { if (!e.ctrlKey) { const only = selected.has(p) && selected.size === 1; selected.clear(); if (!only) selected.add(p); } else selected.has(p) ? selected.delete(p) : selected.add(p); draw(); },
      ondragstart: (e) => { moving = p; e.dataTransfer.effectAllowed = 'move'; e.currentTarget.classList.add('moving'); },
      ondragover: (e) => e.preventDefault(),
      ondrop: (e) => { e.preventDefault(); if (moving && moving !== p) { pages.splice(pages.indexOf(moving), 1); pages.splice(i, 0, moving); } moving = null; draw(); },
      ondragend: () => { moving = null; draw(); },
    }, el('div.frame', null, el('img', { src: p.src, draggable: false, style: `transform:rotate(${p.rotation}deg) scale(${p.rotation % 180 ? 0.72 : 1})` })), String(i + 1))));
  }
  document.body.replaceChildren(
    el('header', null, count, el('span.grow'), problem, rotate, remove, el('button', { onclick: () => window.drag.call('close') }, T('إلغاء', 'Cancel')), save),
    el('div.hint', null, T('اضغط صفحة لتحددها (Ctrl لأكثر من وحدة). اسحب صفحة فوق ثانية لتغيّر مكانها.', 'Click to select (Ctrl for more). Drag a page onto another to move it.')),
    grid);
  draw();
});
