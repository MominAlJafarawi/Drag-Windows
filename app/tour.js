// First-run tour: short big lines, a small film, and real practice with a sample picture.
boot().then(async () => {
  const state = await window.drag.call('state');
  const film = (key) => [
    el('div.film-wheel', null, [0, 60, 120, 180, 240, 300].map((a) => el('i', { style: `left:${95 + 68 * Math.cos((a - 90) * Math.PI / 180)}px;top:${95 + 68 * Math.sin((a - 90) * Math.PI / 180)}px` }))),
    el('div.film-file', null, el('span.film-hand')),
    el('div.film-key', null, el('kbd', null, key)),
  ];
  const practice = (wheel, key, tool) => ({
    wheel, tool,
    stage: () => film(key),
    buttons: () => [
      el('button.primary', { onclick: () => window.drag.call('practice') }, T('افتح صورة التجربة', 'Open the sample picture')),
      el('button', { onclick: () => window.drag.call('practiceClick', wheel) }, T('وريني بدون سحب', 'Show without dragging')),
    ],
  });
  const steps = [
    { title: T('أهلاً بـ Drag 👋', 'Welcome to Drag'), lines: [T('اسحب ملف.', 'Drag a file.'), T('اضغط زر.', 'Press a key.'), T('أفلته على الأداة. خلص.', 'Drop it on a tool. Done.')], stage: () => film('Shift') },
    { title: T('٣ أزرار بس', 'Just 3 keys'), lines: [T('اسحب أولاً، وبعدين اضغط.', 'Start dragging, then press.')],
      stage: () => [el('div.keys', { dir: language === 'ar' ? 'rtl' : 'ltr' }, [['Shift', 'تحويل الصيغة', 'Convert'], ['Ctrl', 'أدوات: ضغط، قص، خلفية', 'Tools'], ['Alt', 'أفعال: Float، zip، نقل', 'Actions']]
        .map(([k, ar, en]) => el('div.row', null, el('kbd', null, k), el('span', null, T(ar, en)))))] },
    { title: T('جرّب: Shift', 'Try: Shift'), lines: [T('١. افتح صورة التجربة.', '1. Open the sample picture.'), T('٢. اسحبها، وبعدين اضغط Shift.', '2. Drag it, then press Shift.'), T('٣. أفلتها على PNG.', '3. Drop it on PNG.')], ...practice('convert', 'Shift') },
    { title: T('جرّب: Ctrl', 'Try: Ctrl'), lines: [T('اسحب الصورة واضغط Ctrl.', 'Drag the picture and press Ctrl.'), T('أفلتها على «شيل الخلفية».', 'Drop it on “Remove BG”.')], ...practice('tools', 'Ctrl') },
    { title: T('جرّب: Alt', 'Try: Alt'), lines: [T('اسحب الصورة واضغط Alt.', 'Drag the picture and press Alt.'), T('أفلتها على «حطهم بـ Float».', 'Drop it on “Add to Float”.'), T('Float = رف مؤقت لملفاتك.', 'Float = a shelf for your files.')], ...practice('actions', 'Alt') },
    { title: T('أنا ساكن هون', 'I live here'), lines: [T('تحت، جنب الساعة.', 'Down by the clock.'), T('كبسة يمين: الإعدادات والجولة.', 'Right-click: settings and tour.'), T('لما ينزل تحديث، بيطلعلك هون.', 'New updates show up here.')],
      stage: () => [el('div.arrow', null, '↘'), el('div.tray', null, el('span.logo', null, el('img', { src: 'assets/tray.png', alt: 'Drag' })), el('span', null, '14:30'))] },
    { title: T('جاهز ✅', 'Ready'), lines: [T('الملف الأصلي ما بيتغيّر أبداً.', 'Your original file never changes.'), T('النتيجة بتنحفظ جنبه.', 'The result is saved next to it.')], stage: () => [finish()] },
  ];
  function finish() {
    const box = el('input', { type: 'checkbox', checked: state.settings.startWithWindows, onchange: () => window.drag.call('setSetting', 'startWithWindows', box.checked) });
    return el('div.keys', { dir: language === 'ar' ? 'rtl' : 'ltr' },
      el('label.row', null, box, el('span', null, T('اشتغل لما يفتح ويندوز', 'Start with Windows'))),
      el('button', { onclick: () => window.drag.call('showSettings', 'naming') }, T('ظبّط أسماء الملفات', 'Set up file names')),
      el('button', { onclick: () => window.drag.call('showSettings', 'recipes') }, T('شوف الوصفات', 'See recipes')));
  }

  let index = 0;
  const done = new Set();
  const status = el('div.done');
  const say = (text) => status.replaceChildren(text ? el('span', null, text) : '');
  function show() {
    const step = steps[index];
    const last = index === steps.length - 1;
    say(done.has(index) ? T('✓ ممتاز! عملتها.', '✓ Great, you did it.') : state.hookError && step.wheel ? T('مراقبة السحب ما اشتغلت. استعمل «وريني بدون سحب».', 'Drag watching failed. Use “Show without dragging”.') : '');
    document.body.replaceChildren(
      el('div.dots', null, steps.map((_, i) => el('i', { className: i <= index ? 'on' : '' }))),
      el('h1', null, step.title),
      el('ul.lines', null, step.lines.map((l) => el('li', null, l))),
      el('div.stage', null, step.stage()),
      step.buttons ? el('div.nav', null, step.buttons()) : '',
      status,
      el('div.nav', null,
        index ? el('button.quiet', { onclick: () => { index--; show(); } }, T('رجوع', 'Back')) : el('button.quiet', { onclick: () => window.drag.call('close') }, T('تخطي الجولة', 'Skip the tour')),
        el('span.grow'),
        el('button.primary', { onclick: () => { if (last) return window.drag.call('close'); index++; show(); } }, last ? T('يلا نبلّش', 'Start') : index === 0 ? T('يلا', 'Go') : T('التالي', 'Next'))));
  }
  window.drag.on('tour', ({ type, value }) => {
    const step = steps[index];
    if (!step.wheel) return;
    if (type === 'wheel' && value === step.wheel) say(T('العجلة طلعت! هلأ أفلت على الأداة.', 'The wheel is up! Drop on a tool.'));
    if (type === 'done') {
      done.add(index);
      say(T('✓ ممتاز! عملتها.', '✓ Great, you did it.'));
      const at = index;
      setTimeout(() => { if (index === at && at < steps.length - 1) { index++; show(); } }, 2200);
    }
  });
  show();
});
