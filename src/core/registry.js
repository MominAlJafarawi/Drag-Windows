// All tools, lookup by wheel, and running one.
const settings = require('./settings');
const { kindOf } = require('./kinds');

const modules = ['images', 'media', 'subtitles', 'pdf', 'vision', 'office', 'files', 'actions'];
let base = null;
const baseTools = () => base || (base = modules.flatMap((m) => require('../tools/' + m)));
const recipes = () => require('./recipes');
const all = () => [...baseTools(), ...recipes().asTools()];
const tool = (id) => all().find((t) => t.id === id);

const accepts = (t, paths) => t.accepts(paths.map(kindOf), paths);
const toolsFor = (wheel, paths) => all().filter((t) => t.wheel === wheel && accepts(t, paths));

// Field defaults merged with what was used last time.
function defaults(t) {
  const d = Object.fromEntries((t.fields || []).map((f) => [f.key, f.def]));
  const last = settings.get('lastOptions')[t.id] || {};
  for (const k of Object.keys(last)) if (k in d) d[k] = last[k];
  return d;
}

const view = (t) => ({ id: t.id, wheel: t.wheel, title: settings.T(t.ar, t.en), icon: t.icon });

module.exports = { baseTools, all, tool, toolsFor, accepts, defaults, view };
