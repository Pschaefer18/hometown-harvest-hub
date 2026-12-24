// Turns outlet demand into season totals, bed-feet and suggested dates.
import { addDays, isDay, weeksInclusive } from "./dates";
import { patternOf } from "./spacing";
import { conversionQuestion, unitFactor } from "./units";

// Removes floating-point dust such as 405 × 1.1 = 445.50000000000006.
export const tidy = (n) => Math.round(n * 1e6) / 1e6;
const positive = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;

// Season amount for one outlet line in its own unit, or null if it can't be worked out.
export function lineSeasonTotal({ quantity, basis, beginDate, endDate }) {
  if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity < 0) return null;
  if (basis !== "week") return quantity;
  const weeks = weeksInclusive(beginDate, endDate);
  return weeks == null ? null : tidy(quantity * weeks);
}

// Totals across outlets in the crop's unit. Lines that can't be converted are
// left out of the total and reported in `issues`; unlike units are never added.
export function demandSummary(crop, lines) {
  let total = 0;
  const uncounted = {}; // amounts in units that can't be converted yet: { bunch: 200 }
  const issues = [];
  const detail = lines.map((line) => {
    const amount = lineSeasonTotal(line);
    const factor = unitFactor(line.unit, crop.unit, crop.conversions);
    let issue = null;
    if (typeof line.quantity !== "number") issue = "No quantity";
    else if (amount == null) issue = "Needs begin and end dates";
    else if (amount === 0) return { ...line, seasonAmount: 0, converted: 0, issue: null };
    else if (!line.unit) issue = "No unit";
    else if (!crop.unit) issue = "Crop has no unit";
    else if (factor == null) {
      const q = conversionQuestion(line.unit, crop.unit);
      issue = `How many ${q.other} is 1 ${q.one}?`;
      uncounted[line.unit] = tidy((uncounted[line.unit] || 0) + amount);
    }
    if (issue) issues.push(`${line.outlet}: ${issue}`);
    const converted = issue ? null : tidy(amount * factor);
    if (converted != null) total += converted;
    return { ...line, seasonAmount: amount, converted, issue };
  });
  const begins = lines.map((l) => l.beginDate).filter(isDay).sort();
  const ends = lines.map((l) => l.endDate).filter(isDay).sort();
  // Prices per crop unit, so $3 a bunch and $2 a pound aren't shown as one range.
  const prices = lines.map((l) => {
    const factor = l.unit && crop.unit ? unitFactor(l.unit, crop.unit, crop.conversions) : 1;
    return typeof l.price === "number" && factor ? tidy(l.price / factor) : null;
  }).filter((p) => p != null);
  return {
    lines: detail,
    total: tidy(total),
    issues,
    uncounted,
    firstDate: begins[0] || null,
    lastDate: ends[ends.length - 1] || null,
    minPrice: prices.length ? Math.min(...prices) : null,
    maxPrice: prices.length ? Math.max(...prices) : null,
  };
}

// 135 lb of carrots at 3 lb per bed-foot → 45 bed-feet. An override wins.
export function bedFeetRequired(total, yieldPerBedFoot, override) {
  if (typeof override === "number" && Number.isFinite(override) && override >= 0) return override;
  if (!positive(yieldPerBedFoot) || typeof total !== "number") return null;
  return tidy(total / yieldPerBedFoot);
}

// Works backward from the first date an outlet wants the crop. Days to maturity
// count from seeding for direct-seeded crops, or from transplanting when dtmFrom
// says so. Suggestions only: dates typed in the app are kept separately.
export function suggestDates(crop, firstDate, lastDate) {
  const none = { seedingDate: null, fieldDate: null, harvestStart: null, harvestEnd: null };
  if (!isDay(firstDate)) return none;
  const harvestStart = firstDate;
  const harvestEnd = isDay(lastDate) && lastDate >= firstDate
    ? lastDate
    : positive(crop.harvestWeeks) ? addDays(firstDate, crop.harvestWeeks * 7) : null;
  if (!positive(crop.dtm)) return { ...none, harvestStart, harvestEnd };
  if (crop.method !== "transplant") {
    const day = addDays(firstDate, -crop.dtm);
    return { seedingDate: day, fieldDate: day, harvestStart, harvestEnd };
  }
  const nurseryDays = typeof crop.nurseryWeeks === "number" ? Math.round(crop.nurseryWeeks * 7) : null;
  if (crop.dtmFrom === "seeding") {
    const seedingDate = addDays(firstDate, -crop.dtm);
    return { seedingDate, fieldDate: nurseryDays == null ? null : addDays(seedingDate, nurseryDays), harvestStart, harvestEnd };
  }
  const fieldDate = addDays(firstDate, -crop.dtm);
  return { seedingDate: nurseryDays == null ? null : addDays(fieldDate, -nurseryDays), fieldDate, harvestStart, harvestEnd };
}

export const DATE_FIELDS = ["seedingDate", "fieldDate", "harvestStart", "harvestEnd"];

// One table row per crop for a season. `season` values live under crop.seasons[year].
export function buildPlanRows(crops, demand, season) {
  const byCrop = new Map();
  for (const d of demand) {
    if (d.season !== season) continue;
    if (!byCrop.has(d.cropId)) byCrop.set(d.cropId, []);
    byCrop.get(d.cropId).push(d);
  }
  return crops.map((crop) => {
    const own = crop.seasons?.[season] || {};
    const summary = demandSummary(crop, byCrop.get(crop.id) || []);
    return {
      id: crop.id,
      crop,
      own,
      ...summary,
      pattern: patternOf(crop),
      suggested: suggestDates(crop, own.harvestStart || summary.firstDate, own.harvestEnd || summary.lastDate),
      bedFeet: bedFeetRequired(summary.total, crop.yieldPerBedFoot, own.bedFeetOverride),
      bedFeetOverridden: typeof own.bedFeetOverride === "number",
    };
  });
}
