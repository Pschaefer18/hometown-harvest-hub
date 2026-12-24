// Map geometry. Positions are in feet with y pointing down the screen. A bed is
// { x, y, length (ft), width (in), angle (degrees) } with x, y at its center; "foot 0"
// is its left end (or top end when it runs up and down the map).
const RAD = Math.PI / 180;
export const round = (n, step = 0.01) => Math.round(Math.round(n / step) * step * 1e4) / 1e4;

// Keeps beds within (-90, 90] so foot 0 and the labels don't flip upside down.
export function normalizeAngle(deg) {
  let a = ((deg % 180) + 180) % 180;
  if (a > 90 + 1e-6) a -= 180;
  return round(a);
}

export function rotatePoint(p, center, deg) {
  const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  const [dx, dy] = [p.x - center.x, p.y - center.y];
  return { x: round(center.x + dx * c - dy * s), y: round(center.y + dx * s + dy * c) };
}

// Map point → { along: feet from foot 0, across: inches from the bed's edge }
export function toBed(bed, p) {
  const [c, s] = [Math.cos(bed.angle * RAD), Math.sin(bed.angle * RAD)];
  const [dx, dy] = [p.x - bed.x, p.y - bed.y];
  return { along: dx * c + dy * s + bed.length / 2, across: (-dx * s + dy * c) * 12 + bed.width / 2 };
}

export function bedCorners(bed) {
  const [l, w] = [bed.length / 2, bed.width / 24];
  return [[-l, -w], [l, -w], [l, w], [-l, w]].map(([dx, dy]) => rotatePoint({ x: bed.x + dx, y: bed.y + dy }, bed, bed.angle));
}

// A bed drawn from one point to another, to the nearest foot.
export function bedBetween(a, b, width) {
  const length = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y)));
  return { x: round((a.x + b.x) / 2), y: round((a.y + b.y) / 2), length, width, angle: normalizeAngle(Math.round(Math.atan2(b.y - a.y, b.x - a.x) / RAD)) };
}

export const centerOf = (points) => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
};

export function boundsOf(points) {
  if (!points.length) return { x: 0, y: 0, w: 200, h: 120 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// The next free name: "A7" → "A8", skipping names in use.
export function nextName(name, taken) {
  const [, stem, digits] = /^(.*?)(\d*)$/.exec(name);
  let n = digits ? Number(digits) : 1;
  let next;
  do next = `${stem}${digits ? "" : " "}${++n}`; while (taken.includes(next));
  return next;
}
