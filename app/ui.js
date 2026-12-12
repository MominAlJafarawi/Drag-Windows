// Small helpers shared by every window: elements, icons, language.
const icons = {
  image: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15 9.5h.01',
  video: 'M3 6h12v12H3z M15 10l6-3v10l-6-3',
  audio: 'M9 18V5l11-2v13 M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3z M20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
  doc: 'M6 3h9l4 4v14H6z M15 3v4h4 M9 13h6 M9 17h6',
  text: 'M5 6V4h14v2 M12 4v16 M9 20h6',
  swap: 'M4 8h15l-4-4 M20 16H5l4 4',
  app: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M9 9h6v6H9z',
  compress: 'M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5',
  resize: 'M14 4h6v6 M20 4l-6 6 M10 20H4v-6 M4 20l6-6',
  frames: 'M4 8h11v12H4z M9 4h11v12',
  nolocation: 'M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.500-6 11-6 11z M4 4l16 16',
  crop: 'M7 3v14h14 M3 7h14v14',
  eyeoff: 'M3 12s3.5-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6z M4 4l16 16',
  pen: 'M4 20l4-1L19 8l-3-3L5 16z M14 7l3 3',
  grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  seal: 'M12 3l2.500 2.500H18V9l3 3-3 3v3.500h-3.500L12 21l-2.500-2.500H6V15l-3-3 3-3V5.500h3.500z',
  cutout: 'M12 7a3 3 0 1 1-.010 0z M6 20c0-4 2.500-6 6-6s6 2 6 6 M3 7V3h4 M17 3h4v4',
  face: 'M12 3a9 9 0 1 1-.010 0z M9 10h.01 M15 10h.01 M8.500 15c2 1.800 5 1.800 7 0',
  textscan: 'M4 8V4h4 M16 4h4v4 M4 16v4h4 M16 20h4v-4 M8 9h8 M8 12h8 M8 15h5',
  qr: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2v2h-2z M20 14v.01 M18 18h2v2h-2z M14 20h.01',
  captions: 'M3 5h18v14H3z M7 14h4 M13 14h4 M7 10h10',
  burn: 'M3 5h18v14H3z M7 13h10v3H7z',
  scissors: 'M6 9a3 3 0 1 1 3-3 3 3 0 0 1-3 3z M6 21a3 3 0 1 1 3-3 3 3 0 0 1-3 3z M8.500 8L20 19 M8.500 16L20 5',
  gif: 'M3 6h18v12H3z M10 10H7v4h3v-2H9 M13 10v4 M16 14v-4h3 M16 12h2',
  wave: 'M3 12h2 M7 8v8 M11 4v16 M15 7v10 M19 10v4',
  mute: 'M4 9h4l5-4v14l-5-4H4z M17 9l5 6 M22 9l-5 6',
  reel: 'M7 3h10v18H7z M10 9l5 3-5 3z',
  speed: 'M4 18a9 9 0 1 1 16 0 M12 14l4-5',
  split: 'M4 5h6v14H4z M14 5h6v14h-6z',
  bleep: 'M4 9h4l5-4v14l-5-4H4z M17 9a4 4 0 0 1 0 6 M20 6a8 8 0 0 1 0 12',
  headphones: 'M4 17v-5a8 8 0 0 1 16 0v5 M4 14h3v6H4z M17 14h3v6h-3z',
  pages: 'M8 3h11v14H8z M5 7v14h11',
  merge: 'M5 4v5l7 6v5 M19 4v5l-7 6',
  archive: 'M3 5h18v4H3z M5 9v11h14V9 M10 13h4',
  wand: 'M5 19L17 7 M15 5l4 4 M7 3v4 M5 5h4 M19 14v4 M17 16h4',
  zip: 'M6 3h12v18H6z M12 3v2 M12 7v2 M12 11v2 M10.500 15h3v3h-3z',
  unzip: 'M4 8l2-4h12l2 4v12H4z M4 8h16 M12 17v-6 M9 14l3-3 3 3',
  float: 'M4 6h16v13H4z M4 10h16 M12 12v5 M9.500 14.500h5',
  plusfloat: 'M4 6h16v13H4z M4 10h16',
  link: 'M10 14l4-4 M8 12l-3 3a3 3 0 0 0 4 4l3-3 M16 12l3-3a3 3 0 0 0-4-4l-3 3',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  folder: 'M3 6h6l2 3h10v10H3z',
  terminal: 'M3 5h18v14H3z M7 10l3 2-3 2 M13 15h4',
  move: 'M3 6h6l2 3h10v10H3z M9 14h7 M13 11l3 3-3 3',
  copyto: 'M3 6h6l2 3h10v10H3z M12 11v6 M9 14h6',
  trash: 'M5 7h14 M10 4h4 M7 7l1 13h8l1-13',
  check: 'M5 13l4 4L19 7',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'i');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', icons[name] || icons.doc);
  svg.append(p);
  return svg;
}
// el('div.row', {onclick}, child, 'text')
function el(spec, props, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  if (props) for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null) { if (k in node) node[k] = v; else node.setAttribute(k, v); }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
let language = 'ar';
const T = (ar, en) => (language === 'ar' ? ar : en);
async function boot() {
  const context = await window.drag.call('context');
  language = context.language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = language;
  return context;
}
