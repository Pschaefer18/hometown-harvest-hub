// Compares rows read from Notion with what the app has, before anything is saved.
import { matchKey, similarKeys } from "./names";

// The only fields a sync may write to a Demand document.
export const SYNCED_FIELDS = ["season", "sourceId", "outlet", "cropId", "notionCrop", "quantity", "unit", "basis", "beginDate", "endDate", "price", "url"];

// Names that match no crop and have no remembered link:
// [{ key, crop, unit, yieldPerBedFoot, outlets, suggestions: [key] }]
export function findUnmatched(results, crops, links) {
  const cropIds = new Set(crops.map((c) => c.id));
  const byKey = new Map(crops.map((c) => [matchKey(c.name), c.id]));
  const pending = new Map();
  for (const { source, rows } of results) {
    for (const row of rows) {
      if (!row.crop) continue;
      const key = matchKey(row.crop);
      if (byKey.has(key) || cropIds.has(links[key])) continue;
      if (!pending.has(key)) pending.set(key, { key, crop: row.crop, unit: "", yieldPerBedFoot: null, outlets: [] });
      const p = pending.get(key);
      // Unit and yield go together, from the first outlet that wants some.
      if (!p.unit || (!p.wanted && row.quantity > 0)) {
        p.unit = row.unit;
        p.yieldPerBedFoot = row.yieldPerBedFoot ?? null;
        p.wanted = row.quantity > 0;
      }
      if (!p.outlets.includes(source.outlet)) p.outlets.push(source.outlet);
    }
  }
  const known = [...byKey.keys(), ...pending.keys()];
  return [...pending.values()]
    .map((p) => ({ ...p, suggestions: similarKeys(p.key, known) }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

// `choices` maps an unmatched key to "new" or to the crop ID it should link to
// (which may itself be the key of another new crop). Undecided names block saving.
export function planSync({ results, crops, links, demand, choices = {}, season }) {
  const byKey = new Map(crops.map((c) => [matchKey(c.name), c.id]));
  const cropIds = new Set(crops.map((c) => c.id));
  const unmatched = findUnmatched(results, crops, links);
  const undecided = unmatched.filter((u) => !choices[u.key]).map((u) => u.key);
  const newCrops = unmatched.filter((u) => choices[u.key] === "new");
  const newKeys = new Set(newCrops.map((u) => u.key));
  const newLinks = {};
  for (const u of unmatched) {
    const choice = choices[u.key];
    if (!choice || choice === "new") continue;
    if (cropIds.has(choice) || newKeys.has(choice)) newLinks[u.key] = choice;
    else undecided.push(u.key);
  }
  // An exact name match wins over an old link.
  const resolve = (key) => byKey.get(key) || (cropIds.has(links[key]) ? links[key] : null) || (newKeys.has(key) ? key : newLinks[key]) || null;

  const existing = new Map(demand.map((d) => [d.id, d]));
  const out = { added: [], changed: [], removed: [], unchanged: 0, problems: [], unmatched, undecided, newCrops, newLinks };
  const seen = new Set();
  const readSources = new Set();

  for (const { source, rows, complete } of results) {
    // Never treat rows as deleted unless the whole database was read.
    if (complete) readSources.add(source.id);
    for (const row of rows) {
      seen.add(row.id);
      const label = row.crop || "(no crop name)";
      for (const text of row.problems) out.problems.push({ outlet: source.outlet, label, text, url: row.url });
      if (!row.crop) {
        out.problems.push({ outlet: source.outlet, label, text: "Skipped: no crop name", url: row.url });
        continue;
      }
      const cropId = resolve(matchKey(row.crop));
      if (!cropId) continue;
      const next = {
        season: row.beginDate ? Number(row.beginDate.slice(0, 4)) : season,
        sourceId: source.id,
        outlet: source.outlet,
        cropId,
        notionCrop: row.crop,
        quantity: row.quantity,
        unit: row.unit,
        basis: source.basis,
        beginDate: row.beginDate,
        endDate: row.endDate,
        price: row.price,
        url: row.url,
      };
      const before = existing.get(row.id);
      if (!before) out.added.push({ id: row.id, label, next });
      else {
        const fields = SYNCED_FIELDS.filter((f) => (before[f] ?? null) !== (next[f] ?? null));
        if (fields.length) out.changed.push({ id: row.id, label, next, before, fields });
        else out.unchanged++;
      }
    }
  }
  for (const d of demand) {
    if (readSources.has(d.sourceId) && !seen.has(d.id)) {
      out.removed.push({ id: d.id, label: d.notionCrop, before: d });
    }
  }
  return out;
}
