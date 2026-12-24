// Plant counts, seed counts and what to order.
import { suggestDates, tidy } from "./demand";
import { standardFeet } from "./plantings";
import { seedSettings } from "./spacing";

const positive = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;

// Plants in a planting: 90 ft × 3 rows × 12 ÷ 8" = 405. Not rounded.
export function plantsIn(feet, pattern) {
  if (!positive(pattern?.rows) || !positive(pattern?.spacing) || typeof feet !== "number") return null;
  return tidy((feet * pattern.rows * 12) / pattern.spacing);
}

// Seeds to sow, including overage (a percent), rounded up. 405 plants at 1 per
// cell and 10% → 446.
export const seedsNeeded = (feet, pattern, settings) => seedsForParts([{ feet, pattern }], settings);

// Several stretches at once, rounded up only at the end.
function seedsForParts(parts, settings) {
  let seeds = 0;
  for (const { feet, pattern } of parts) {
    const byFoot = settings.method === "foot";
    const count = byFoot ? (positive(pattern?.rows) && typeof feet === "number" ? feet * pattern.rows : null) : plantsIn(feet, pattern);
    const each = byFoot ? settings.perFoot : settings.perCell;
    if (count == null || !positive(each)) return null;
    seeds += count * each;
  }
  return Math.ceil(tidy(seeds * (1 + (settings.overage ?? 0) / 100)));
}

// Splits bed-feet among varieties. Typed percents are kept; varieties without one
// share what's left evenly. If typed percents don't make 100 they're scaled to fit.
export function splitFeet(feet, shares) {
  const typed = shares.filter((s) => typeof s === "number").reduce((a, b) => a + b, 0);
  const open = shares.filter((s) => typeof s !== "number").length;
  const each = open ? Math.max(0, 100 - typed) / open : 0;
  const parts = shares.map((s) => (typeof s === "number" ? s : each));
  const sum = parts.reduce((a, b) => a + b, 0);
  return parts.map((p) => (feet == null || !sum ? null : tidy((feet * p) / sum)));
}

export const orderId = (season, varietyId) => `${season}--${varietyId}`;
export const varietiesFor = (varieties, cropId, season) =>
  varieties.filter((v) => v.cropId === cropId && v.seasons?.[season]).sort((a, b) => a.name.localeCompare(b.name));

// What one variety needs, has and still has to order, in its order unit.
// `placed` are its plantings on beds; `feet` is the estimate for what isn't placed yet.
export function seedLine({ row, variety, feet: open, placed = [], order, season }) {
  const settings = seedSettings(row.crop, variety);
  const parts = placed.map((p) => ({ feet: p.length, pattern: p.pattern?.rows ? p.pattern : row.pattern }));
  if (open !== 0 || !parts.length) parts.push({ feet: open, pattern: row.pattern });
  const feet = open == null ? null : tidy(open + placed.reduce((s, p) => s + p.length, 0));
  const seeds = seedsForParts(parts, settings);
  const counts = parts.map((p) => plantsIn(p.feet, p.pattern));
  // Seed is counted; live material is ordered by weight or piece.
  const need = seeds == null || !positive(settings.plantsPerUnit) ? null : Math.ceil(tidy((seeds / settings.plantsPerUnit) * 10)) / 10;
  const needed = need == null ? null : settings.orderUnit === "lb" || settings.orderUnit === "oz" ? need : Math.ceil(need);
  const onHand = variety.seed?.onHand || 0;
  const onOrder = order?.status === "ordered" ? order.packs * order.packSize : 0;
  const short = needed == null ? null : Math.max(0, tidy(needed - onHand - onOrder));
  const packSize = variety.seed?.packSize;
  const packs = short === 0 ? 0 : short == null || !positive(packSize) ? null : Math.ceil(tidy(short / packSize));
  const price = variety.seed?.packPrice;
  const issue = feet == null ? "Crop needs a yield or bed-feet"
    : !positive(row.pattern?.rows) || (settings.method !== "foot" && !positive(row.pattern?.spacing)) ? "Crop needs rows and spacing"
    : needed == null ? "Needs a seeding rate"
    : packs == null ? "Needs a pack size" : null;
  const status = issue ? "check" : packs > 0 ? "to order" : onOrder > 0 ? "ordered" : needed === 0 ? "none needed" : order?.status === "received" ? "received" : "in stock";
  const timing = { ...row.crop, dtm: variety.dtm ?? row.crop.dtm, nurseryWeeks: variety.nurseryWeeks ?? row.crop.nurseryWeeks };
  return {
    id: variety.id, row, variety, order, settings, feet, placedFeet: placed.reduce((s, p) => s + p.length, 0), issue, status, needed, onHand, onOrder, short, packs,
    plants: counts.includes(null) ? null : tidy(counts.reduce((a, b) => a + b, 0)),
    cost: packs && typeof price === "number" ? tidy(packs * price) : null,
    suggested: suggestDates(timing, row.own.harvestStart || row.firstDate, row.own.harvestEnd || row.lastDate),
    supplier: variety.seed?.supplier || "",
    orderId: orderId(season, variety.id),
  };
}

// Every chosen variety for the season, plus crops that still need one chosen.
// Placed plantings are counted as planted; only the bed-feet still missing are
// estimated and split among varieties. A planting with no variety yet is split too.
export function buildSeedPlan(rows, varieties, orders, season, plantings = []) {
  const byId = new Map(orders.map((o) => [o.id, o]));
  const lines = [];
  const unchosen = [];
  for (const row of rows) {
    const chosen = varietiesFor(varieties, row.id, season);
    if (!chosen.length) {
      if (row.lines.length && row.bedFeet !== 0) unchosen.push(row);
      continue;
    }
    const mine = plantings.filter((p) => p.cropId === row.id && p.bedId);
    const named = mine.filter((p) => chosen.some((v) => v.id === p.varietyId));
    const loose = mine.filter((p) => !named.includes(p)).reduce((s, p) => s + standardFeet(row.crop, p), 0);
    const all = mine.reduce((s, p) => s + standardFeet(row.crop, p), 0);
    const open = row.bedFeet == null ? (mine.length ? loose : null) : tidy(Math.max(0, row.bedFeet - all) + loose);
    const feet = splitFeet(open, chosen.map((v) => v.seasons[season].share));
    chosen.forEach((variety, i) => lines.push(seedLine({ row, variety, feet: feet[i], placed: named.filter((p) => p.varietyId === variety.id), order: byId.get(orderId(season, variety.id)), season })));
  }
  return { lines, unchosen };
}
