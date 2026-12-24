// Reads the farm's saved Seedtime data (data.json).
import { centerOf, normalizeAngle, round, toBed } from "./geometry";
import { cropKey, varietyKey } from "./names";
import { findPreset } from "./presets";

const nodes = (list) => (list?.edges || []).map((e) => e.node);

// "Tomatoes (I) - 10 - Big Beef" → "Big Beef". Some 2027 titles hold a code such as
// R01A where the variety belongs; those mean no variety has been chosen.
export const realVariety = (name) => (/^R\d+[A-Z]?$/.test(name || "") ? "" : name || "");
const varietyIn = (title) => realVariety(/ - \d+ - (.+)$/.exec(title || "")?.[1].trim());

// Varieties planted in a year: [{ key, crop, variety }]. Titles look like
// "Tomatoes (I) - 10 - Big Beef"; ones with no variety name are left out.
export function readVarieties(json, year) {
  const plan = json?.data?.me?.primaryGarden?.gardenPlan;
  if (!plan) throw new Error("This doesn't look like the Seedtime data file.");
  const found = new Map();
  for (const bed of nodes(plan.plantingLocations)) {
    for (const f of nodes(bed.plantingFormations)) {
      const c = f.gardenCrop;
      if (!c || f.draft || !c.groundOccupationStart?.startsWith(String(year))) continue;
      const variety = varietyIn(c.title);
      if (!variety) continue;
      const key = `${cropKey(c.cropName)}--${varietyKey(variety)}`;
      if (!found.has(key)) found.set(key, { key, crop: c.cropName, variety });
    }
  }
  return [...found.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// The one plan crop a Seedtime crop clearly matches, or null when it could be
// several (Peppers → bell or hot) so a person can choose.
export function guessCrop(name, crops) {
  const found = cropMatches(name, crops);
  return found.length === 1 ? found[0].id : null;
}

function cropMatches(name, crops) {
  const exact = crops.filter((c) => cropKey(c.name) === cropKey(name));
  const preset = findPreset(name)?.id;
  const alike = crops.filter((c) => preset && c.presetId === preset);
  if (alike.length > 1) return alike;
  return (exact.length ? exact : alike).slice(0, 1);
}

// Variety names from past plantings, by crop: Map(cropId → [names]). A Seedtime crop
// that could be several plan crops, such as Peppers, offers its varieties to each.
export function pastVarieties(plantings, crops) {
  const byName = new Map();
  for (const p of plantings) {
    const name = realVariety(p.varietyName);
    const crop = (p.cropName || "").replace(/\s+transplants?$/i, "");
    if (!name || !crop) continue;
    if (!byName.has(crop)) byName.set(crop, new Map());
    const known = byName.get(crop);
    if (!known.has(varietyKey(name))) known.set(varietyKey(name), name);
  }
  const out = new Map();
  for (const [crop, names] of byName) {
    for (const c of cropMatches(crop, crops)) {
      if (!out.has(c.id)) out.set(c.id, new Map());
      for (const [key, name] of names) if (!out.get(c.id).has(key)) out.get(c.id).set(key, name);
    }
  }
  return new Map([...out].map(([id, names]) => [id, [...names.values()].sort((a, b) => a.localeCompare(b))]));
}

const UNITS_PER_FOOT = 120;
const points = (shape) => shape.segments.map((s) => ({ x: s.start.x / UNITS_PER_FOOT, y: s.start.y / UNITS_PER_FOOT }));
// Seedtime IDs are base64 of ".../PlantingLocation/56733". Reusing the number means
// importing twice can't make a second copy.
const idOf = (node) => `st-${atob(node.id.replace(/-/g, "+").replace(/_/g, "/")).split("/").pop()}`;
const near = (n, step) => (Math.abs(n - round(n, step)) < step / 5 ? round(n, step) : round(n, 0.01));

const FILLER = /^(Rectangle|Rectangular|Square)( \(\d+\))?$/; // names Seedtime makes up

function readBed(node) {
  const p = points(node.shape);
  const [a, b] = [Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y), Math.hypot(p[2].x - p[1].x, p[2].y - p[1].y)];
  const [from, to] = a >= b ? [p[0], p[1]] : [p[1], p[2]];
  const center = centerOf(p);
  return {
    name: node.name.trim(), x: round(center.x), y: round(center.y), length: near(Math.max(a, b), 0.5), width: near(Math.min(a, b) * 12, 1),
    angle: normalizeAngle(near((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI, 1)), groupId: node.groupId ? idOf({ id: node.groupId }) : null,
  };
}

// Beds, layers, landmarks and every dated planting: { groups, beds, landmarks,
// plantings }, each [{ id, ...document }].
export function readLayout(json, crops = []) {
  const plan = json?.data?.me?.primaryGarden?.gardenPlan;
  if (!plan) throw new Error("This doesn't look like the Seedtime data file.");
  if ([plan.groups, plan.plantingLocations, plan.landmarks].some((l) => l?.pageInfo?.hasNextPage)) throw new Error("This Seedtime file is cut short. Copy the whole response and try again.");
  const beds = [];
  const plantings = [];
  for (const node of nodes(plan.plantingLocations)) {
    const bed = { id: idOf(node), ...readBed(node) };
    beds.push(bed);
    for (const f of nodes(node.plantingFormations)) {
      const c = f.gardenCrop;
      if (!c?.groundOccupationStart || !c.groundOccupationEnd || f.draft) continue;
      const spots = points(f.shape).map((p) => toBed(bed, p));
      const range = (key, max, step) => {
        const clamp = (n) => Math.min(max, Math.max(0, round(n, step)));
        return [clamp(Math.min(...spots.map((s) => s[key]))), clamp(Math.max(...spots.map((s) => s[key])))];
      };
      const [start, end] = range("along", bed.length, 0.25);
      const [low, high] = range("across", bed.width, 0.5);
      plantings.push({
        id: idOf(f), bedId: bed.id, start, length: round(end - start), from: low, to: high,
        begins: c.groundOccupationStart, ends: c.groundOccupationEnd,
        cropName: c.cropName, varietyName: varietyIn(c.title),
        cropId: guessCrop(c.cropName, crops), family: findPreset(c.cropName)?.family || null, color: c.color, source: "seedtime",
      });
    }
  }
  return {
    groups: nodes(plan.groups).map((g) => ({ id: idOf(g), name: g.name.trim(), hidden: !!g.hidden, locked: false })),
    beds,
    landmarks: nodes(plan.landmarks).map((l) => ({
      id: idOf(l), name: FILLER.test(l.name || "") ? "" : (l.name || "").trim(), color: l.fillColor || "#919191", hidden: !!l.hidden,
      groupId: l.groupId ? idOf({ id: l.groupId }) : null, points: points(l.shape).map((p) => ({ x: round(p.x), y: round(p.y) })),
    })),
    plantings,
  };
}
