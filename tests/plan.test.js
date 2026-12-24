import { describe, expect, it } from "vitest";
import { addDays, parseDay, weeksInclusive } from "@/lib/plan/dates";
import { bedFeetRequired, buildPlanRows, demandSummary, lineSeasonTotal, suggestDates } from "@/lib/plan/demand";
import { matchKey } from "@/lib/plan/names";
import { guessBasis, guessFields, parseRow } from "@/lib/plan/notionValues";
import { PRESETS, findPreset, newCrop } from "@/lib/plan/presets";
import { buildSeedPlan, plantsIn, seedsNeeded, splitFeet } from "@/lib/plan/seeds";
import { guessCrop, readVarieties } from "@/lib/plan/seedtime";
import { SPACING_IDS, patternOf } from "@/lib/plan/spacing";
import { planSync } from "@/lib/plan/sync";
import { normalizeUnit, unitFactor } from "@/lib/plan/units";

describe("dates", () => {
  it("adds days across daylight saving and leap days", () => {
    expect(addDays("2027-03-13", 2)).toBe("2027-03-15");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
  it("counts weekly deliveries including both ends", () => {
    expect(weeksInclusive("2027-06-01", "2027-06-28")).toBe(4);
    expect(weeksInclusive("2027-06-01", "2027-06-29")).toBe(5);
    expect(weeksInclusive("2027-06-01", "2027-06-01")).toBe(1);
    expect(weeksInclusive("2027-06-02", "2027-06-01")).toBeNull();
  });
  it("reads ISO, timestamp and US dates, and rejects the rest", () => {
    expect(parseDay("2027-06-01T09:00:00.000-04:00")).toBe("2027-06-01");
    expect(parseDay("6/1/2027")).toBe("2027-06-01");
    expect(parseDay("2027-02-30")).toBeNull();
    expect(parseDay("early June")).toBeNull();
  });
});

describe("demand", () => {
  it("needs 45 bed-feet for 135 lb of carrots at 3 lb per bed-foot", () => {
    expect(bedFeetRequired(135, 3)).toBe(45);
    expect(bedFeetRequired(135, 3, 60)).toBe(60);
    expect(bedFeetRequired(135, null)).toBeNull();
  });
  it("multiplies weekly quantities by weeks", () => {
    const line = { quantity: 10, beginDate: "2027-06-01", endDate: "2027-06-28" };
    expect(lineSeasonTotal({ ...line, basis: "week" })).toBe(40);
    expect(lineSeasonTotal({ ...line, basis: "season" })).toBe(10);
    expect(lineSeasonTotal({ quantity: 10, basis: "week" })).toBeNull();
  });
  it("never adds unlike units", () => {
    const lines = [
      { outlet: "Market", quantity: 100, unit: "lb", basis: "season" },
      { outlet: "Cafe", quantity: 20, unit: "bunch", basis: "season" },
    ];
    const missing = demandSummary({ unit: "lb" }, lines);
    expect(missing.total).toBe(100);
    expect(missing.issues).toHaveLength(1);
    expect(demandSummary({ unit: "lb", conversions: { bunch: 0.75 } }, lines).total).toBe(115);
  });
  it("converts units", () => {
    expect(normalizeUnit("Lbs.")).toBe("lb");
    expect(unitFactor("oz", "lb")).toBe(1 / 16);
    expect(unitFactor("bunch", "lb")).toBeNull();
  });
  it("works back from the outlet's begin date", () => {
    expect(suggestDates({ method: "transplant", dtm: 60, dtmFrom: "field", nurseryWeeks: 5 }, "2027-07-01", null))
      .toMatchObject({ fieldDate: "2027-05-02", seedingDate: "2027-03-28", harvestStart: "2027-07-01" });
    expect(suggestDates({ method: "transplant", dtm: 60, dtmFrom: "seeding", nurseryWeeks: 5 }, "2027-07-01", null))
      .toMatchObject({ seedingDate: "2027-05-02", fieldDate: "2027-06-06" });
    expect(suggestDates({ method: "direct", dtm: 70, harvestWeeks: 2 }, "2027-07-10", null))
      .toMatchObject({ seedingDate: "2027-05-01", fieldDate: "2027-05-01", harvestEnd: "2027-07-24" });
  });
});

describe("names and presets", () => {
  it("matches spelling variations of the same crop", () => {
    expect(matchKey("Tomatoes", "Sungold (F1)")).toBe(matchKey("tomato ", "sungold"));
    expect(matchKey("Radishes", "")).toBe(matchKey("radish", null));
    expect(matchKey("Carrots", "Bolero")).not.toBe(matchKey("Carrots", "Bengala"));
  });
  it("has unique, complete presets", () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const p of PRESETS) {
      expect(p.dtm, p.name).toBeGreaterThan(0);
      expect(p.harvestWeeks, p.name).toBeGreaterThan(0);
      expect(p.unit, p.name).toBeTruthy();
    }
  });
  it("finds presets by name, alias and trailing type", () => {
    expect(findPreset("carrot").name).toBe("Carrots");
    expect(findPreset("Head Lettuce").name).toBe("Lettuce");
    expect(findPreset("Rainbow Cherry Tomatoes").name).toBe("Cherry Tomatoes");
    expect(findPreset("Widgets")).toBeNull();
  });
  it("finds the names used in the farm's Notion", () => {
    const n = (s) => findPreset(s)?.name;
    expect(["Butternut Squash", "Kabocha", "Delicata", "Yellow Squash", "Lettuce (head)", "Lettuce (bagged)", "fennel Hearts"].map(n))
      .toEqual(["Winter Squash", "Winter Squash", "Winter Squash", "Summer Squash", "Lettuce", "Leaf Lettuce Mix", "Fennel"]);
    expect(findPreset("Kabocha", PRESETS.map((p) => ({ ...p, aliases: [] }))).name).toBe("Winter Squash");
  });
  it("prefers the unit and yield from Notion, and never mixes units", () => {
    expect(newCrop({ name: "Cucumber", unit: "each", yieldPerBedFoot: 12 })).toMatchObject({ unit: "each", yieldPerBedFoot: 12, estimated: ["dtm"] });
    expect(newCrop({ name: "Cucumber", unit: "each" })).toMatchObject({ unit: "each", yieldPerBedFoot: null, estimated: ["dtm"] });
  });
  it("uses the farm's own yields", () => {
    const y = (n) => findPreset(n).yieldPerBedFoot;
    expect([y("Carrots"), y("Onions"), y("Sweet Potatoes"), y("Potatoes")]).toEqual([3, 3.5, 3.9, 2.2]);
    expect(["Carrots", "Onions", "Sweet Potatoes", "Potatoes"].map((name) => newCrop({ name }).estimated)).toEqual(Array(4).fill(["dtm"]));
    expect(newCrop({ name: "Beets" }).estimated).toEqual(["dtm", "yieldPerBedFoot"]);
  });
});

const source = { id: "s1", outlet: "Market", basis: "season", fields: { crop: "title", quantity: "q", unit: "u", beginDate: "d", endDate: "d", price: "p" } };
const page = (id, crop, _, qty, extra = {}) => ({
  id, url: `https://notion.so/${id}`,
  properties: {
    Name: { id: "title", type: "title", title: [{ plain_text: crop }] },
    Qty: { id: "q", type: "number", number: qty },
    Unit: { id: "u", type: "select", select: { name: "lbs" } },
    Dates: { id: "d", type: "date", date: { start: "2027-07-01", end: "2027-09-30" } },
    Price: { id: "p", type: "rich_text", rich_text: [{ plain_text: "$3.50" }] },
    ...extra,
  },
});

describe("Notion rows", () => {
  it("reads values, and one date range as begin and end", () => {
    expect(parseRow(page("a-b", "Carrots", "Bolero", 135), source)).toMatchObject({
      id: "ab", crop: "Carrots", quantity: 135, unit: "lb", beginDate: "2027-07-01", endDate: "2027-09-30", price: 3.5, problems: [],
    });
  });
  it("reports unclear quantities instead of guessing", () => {
    const row = parseRow(page("a", "Kale", "", 0, { Qty: { id: "q", type: "rich_text", rich_text: [{ plain_text: "10-15" }] } }), source);
    expect(row.quantity).toBeNull();
    expect(row.problems[0]).toContain("10-15");
  });
  it("matches property IDs whether or not they're URL-encoded", () => {
    const fields = { ...source.fields, price: "%3AUPp" };
    const p = page("a", "Kale", "", 1, { Price: { id: ":UPp", type: "number", number: 4 } });
    expect(parseRow(p, { ...source, fields }).price).toBe(4);
  });
});

describe("column guesses", () => {
  const props = (...names) => names.map(([name, type]) => ({ id: name, name, type }));
  it("tells begin and end dates apart", () => {
    const g = guessFields(props(["Begin Date", "date"], ["End Date", "date"], ["Name", "title"], ["Qty", "number"], ["Unit", "select"], ["Unit Price", "number"]));
    expect(g).toMatchObject({ crop: "Name", quantity: "Qty", unit: "Unit", price: "Unit Price", beginDate: "Begin Date", endDate: "End Date" });
  });
  it("reads the farm's real column names", () => {
    const real = props(["Bed-ft Required", "number"], ["Crop", "title"], ["Harvest End", "date"], ["Harvest Start", "date"], ["Price (per unit)", "number"], ["Supply Units", "select"], ["Target Supply (annually)", "formula"], ["Target Supply (weekly)", "number"], ["Yield Per Bed-ft", "number"]);
    const g = guessFields(real);
    expect(g).toMatchObject({ crop: "Crop", quantity: "Target Supply (annually)", unit: "Supply Units", price: "Price (per unit)", beginDate: "Harvest Start", endDate: "Harvest End", yieldPerBedFoot: "Yield Per Bed-ft" });
    expect(guessBasis(real, g)).toBe("season");
    expect(guessBasis(real, { quantity: "Target Supply (weekly)" })).toBe("week");
  });
  it("uses one date range column for both ends", () => {
    expect(guessFields(props(["Dates", "date"], ["Crop", "title"]))).toMatchObject({ beginDate: "Dates", endDate: "Dates" });
  });
});

describe("sync", () => {
  const rows = [parseRow(page("p1", "Carrots", "Bolero", 135), source), parseRow(page("p2", "Kale", "", 40), source)];
  const results = [{ source, rows, complete: true }];
  const base = { results, crops: [], links: {}, demand: [], season: 2027 };
  const save = (plan) => ({
    crops: plan.newCrops.map((u) => ({ id: u.key, ...newCrop({ name: u.crop }) })),
    demand: plan.added.map((a) => ({ id: a.id, ...a.next })),
  });

  it("waits for unmatched names to be decided", () => {
    const plan = planSync(base);
    expect(plan.undecided).toHaveLength(2);
    expect(plan.added).toHaveLength(0);
  });
  it("creates nothing the second time", () => {
    const first = planSync({ ...base, choices: { "carrot--any": "new", "kale--any": "new" } });
    expect(first.added).toHaveLength(2);
    const second = planSync({ ...base, ...save(first) });
    expect(second).toMatchObject({ added: [], changed: [], removed: [], unmatched: [], newCrops: [], unchanged: 2 });
  });
  it("shows changes and removals, but not removals from a partial read", () => {
    const saved = save(planSync({ ...base, choices: { "carrot--any": "new", "kale--any": "new" } }));
    const next = [{ source, rows: [{ ...rows[0], quantity: 200 }], complete: true }];
    const plan = planSync({ ...base, ...saved, results: next });
    expect(plan.changed[0].fields).toEqual(["quantity"]);
    expect(plan.removed.map((r) => r.id)).toEqual(["p2"]);
    expect(planSync({ ...base, ...saved, results: [{ ...next[0], complete: false }] }).removed).toEqual([]);
  });
  it("remembers links and can link one new name to another", () => {
    const crops = [{ id: "x", name: "Carrots" }];
    const typo = [{ source, rows: [{ ...rows[0], crop: "Carots" }], complete: true }];
    const first = planSync({ ...base, crops, results: typo, choices: { "carot--any": "x" } });
    expect(first.unmatched[0].suggestions).toEqual(["carrot--any"]);
    expect(first.newLinks).toEqual({ "carot--any": "x" });
    const again = planSync({ ...base, crops, results: typo, links: first.newLinks });
    expect(again.unmatched).toEqual([]);
    expect(again.added[0].next.cropId).toBe("x");
    const both = planSync({ ...base, results: [{ source, rows: [rows[0], typo[0].rows[0]], complete: true }], choices: { "carrot--any": "new", "carot--any": "carrot--any" } });
    expect(both.added.map((a) => a.next.cropId)).toEqual(["carrot--any", "carrot--any"]);
  });
  it("keeps app-entered values and totals by season", () => {
    const crop = { id: "carrot--any", ...newCrop({ name: "Carrots" }), yieldPerBedFoot: 3 };
    const plan = planSync({ ...base, crops: [crop], choices: { "kale--any": "new" } });
    const demand = plan.added.map((a) => ({ id: a.id, ...a.next }));
    expect(Object.keys(demand[0])).not.toContain("yieldPerBedFoot");
    expect(buildPlanRows([crop], demand, 2027)[0]).toMatchObject({ total: 135, bedFeet: 45 });
    expect(buildPlanRows([crop], demand, 2026)[0].total).toBe(0);
  });
});

describe("seed counts", () => {
  const lettuce = { rows: 3, spacing: 8 };
  it("needs 446 seeds for a full 90 ft bed of head lettuce", () => {
    expect(plantsIn(90, lettuce)).toBe(405);
    expect(seedsNeeded(90, lettuce, { method: "cell", perCell: 1, overage: 10 })).toBe(446);
  });
  it("doesn't round up because of floating-point dust", () => {
    expect(seedsNeeded(100, { rows: 1, spacing: 12 }, { method: "cell", perCell: 1, overage: 10 })).toBe(110);
  });
  it("counts direct seeding by the foot of row", () => {
    expect(seedsNeeded(45, { rows: 5, spacing: 1.5 }, { method: "foot", perFoot: 25, overage: 0 })).toBe(5625);
  });
  it("splits bed-feet by percent, evenly when blank", () => {
    expect(splitFeet(100, [null, null])).toEqual([50, 50]);
    expect(splitFeet(100, [60, null, null])).toEqual([60, 20, 20]);
    expect(splitFeet(100, [50, 100])).toEqual([33.333333, 66.666667]);
    expect(splitFeet(null, [60])).toEqual([null]);
  });
  it("only has spacing for real presets, and never reuses 30 inch spacing on wider beds", () => {
    const ids = new Set(PRESETS.map((p) => p.id));
    expect(SPACING_IDS.filter((id) => !ids.has(id))).toEqual([]);
    expect(patternOf({ presetId: "lettuce" }, 30)).toMatchObject(lettuce);
    expect(patternOf({ presetId: "lettuce" }, 42)).toBeNull();
  });

  const crops = [{ id: "l", ...newCrop({ name: "Lettuce (head)", unit: "each", yieldPerBedFoot: 4 }) }, { id: "p", ...newCrop({ name: "Potatoes" }) }];
  const demand = [["l", 360, "each"], ["p", 198, "lb"]].map(([cropId, quantity, unit]) => ({ id: cropId, cropId, quantity, unit, basis: "season", season: 2027, outlet: "M", beginDate: "2027-07-10", endDate: "2027-09-10" }));
  const rows = buildPlanRows(crops, demand, 2027);
  const variety = (seed, extra) => ({ id: "v", cropId: "l", name: "Dragoon", seasons: { 2027: { share: null } }, seed, ...extra });
  const line = (seed, orders = [], extra) => buildSeedPlan(rows, [variety(seed, extra)], orders, 2027).lines[0];

  it("subtracts stock and rounds up to whole packs", () => {
    expect(line({ packSize: 250, packPrice: 12, onHand: 100 })).toMatchObject({ feet: 90, needed: 446, short: 346, packs: 2, cost: 24, status: "to order" });
    expect(line({})).toMatchObject({ packs: null, issue: "Needs a pack size" });
    expect(line({ onHand: 446 })).toMatchObject({ packs: 0, status: "in stock" });
  });
  it("tracks ordered and received without buying twice", () => {
    const order = { id: "2027--v", status: "ordered", packs: 2, packSize: 250 };
    expect(line({ packSize: 250 }, [order])).toMatchObject({ onOrder: 500, packs: 0, status: "ordered" });
    expect(line({ packSize: 250, onHand: 500 }, [{ ...order, status: "received" }])).toMatchObject({ onOrder: 0, packs: 0, status: "received" });
    expect(line({ packSize: 250, onHand: 0 }, [{ ...order, status: "received" }]).packs).toBe(2);
  });
  it("uses the variety's own days to maturity", () => {
    expect(line({}).suggested.fieldDate).toBe("2027-05-26");
    expect(line({}, [], { dtm: 55 }).suggested.fieldDate).toBe("2027-05-16");
  });
  it("orders potatoes by the pound, and lists crops with no variety", () => {
    const v = { ...variety({ packSize: 50 }), id: "k", cropId: "p", name: "Kennebec" };
    const plan = buildSeedPlan(rows, [v], [], 2027);
    expect(plan.lines[0]).toMatchObject({ feet: 90, needed: 12.4, packs: 1 }); // 90 plants + 10% = 99 ÷ 8 per lb
    expect(plan.unchosen.map((r) => r.id)).toEqual(["l"]);
  });
});

describe("Seedtime file", () => {
  const planting = (cropName, title, start = "2026-05-01") => ({ node: { gardenCrop: { cropName, title, groundOccupationStart: start } } });
  const file = { data: { me: { primaryGarden: { gardenPlan: { plantingLocations: { edges: [{ node: { plantingFormations: { edges: [
    planting("Carrots", "Carrots - 05 - Naval"), planting("Carrots", "Carrots - 10 - Naval"), planting("Green Beans - Bush", "Green Beans - Bush - 4 - Provider"),
    planting("Mizuna", "Mizuna - 1"), planting("Beets", "Beets - 1 - Old", "2025-05-01")] } } }] } } } } } };
  it("lists each variety once", () => {
    expect(readVarieties(file, 2026).map((v) => v.variety)).toEqual(["Naval", "Provider"]);
    expect(() => readVarieties({}, 2026)).toThrow(/Seedtime/);
  });
  it("only guesses when one crop fits", () => {
    const crops = ["Green Beans", "Bell Peppers", "Hot Peppers", "Peppers"].map((name) => ({ id: name, ...newCrop({ name }) }));
    expect(guessCrop("Green Beans - Bush", crops)).toBe("Green Beans");
    expect(guessCrop("Peppers", crops)).toBeNull();
  });
});
