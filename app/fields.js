// One control per tool option; used by the options window and the recipe editor.
function control(field, value, change) {
  const label = T(field.ar, field.en);
  if (field.type === 'toggle') {
    const box = el('input', { type: 'checkbox', checked: value === '1', onchange: () => change(box.checked ? '1' : '0') });
    return el('label.toggle', null, box, el('span', null, label));
  }
  if (field.type === 'choice') {
    const select = el('select', { onchange: () => change(select.value) }, field.options.map(([v, ar, en]) => el('option', { value: v }, T(ar, en || ar))));
    select.value = value;
    return el('label', null, label, select);
  }
  if (field.type === 'file') {
    const input = el('input', { type: 'text', value, readOnly: true });
    const pick = el('button', { type: 'button', onclick: async () => { const f = await window.drag.call('pickFile', true); if (f) { input.value = f; change(f); } } }, T('اختار…', 'Choose…'));
    return el('label', null, label, el('span.file', null, input, pick));
  }
  const input = el('input', { type: 'text', dir: 'auto', value, placeholder: field.placeholder || '', oninput: () => change(input.value) });
  return el('label', null, label + (field.unit ? ` (${field.unit})` : ''), input);
}
