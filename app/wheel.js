// The ring of tools. Works as a drop target while dragging, or by clicking.
let state = null;
let hot = null;
const disc = el('div', { id: 'disc' });
const hotName = el('b');
const wheelName = el('small');

const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
const petalAt = (e) => e.target.closest?.('.petal') || null;
function highlight(petal) {
  if (petal === hot) return;
  hot?.classList.remove('hot');
  hot = petal;
  hot?.classList.add('hot');
  hotName.textContent = hot ? hot.dataset.title : '';
}

function draw(tools) {
  const count = Math.max(tools.length, 1);
  const size = count > 14 ? 68 : count > 10 ? 74 : 82;
  const radius = Math.max(120, Math.min(280 - size / 2 - 8, (count * (size + 5)) / (2 * Math.PI)));
  const outer = 2 * radius + size + 20;
  disc.style.width = disc.style.height = outer + 'px';
  const petals = tools.map((t, i) => {
    const angle = (i / count) * 2 * Math.PI - Math.PI / 2;
    const petal = el('div.petal', null, icon(t.icon), el('span', null, t.title));
    petal.dataset.id = t.id;
    petal.dataset.title = t.title;
    Object.assign(petal.style, { width: size + 'px', height: size + 'px', left: outer / 2 + radius * Math.cos(angle) - size / 2 + 'px', top: outer / 2 + radius * Math.sin(angle) - size / 2 + 'px', fontSize: size < 72 ? '10px' : '11.5px' });
    petal.onclick = () => window.drag.call('wheelPick', petal.dataset.id);
    return petal;
  });
  hot = null;
  hotName.textContent = tools.length ? '' : T('ما في أداة لهالملف', 'No tool for this file');
  disc.replaceChildren(...petals, el('div', { id: 'centre' }, wheelName, hotName));
}

window.drag.on('wheel', (data) => {
  if (!data) { state = null; disc.classList.remove('on'); disc.replaceChildren(); return; }
  state = data;
  asked = false;
  language = data.rtl ? 'ar' : 'en';
  document.documentElement.dir = data.rtl ? 'rtl' : 'ltr';
  wheelName.textContent = data.title;
  draw(data.tools);
  requestAnimationFrame(() => disc.classList.add('on'));
});

let asked = false;
document.addEventListener('dragenter', async (e) => {
  stop(e);
  if (asked || state?.mode !== 'drag') return;
  asked = true;
  const types = [...e.dataTransfer.items].filter((i) => i.kind === 'file').map((i) => i.type);
  const tools = await window.drag.call('wheelEnter', types);
  if (tools) draw(tools);
});
// Always "copy": Explorer must never treat the drop as a move and delete the original.
document.addEventListener('dragover', (e) => { stop(e); e.dataTransfer.dropEffect = 'copy'; highlight(petalAt(e)); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) { highlight(null); asked = false; } });
document.addEventListener('drop', (e) => {
  stop(e);
  e.dataTransfer.dropEffect = 'copy';
  asked = false;
  const petal = petalAt(e);
  if (!petal) return window.drag.call('wheelClose');
  window.drag.call('wheelPick', petal.dataset.id, [...e.dataTransfer.files].map((f) => window.drag.pathOf(f)));
});
document.addEventListener('pointerover', (e) => highlight(petalAt(e)));
document.addEventListener('click', (e) => { if (!petalAt(e) && state?.mode === 'click') window.drag.call('wheelClose'); });
document.body.append(disc);
