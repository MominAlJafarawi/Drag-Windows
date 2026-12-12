// Watches the whole screen for "drag, then press Shift / Ctrl / Alt".
const { uIOhook, UiohookKey } = require('uiohook-napi');

const wheelOf = {
  [UiohookKey.Shift]: 'convert', [UiohookKey.ShiftRight]: 'convert',
  [UiohookKey.Ctrl]: 'tools', [UiohookKey.CtrlRight]: 'tools',
  [UiohookKey.Alt]: 'actions', [UiohookKey.AltRight]: 'actions',
};

// handlers: { open(wheel), release(), escape() }
function start(handlers) {
  let from = null;
  let dragging = false;
  const down = new Set();
  uIOhook.on('mousedown', (e) => { if (e.button === 1) { from = { x: e.x, y: e.y }; dragging = false; } });
  uIOhook.on('mousemove', (e) => { if (from && !dragging && Math.hypot(e.x - from.x, e.y - from.y) > 12) dragging = true; });
  uIOhook.on('mouseup', (e) => {
    if (e.button !== 1) return;
    from = null;
    dragging = false;
    handlers.release();
  });
  uIOhook.on('keydown', (e) => {
    if (e.keycode === UiohookKey.Escape) return handlers.escape();
    // Only a fresh press counts: a key already held before the drag is left to Explorer.
    if (down.has(e.keycode)) return;
    down.add(e.keycode);
    if (dragging && wheelOf[e.keycode]) handlers.open(wheelOf[e.keycode]);
  });
  uIOhook.on('keyup', (e) => down.delete(e.keycode));
  uIOhook.start();
}
const stop = () => uIOhook.stop();

module.exports = { start, stop };
