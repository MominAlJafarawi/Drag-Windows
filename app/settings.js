boot().then(async (context) => {
  let data = await window.drag.call('state');
  let tab = context.tab || 'general';
  let current = 0;
  const open = new Set();
  const nav = el('nav');
  const main = el('main');
  const set = async (key, value) => { await window.drag.call('setSetting', key, value); data = await window.drag.call('state'); if (key === 'language') { await boot(); draw(); } };
  const toggle = (key, text) => { const box = el('input', { type: 'checkbox', checked: data.settings[key], onchange: () => set(key, box.checked) }); return el('label.toggle', null, box, el('span', null, text)); };
  const choice = (key, text, options) => { const s = el('select', { onchange: () => set(key, s.value).then(draw) }, options.map(([v, l]) => el('option', { value: v }, l))); s.value = data.settings[key]; return el('label', null, text, s); };

  function updateTab() {
    const u = data.update;
    const downloading = u.status === 'downloading';
    return [
      u.release ? el('h2.big', null, T(`✨ في تحديث جديد ${u.release.version}`, `✨ Update ${u.release.version} is ready`))
        : el('h2.big', null, u.status === 'latest' ? T('معك آخر نسخة ✓', 'You have the latest version ✓') : T('نسختك ' + data.version, 'Your version ' + data.version)),
      u.release?.notes ? el('div.notes', { dir: 'auto' }, u.release.notes) : null,
      u.release ? el('button.primary', { disabled: downloading, onclick: () => window.drag.call('installUpdate') },
        downloading ? T(`عم ينزل… ${u.percent}%`, `Downloading… ${u.percent}%`) : T('نزّل وثبّت', 'Download and install')) : null,
      u.release ? el('div.muted', null, T('بيسكر Drag وبيفتح المثبّت. إعداداتك بتضل.', 'Drag closes and the installer opens. Your settings stay.')) : null,
      u.error ? el('div.error', null, u.error) : null,
      el('button', { disabled: u.status === 'checking' || downloading, onclick: () => window.drag.call('checkUpdate') }, u.status === 'checking' ? T('عم يفحص…', 'Checking…') : T('افحص هلأ', 'Check now')),
      toggle('autoUpdate', T('افحص التحديثات لحالك', 'Check automatically')),
    ];
  }

  const tabs = {
    general: ['عام', 'General', () => [
      choice('language', 'Language / اللغة', [['ar', 'العربية'], ['en', 'English']]),
      toggle('startWithWindows', T('اشتغل لما يفتح ويندوز', 'Start with Windows')),
      toggle('sound', T('صوت لما تخلص العملية', 'Sound when done')),
      toggle('reveal', T('افتح المجلد على النتيجة', 'Open the folder on the result')),
      el('h2', null, T('الأزرار', 'Keys')),
      el('div.muted', null, T('اسحب الملف وبعدين اضغط: Shift تحويل · Ctrl أدوات · Alt أفعال', 'Drag, then press: Shift convert · Ctrl tools · Alt actions')),
      data.hookError ? el('div.error', null, T('مراقبة السحب ما اشتغلت: ', 'Drag watching failed: ') + data.hookError) : null,
      el('button', { onclick: () => window.drag.call('showTour') }, T('أعد الجولة التعريفية', 'Show the tour again')),
      el('h2', null, T('الحالة', 'Status')),
      el('div.status', null, T('موديل ترجمة الريلز: ', 'Caption model: '), data.model ? el('b', null, T('موجود ✓', 'found ✓')) : el('span.error', null, T('مش موجود. حط ملف ggml-….bin بمجلد التنزيلات.', 'Missing. Put the ggml-….bin file in Downloads.'))),
      el('div.muted', null, 'Drag ' + data.version),
    ]],
    naming: ['التسمية والحفظ', 'Names', () => {
      const entity = el('input', { type: 'text', value: data.settings.defaultEntity, placeholder: T('مثلاً PVPro', 'e.g. PVPro'), onchange: () => set('defaultEntity', entity.value) });
      return [
        choice('namingMode', T('طريقة التسمية', 'Naming'), [['guide', T('حسب الدليل: التاريخ_الجهة_الموضوع_v01', 'Guide: date_entity_topic_v01')], ['simple', T('بسيطة: الاسم-الأداة', 'Simple: name-tag')]]),
        el('label', null, T('الجهة الافتراضية (الشركة)', 'Default entity (company)'), entity),
        choice('outputPlace', T('وين تنحفظ النتائج', 'Save results'), [['beside', T('جنب الملف الأصلي', 'Next to the original')], ['desktop', T('على سطح المكتب', 'On the desktop')]]),
        el('div.muted', null, T('ما في ملف بينكتب فوق ملف: لو الاسم مأخوذ بيصير v02.', 'Nothing is overwritten: a taken name becomes v02.')),
      ];
    }],
    recipes: ['الوصفات', 'Recipes', recipesTab],
    update: ['التحديثات', 'Updates', updateTab],
  };

  const save = () => window.drag.call('saveRecipes', data.recipes);
  const commit = () => { save(); draw(); };
  function recipesTab() {
    current = Math.min(current, data.recipes.length - 1);
    const recipe = data.recipes[current];
    const names = el('div.names', null,
      data.recipes.map((r, i) => el('button', { className: i === current ? 'on' : '', onclick: () => { current = i; open.clear(); draw(); } }, r.name)),
      el('button.primary', { onclick: () => { data.recipes.push({ id: crypto.randomUUID(), name: T('وصفة جديدة', 'New recipe'), folder: '', steps: [] }); current = data.recipes.length - 1; commit(); } }, T('+ وصفة', '+ Recipe')));
    if (!recipe) return [el('div.split', null, names, el('div.muted', null, T('الوصفة = كذا خطوة بسحبة وحدة.', 'A recipe runs several steps in one drop.')))];
    const name = el('input', { type: 'text', value: recipe.name, onchange: () => { recipe.name = name.value.trim() || recipe.name; commit(); } });
    const move = (i, by) => { const [s] = recipe.steps.splice(i, 1); recipe.steps.splice(i + by, 0, s); open.clear(); commit(); };
    const steps = recipe.steps.map((step, i) => {
      const tool = data.tools.find((t) => t.id === step.tool);
      return el('div.step', null,
        el('div.row', null, el('b.grow', null, `${i + 1}. ${tool ? T(tool.ar, tool.en) : step.tool}`),
          tool?.fields.length ? el('button', { onclick: () => { open.has(i) ? open.delete(i) : open.add(i); draw(); } }, T('خيارات', 'Options')) : null,
          el('button', { disabled: i === 0, title: T('لفوق', 'Up'), onclick: () => move(i, -1) }, '↑'),
          el('button', { disabled: i === recipe.steps.length - 1, title: T('لتحت', 'Down'), onclick: () => move(i, 1) }, '↓'),
          el('button', { title: T('شيل الخطوة', 'Remove step'), onclick: () => { recipe.steps.splice(i, 1); open.clear(); commit(); } }, '✕')),
        open.has(i) ? tool.fields.map((f) => control(f, step.options[f.key] ?? f.def, (v) => { step.options[f.key] = v; save(); })) : null);
    });
    const add = el('select', { onchange: () => { if (add.value) { recipe.steps.push({ tool: add.value, options: {} }); commit(); } } },
      el('option', { value: '' }, T('+ زيد خطوة…', '+ Add a step…')), data.tools.map((t) => el('option', { value: t.id }, T(t.ar, t.en))));
    let armed = false;
    const remove = el('button.quiet', { onclick: () => { if (!armed) { armed = true; remove.textContent = T('متأكد؟ اضغط كمان مرة', 'Sure? Click again'); return; } data.recipes.splice(current, 1); commit(); } }, T('امسح الوصفة', 'Delete recipe'));
    return [el('div.split', null, names, el('div.detail', null,
      el('label', null, T('اسم الوصفة', 'Recipe name'), name),
      el('div.row', null, el('span.grow.ellipsis', null, T('تنحفظ: ', 'Saved to: ') + (recipe.folder || T('جنب الملف الأصلي', 'next to the original'))),
        el('button', { onclick: async () => { const f = await window.drag.call('pickFolder'); if (f) { recipe.folder = f; commit(); } } }, T('مجلد…', 'Folder…')),
        recipe.folder ? el('button', { onclick: () => { recipe.folder = ''; commit(); } }, '✕') : null),
      steps, add, remove))];
  }

  function draw() {
    nav.replaceChildren(...Object.entries(tabs).map(([key, [ar, en]]) => el('button', { className: key === tab ? 'on' : '', onclick: () => { tab = key; draw(); } }, T(ar, en), key === 'update' && data.update.release ? ' ●' : '')));
    const scroll = main.scrollTop;
    main.replaceChildren(...tabs[tab][2]().filter(Boolean));
    main.scrollTop = scroll;
  }
  window.drag.on('update', (u) => { data.update = u; draw(); });
  window.drag.on('tab', (key) => { tab = key; draw(); });
  document.body.append(nav, main);
  draw();
});
