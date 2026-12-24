// Placing crops on beds: how much space, which dates, and how much it yields.
//
// A planting is { cropId, varietyId, season, bedId (null = unplaced), start, length
// (ft), from, to (inches across), seedingDate (nursery start, or null), begins (in
// the ground), harvestStart, ends (bed is free), pattern: { rows, spacing, staggered } }.
import { addDays, isDay } from "./dates";
import { suggestDates, tidy } from "./demand";
import { rotatePoint, round, toBed } from "./geometry";
import { gapsBetween } from "./occupancy";
import { patternOf } from "./spacing";

export const seasonOf = (p) => p.season ?? Number(p.begins.slice(0, 4));

// ── Space ────────────────────────────────────────────────────────────────────
// The only places an edge snaps to, as fractions of the bed.
export const SNAPS = [[0, "Start"], [1 / 4, "¼"], [1 / 3, "⅓"], [1 / 2, "½"], [2 / 3, "⅔"], [3 / 4, "¾"], [1, "End"]];
const MIN_LENGTH = 1;

// Feet along a bed → the nearest snap point if it's within `tolerance` feet.
export function snapEdge(feet, bedLength, tolerance) {
  const at = Math.min(bedLength, Math.max(0, feet));
  const near = SNAPS.map(([f]) => f * bedLength).find((s) => Math.abs(s - at) <= tolerance);
  return round(near ?? at);
}

// "½" when a length is that share of the bed, otherwise "".
export const shareLabel = (length, bedLength) =>
  Math.abs(length - bedLength) < 0.06 ? "Full bed" : SNAPS.slice(1, -1).find(([f]) => Math.abs(length - f * bedLength) < 0.06)?.[1] || "";

// Drags one end to `feet`; the other end stays put.
export function resized(p, bed, edge, feet, tolerance = 0) {
  const end = p.start + p.length;
  if (edge === "start") {
    const start = Math.min(snapEdge(feet, bed.length, tolerance), end - MIN_LENGTH);
    return { start: round(Math.max(0, start)), length: round(end - Math.max(0, start)) };
  }
  const to = Math.max(snapEdge(feet, bed.length, tolerance), p.start + MIN_LENGTH);
  return { start: p.start, length: round(Math.min(bed.length, to) - p.start) };
}

// Slides a planting along its bed without changing its length. Either end can snap.
export function slid(p, bed, start, tolerance = 0) {
  const max = bed.length - p.length;
  const at = Math.min(max, Math.max(0, start));
  const byStart = snapEdge(at, bed.length, tolerance);
  const byEnd = snapEdge(at + p.length, bed.length, tolerance) - p.length;
  const best = [byStart, byEnd].filter((s) => s >= -1e-6 && s <= max + 1e-6).sort((a, b) => Math.abs(b - at) - Math.abs(a - at))[0] ?? at;
  return { start: round(Math.max(0, best)), length: p.length };
}

// The same share of another bed: half of 90 ft becomes half of 45 ft.
export function scaledTo(p, fromLength, bed) {
  const k = bed.length / fromLength;
  return { start: round(p.start * k), length: round(p.length * k), from: 0, to: bed.width };
}

// Where a new planting goes: the whole bed if it's free for those dates, otherwise
// the longest open stretch. Null when there's no room.
export function spaceFor(bed, others, begins, ends) {
  const gaps = gapsBetween(bed, others, begins, ends);
  const best = gaps.sort((a, b) => b.length - a.length || a.start - b.start)[0];
  return best ? { start: round(best.start), length: round(best.length) } : null;
}

// ── Dates ────────────────────────────────────────────────────────────────────
// Dates for a new planting. Typed dates win, then dates worked back from when
// outlets want the crop, then the last frost. The bed is held for the crop's own
// harvest weeks, not the outlet's whole season, so succession crops free it up.
export function plantingDates(row, variety, lastFrost, season) {
  const crop = { ...row.crop, dtm: variety?.dtm ?? row.crop.dtm, nurseryWeeks: variety?.nurseryWeeks ?? row.crop.nurseryWeeks };
  const { own } = row;
  const wanted = suggestDates(crop, own.harvestStart || row.firstDate, null);
  const nursery = crop.method === "transplant" ? Math.round((crop.nurseryWeeks || 0) * 7) : 0;
  const growing = crop.dtm > 0 ? Math.max(1, crop.dtm - (crop.method === "transplant" && crop.dtmFrom === "seeding" ? nursery : 0)) : 60;
  const begins = own.fieldDate || wanted.fieldDate || `${season}-${lastFrost}`;
  let harvestStart = own.harvestStart || addDays(begins, growing);
  if (harvestStart <= begins) harvestStart = addDays(begins, growing);
  let ends = own.harvestEnd || addDays(harvestStart, Math.max(1, Math.round((crop.harvestWeeks || 3) * 7)));
  if (ends <= harvestStart) ends = addDays(harvestStart, 7);
  const seedingDate = nursery ? own.seedingDate || addDays(begins, -nursery) : null;
  return { seedingDate: seedingDate && seedingDate < begins ? seedingDate : null, begins, harvestStart, ends };
}

const DATES = ["seedingDate", "begins", "harvestStart", "ends"];
export const firstDay = (p) => p.seedingDate || p.begins;
export const shiftDates = (p, days) => Object.fromEntries(DATES.map((k) => [k, isDay(p[k]) ? addDays(p[k], days) : null]));

// Drags one end of a timeline bar. The start is the nursery date when there is one.
export function stretchDates(p, edge, days) {
  if (edge === "end") {
    const ends = addDays(p.ends, days);
    const least = addDays(p.harvestStart && p.harvestStart > p.begins ? p.harvestStart : p.begins, 1);
    return { ends: ends < least ? least : ends };
  }
  const key = p.seedingDate ? "seedingDate" : "begins";
  const next = addDays(p[key], days);
  const most = addDays(p.seedingDate ? p.begins : p.harvestStart || p.ends, -1);
  return { [key]: next > most ? most : next };
}

export function dateProblem(p) {
  if (!isDay(p.begins) || !isDay(p.ends)) return "A planting needs a planting date and an end date.";
  const order = DATES.map((k) => p[k]).filter(isDay);
  return order.every((d, i) => !i || order[i - 1] <= d) && p.begins < p.ends ? null : "Dates must run in order: seeding, planting, harvest start, end.";
}

// ── Yield ────────────────────────────────────────────────────────────────────
// Bed-feet counted in the crop's default 30" pattern. A bed with twice the rows
// counts double: yield per row-foot = yield per bed-foot ÷ rows in that pattern.
export function standardFeet(crop, p) {
  const normal = patternOf(crop)?.rows;
  return normal > 0 && p.pattern?.rows > 0 ? tidy((p.length * p.pattern.rows) / normal) : p.length;
}

// How far a crop's placed plantings go toward what outlets want.
export function progressFor(row, plantings) {
  const placed = plantings.filter((p) => p.bedId);
  const feet = tidy(placed.reduce((s, p) => s + standardFeet(row.crop, p), 0));
  const perFoot = row.crop.yieldPerBedFoot;
  // A typed bed-feet number is the goal when there's one; otherwise it's the demand.
  const goalFeet = row.bedFeet;
  return {
    feet,
    goalFeet,
    feetLeft: goalFeet == null ? null : Math.max(0, tidy(goalFeet - feet)),
    amount: perFoot > 0 ? tidy(feet * perFoot) : null,
    target: row.total,
    share: goalFeet > 0 ? feet / goalFeet : null,
    // Not met while some demand is still waiting for a unit conversion.
    met: (row.bedFeetOverridden || !Object.keys(row.uncounted || {}).length) && goalFeet > 0 && feet >= goalFeet - 0.05,
  };
}

// ── Moving several at once ───────────────────────────────────────────────────
const PATH = 6; // inches off a bed's side that still count as lined up with it

// Moves plantings together: the anchor goes to `target` and the others keep their
// places around it, turned if the beds there run the other way. Each keeps its share
// of its bed. Returns [{ id, bedId, start, length, from, to }], or null unless every
// one lands on a bed. On the anchor's own bed they slide along by `slide` feet.
export function groupMove(group, anchor, target, beds, slide = 0) {
  const byId = new Map(beds.map((b) => [b.id, b]));
  const home = byId.get(anchor.bedId);
  if (!home || !target || group.some((p) => !byId.has(p.bedId))) return null;
  if (target.id === home.id) {
    const moved = group.map((p) => ({ id: p.id, bedId: p.bedId, start: round(p.start + slide), length: p.length, from: p.from, to: p.to }));
    return moved.every((m) => m.start >= -0.01 && m.start + m.length <= byId.get(m.bedId).length + 0.01) ? moved : null;
  }
  const from = [...new Set(group.map((p) => p.bedId))].map((id) => byId.get(id));
  const turn = target.angle - home.angle;
  const parallel = Math.abs(Math.sin((turn * Math.PI) / 180)) < 0.02;
  for (const deg of parallel ? [0] : [turn, turn + 180]) {
    const landed = new Map(from.map((bed) => {
      const spot = rotatePoint({ x: target.x + bed.x - home.x, y: target.y + bed.y - home.y }, target, deg);
      const near = beds.map((b) => ({ b, at: toBed(b, spot) }))
        .filter(({ b, at }) => at.along >= 0 && at.along <= b.length && at.across >= -PATH && at.across <= b.width + PATH)
        .sort((x, y) => Math.abs(x.at.across - x.b.width / 2) - Math.abs(y.at.across - y.b.width / 2));
      return [bed.id, bed.id === home.id ? target : near[0]?.b];
    }));
    const places = [...landed.values()];
    if (places.some((b) => !b) || new Set(places).size < places.length) continue;
    return group.map((p) => {
      const [was, bed] = [byId.get(p.bedId), landed.get(p.bedId)];
      const wide = bed.width / was.width;
      return { id: p.id, bedId: bed.id, ...scaledTo(p, was.length, bed), from: round(p.from * wide), to: round(p.to * wide) };
    });
  }
  return null;
}
