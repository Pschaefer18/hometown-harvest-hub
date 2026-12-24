// Units used by outlets and crops, and conversion between them.
const ALIASES = {
  lb: ["lb", "lbs", "pound", "pounds", "#"],
  oz: ["oz", "ounce", "ounces"],
  kg: ["kg", "kilo", "kilos", "kilogram", "kilograms"],
  bunch: ["bunch", "bunches", "bu", "bn"],
  head: ["head", "heads", "hd"],
  each: ["each", "ea", "piece", "pieces", "count", "ct", "unit", "units"],
  pint: ["pint", "pints", "pt", "pts"],
  quart: ["quart", "quarts", "qt", "qts"],
  stem: ["stem", "stems"],
  bouquet: ["bouquet", "bouquets"],
  bag: ["bag", "bags"],
  case: ["case", "cases"],
  flat: ["flat", "flats"],
};
const LOOKUP = new Map(Object.entries(ALIASES).flatMap(([unit, names]) => names.map((n) => [n, unit])));
const POUNDS = { lb: 1, oz: 1 / 16, kg: 2.2046226218 };

export const UNITS = Object.keys(ALIASES);

// "Lbs." → "lb". Unknown units are kept (lowercased) rather than guessed at.
export function normalizeUnit(raw) {
  const s = String(raw ?? "").trim().toLowerCase().replace(/\.$/, "");
  return LOOKUP.get(s) || s;
}

export const isWeight = (unit) => !!POUNDS[unit];

// How many of `to` one `from` is worth, or null if it isn't known.
// `conversions` is the crop's own table: { bunch: 0.75 } = 1 bunch is 0.75 crop units.
export function unitFactor(from, to, conversions) {
  if (!from || !to) return null;
  if (from === to) return 1;
  const known = conversions || {};
  if (Number(known[from]) > 0) return Number(known[from]);
  if (!POUNDS[from]) return null;
  if (POUNDS[to]) return POUNDS[from] / POUNDS[to];
  // Knowing lb per bunch also answers oz and kg.
  const other = Object.keys(known).find((u) => POUNDS[u] && Number(known[u]) > 0);
  return other ? (POUNDS[from] / POUNDS[other]) * Number(known[other]) : null;
}

// People weigh bunches; nobody counts bunches per pound. So between a weight and a
// count the question is always "1 bunch = ? lb", whichever one the crop is planned in.
export function conversionQuestion(unit, cropUnit) {
  const flip = isWeight(unit) && !isWeight(cropUnit);
  return flip ? { one: cropUnit, other: unit, flip } : { one: unit, other: cropUnit, flip };
}
const flipped = (n, flip) => (n > 0 ? (flip ? 1 / n : n) : null);
// The stored conversion as the answer to that question, and back again.
export const conversionAnswer = (item, unit) => {
  const n = flipped(Number(item.conversions?.[unit]), conversionQuestion(unit, item.unit).flip);
  return n == null ? null : Math.round(n * 1e4) / 1e4;
};
export function withConversion(item, unit, answer) {
  const next = { ...item.conversions };
  const n = flipped(answer, conversionQuestion(unit, item.unit).flip);
  if (n) next[unit] = n;
  else delete next[unit];
  return next;
}

// How many `to` one of the item's current units is worth, or null.
export function factorTo(item, to) {
  const back = unitFactor(to, item.unit, item.conversions);
  return back ? 1 / back : null;
}

// Switches a crop or preset to another unit, carrying its yield and conversions
// along: 3 bunches a foot at 0.75 lb a bunch becomes 2.25 lb a foot.
export function changeUnit(item, to, factor) {
  if (!factor) return { unit: to };
  const scale = (n) => Math.round(n * factor * 1e6) / 1e6;
  const conversions = {};
  for (const [u, n] of Object.entries(item.conversions || {})) if (u !== to && Number(n) > 0) conversions[u] = Number(n) * factor;
  if (item.unit && !(isWeight(item.unit) && isWeight(to))) conversions[item.unit] = factor;
  return { unit: to, conversions, yieldPerBedFoot: item.yieldPerBedFoot > 0 ? scale(item.yieldPerBedFoot) : item.yieldPerBedFoot ?? null };
}
