// Crop, redact and annotate. All marks are kept in picture pixels.
boot().then(async ({ mode, name }) => {
  document.title = `Drag · ${name}`;
  const picture = await window.drag.call('editorImage');
  const image = new Image();
  image.src = picture.url;
  await image.decode();
  const canvas = el('canvas', { width: image.width, height: image.height });
  const context = canvas.getContext('2d');
  const unit = Math.max(2, Math.round(Math.max(image.width, image.height) / 500));

  let crop = null;
  let ratio = 0;
  let rects = [];
  let marks = [];
  let tool = 'pen';
  let colour = '#ff3b30';
  let style = 'pixel';
  let selected = -1;
  let drawing = null;

  const box = (a, b, lock) => {
    const x = Math.max(0, Math.min(image.width, b.x));
    let y = Math.max(0, Math.min(image.height, b.y));
    let w = Math.abs(x - a.x);
    let h = Math.abs(y - a.y);
    if (lock) {
      h = w / lock;
      const room = y >= a.y ? image.height - a.y : a.y;
      if (h > room) { h = room; w = h * lock; }
      y = y >= a.y ? a.y + h : a.y - h;
    }
    return { x: Math.round(x >= a.x ? a.x : a.x - w), y: Math.round(Math.min(a.y, y)), w: Math.round(w), h: Math.round(h) };
  };

  function paintMark(c, m) {
    c.strokeStyle = c.fillStyle = m.colour;
    c.lineWidth = unit * 2;
    c.lineCap = c.lineJoin = 'round';
    const [a, b] = [m.points[0], m.points[m.points.length - 1]];
    if (m.tool === 'pen') { c.beginPath(); c.moveTo(a.x, a.y); m.points.forEach((p) => c.lineTo(p.x, p.y)); c.stroke(); }
    if (m.tool === 'box') c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    if (m.tool === 'arrow') {
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const head = unit * 10;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x - Math.cos(angle) * head * 0.6, b.y - Math.sin(angle) * head * 0.6); c.stroke();
      c.beginPath(); c.moveTo(b.x, b.y);
      c.lineTo(b.x - head * Math.cos(angle - 0.45), b.y - head * Math.sin(angle - 0.45));
      c.lineTo(b.x - head * Math.cos(angle + 0.45), b.y - head * Math.sin(angle + 0.45));
      c.fill();
    }
    if (m.tool === 'text') {
      c.font = `700 ${unit * 14}px "Segoe UI", sans-serif`;
      c.direction = /^[^\p{L}]*[֐-ࣿ]/u.test(m.text) ? 'rtl' : 'ltr';
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.lineWidth = unit * 1.5;
      c.strokeStyle = m.colour === '#ffffff' ? '#000' : '#fff';
      c.strokeText(m.text, a.x, a.y);
      c.fillText(m.text, a.x, a.y);
    }
  }
  function paint() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    if (mode === 'crop' && crop) {
      context.fillStyle = 'rgba(0,0,0,.55)';
      context.beginPath();
      context.rect(0, 0, canvas.width, canvas.height);
      context.rect(crop.x, crop.y, crop.w, crop.h);
      context.fill('evenodd');
      context.strokeStyle = '#5ED3A3';
      context.lineWidth = unit;
      context.strokeRect(crop.x, crop.y, crop.w, crop.h);
    }
    if (mode === 'redact') rects.forEach((r, i) => {
      context.fillStyle = 'rgba(10,10,10,.78)';
      context.fillRect(r.x, r.y, r.w, r.h);
      context.strokeStyle = i === selected ? '#5ED3A3' : '#ffffff';
      context.lineWidth = unit;
      context.strokeRect(r.x, r.y, r.w, r.h);
    });
    if (mode === 'annotate') [...marks, ...(drawing?.mark ? [drawing.mark] : [])].forEach((m) => paintMark(context, m));
  }

  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * image.width) / r.width, y: ((e.clientY - r.top) * image.height) / r.height };
  };
  let typing = null;
  canvas.onpointerdown = (e) => {
    const p = point(e);
    if (mode === 'annotate' && tool === 'text') { typing = p; textInput.hidden = false; textInput.value = ''; setTimeout(() => textInput.focus()); return; }
    canvas.setPointerCapture(e.pointerId);
    if (mode === 'redact') {
      selected = rects.findIndex((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
      if (selected >= 0) { paint(); return; }
    }
    drawing = { start: p, mark: mode === 'annotate' ? { tool, colour, points: [p, p] } : null };
    paint();
  };
  canvas.onpointermove = (e) => {
    if (!drawing) return;
    const p = point(e);
    if (mode === 'crop') crop = box(drawing.start, p, ratio);
    else if (mode === 'redact') drawing.rect = box(drawing.start, p);
    else if (tool === 'pen') drawing.mark.points.push(p);
    else drawing.mark.points[1] = p;
    paint();
    if (mode === 'redact') { context.strokeStyle = '#5ED3A3'; context.lineWidth = unit; context.strokeRect(drawing.rect.x, drawing.rect.y, drawing.rect.w, drawing.rect.h); }
    if (mode === 'crop') info.textContent = `${crop.w} × ${crop.h} px`;
  };
  canvas.onpointerup = () => {
    if (!drawing) return;
    if (mode === 'redact' && drawing.rect?.w > unit * 2 && drawing.rect.h > unit * 2) rects.push(drawing.rect);
    if (mode === 'annotate' && Math.hypot(drawing.mark.points.at(-1).x - drawing.start.x, drawing.mark.points.at(-1).y - drawing.start.y) > unit) marks.push(drawing.mark);
    drawing = null;
    paint();
  };

  const info = el('span.muted', { dir: 'ltr' }, `${image.width} × ${image.height} px`);
  const problem = el('span.error');
  const textInput = el('input', { type: 'text', hidden: true, placeholder: T('اكتب واضغط Enter', 'Type, then Enter'), style: 'width:220px', dir: 'auto' });
  textInput.onkeydown = (e) => {
    if (e.key === 'Enter' && textInput.value.trim()) marks.push({ tool: 'text', colour, text: textInput.value.trim(), points: [typing] });
    if (e.key === 'Enter' || e.key === 'Escape') { textInput.hidden = true; paint(); e.stopPropagation(); }
  };

  async function save() {
    const job = {};
    if (mode === 'crop') {
      if (!crop || crop.w < 4 || crop.h < 4) return (problem.textContent = T('اسحب لتحدد منطقة القص.', 'Drag to choose the area.'));
      job.rect = crop;
    } else if (mode === 'redact') {
      if (!rects.length) return (problem.textContent = T('ما حددت أي جزء.', 'Nothing is selected.'));
      job.rects = rects;
      job.style = style;
    } else {
      if (!marks.length) return (problem.textContent = T('ما رسمت شي.', 'Nothing was drawn.'));
      const overlay = el('canvas', { width: image.width, height: image.height });
      marks.forEach((m) => paintMark(overlay.getContext('2d'), m));
      job.overlay = overlay.toDataURL('image/png');
    }
    saveButton.disabled = true;
    const error = await window.drag.call('editorSave', job);
    if (error) { problem.textContent = error; saveButton.disabled = false; }
  }

  const find = (what, ar, en) => el('button', { onclick: async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    const found = await window.drag.call('editorFind', what);
    button.disabled = false;
    rects.push(...found);
    problem.textContent = found.length ? '' : T('ما لقيت شي.', 'Nothing found.');
    paint();
  } }, T(ar, en));

  const toolbar = [];
  if (mode === 'crop') {
    const select = el('select', { onchange: () => { ratio = Number(select.value); if (ratio) { const w = Math.min(image.width, image.height * ratio); crop = { w: Math.round(w), h: Math.round(w / ratio), x: Math.round((image.width - w) / 2), y: Math.round((image.height - w / ratio) / 2) }; } paint(); } },
      [['0', T('حر', 'Free')], [1, '1:1'], [0.8, '4:5'], [9 / 16, '9:16'], [16 / 9, '16:9'], [1.5, '3:2']].map(([v, l]) => el('option', { value: v }, l)));
    toolbar.push(select, info);
  }
  if (mode === 'redact') {
    const select = el('select', { onchange: () => { style = select.value; } }, [['pixel', T('مربعات', 'Pixels')], ['blur', T('تغبيش', 'Blur')], ['black', T('أسود', 'Black')]].map(([v, l]) => el('option', { value: v }, l)));
    toolbar.push(select, find('faces', 'لاقي الوجوه', 'Find faces'), find('text', 'لاقي النصوص', 'Find text'),
      el('button', { onclick: () => { if (selected >= 0) rects.splice(selected, 1); selected = -1; paint(); } }, T('امسح المحدد', 'Delete selected')));
  }
  if (mode === 'annotate') {
    const toolButtons = [['pen', 'قلم', 'Pen'], ['arrow', 'سهم', 'Arrow'], ['box', 'مربع', 'Box'], ['text', 'كتابة', 'Text']]
      .map(([id, ar, en]) => el('button', { className: id === tool ? 'on' : '', onclick: (e) => { tool = id; toolButtons.forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, T(ar, en)));
    const colours = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#000000', '#ffffff']
      .map((c) => el('button.color', { className: c === colour ? 'color on' : 'color', style: `background:${c}`, title: c, onclick: (e) => { colour = c; colours.forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }));
    toolbar.push(...toolButtons, ...colours, el('button', { onclick: () => { marks.pop(); paint(); } }, T('تراجع', 'Undo')), el('button', { onclick: () => { marks = []; paint(); } }, T('امسح الكل', 'Clear')), textInput);
  }
  const saveButton = el('button.primary', { onclick: save }, T('احفظ نسخة', 'Save copy'));
  const hints = { crop: T('اسحب فوق الصورة لتحدد منطقة القص.', 'Drag over the picture to choose the area.'),
    redact: T('اسحب فوق أي جزء لتخبّيه. اضغط على مربع وبعدين Delete لتمسحه.', 'Drag to hide a part. Click a box, then Delete to remove it.'),
    annotate: T('اختار أداة وارسم.', 'Choose a tool and draw.') };
  document.body.append(el('header', null, toolbar, el('span.grow'), problem, el('button', { onclick: () => window.drag.call('close') }, T('إلغاء', 'Cancel')), saveButton),
    el('div.area', null, canvas), el('div.hint', null, hints[mode]));
  document.addEventListener('keydown', (e) => {
    if (e.target === textInput) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && mode === 'redact' && selected >= 0) { rects.splice(selected, 1); selected = -1; paint(); }
    if (e.ctrlKey && e.key === 'z') { (mode === 'redact' ? rects : marks).pop(); paint(); }
  });
  paint();
});
