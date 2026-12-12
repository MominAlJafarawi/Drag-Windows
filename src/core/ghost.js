// The hook cannot tell a file drag from any other drag (Shift-dragging a shape in a design
// program looks the same). A real file drag reaches the wheel as soon as the pointer moves
// over it, so: moved over the wheel and nothing arrived means it was not a file.
const NEAR = 100; // well inside the disc, where its pixels always take the mouse
const MOVED = 30;
const GRACE = 250;

function ghost(centre) {
  let first = null;
  let since = 0;
  return (point, now) => {
    if (Math.hypot(point.x - centre.x, point.y - centre.y) > NEAR) return false;
    first = first || point;
    if (!since && Math.hypot(point.x - first.x, point.y - first.y) > MOVED) since = now;
    return since > 0 && now - since >= GRACE;
  };
}

module.exports = { ghost };
