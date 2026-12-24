import { describe, expect, it } from "vitest";
import { bedBetween, bedCorners, nextName, normalizeAngle, toBed } from "@/lib/plan/geometry";
import { feetUsed, findConflicts, gapsOn, isPerennial } from "@/lib/plan/occupancy";
import { dateProblem, plantingDates, progressFor, resized, scaledTo, shareLabel, shiftDates, slid, snapEdge, spaceFor, stretchDates } from "@/lib/plan/plantings";
import { buildSeedPlan } from "@/lib/plan/seeds";
import { readLayout, realVariety } from "@/lib/plan/seedtime";

const bed = { id: "b", x: 50, y: 20, length: 90, width: 30, angle: 0 };
const planting = (id, start, length, begins, ends, extra) => ({ id, bedId: "b", start, length, from: 0, to: 30, begins, ends, ...extra });

describe("geometry", () => {
  it("measures along and across a bed at any angle", () => {
    expect(toBed(bed, { x: 5, y: 18.75 })).toEqual({ along: 0, across: 0 });
    for (const angle of [0, 30, 90, -45]) {
      const [a, , c] = bedCorners({ ...bed, angle });
      expect(toBed({ ...bed, angle }, a).along).toBeCloseTo(0, 1);
      expect(toBed({ ...bed, angle }, c).along).toBeCloseTo(90, 1);
      expect(Math.abs(toBed({ ...bed, angle }, c).across - 30)).toBeLessThan(0.2);
    }
  });
  it("keeps beds the right way up", () => {
    expect([0, 90, 180, -90, 135, 269].map(normalizeAngle)).toEqual([0, 90, 0, 90, -45, 89]);
  });
  it("draws beds in whole feet, the same in either direction", () => {
    const a = bedBetween({ x: 0, y: 0 }, { x: 45.3, y: 0 }, 30);
    expect(a).toMatchObject({ length: 45, width: 30, angle: 0 });
    expect(bedBetween({ x: 45.3, y: 0 }, { x: 0, y: 0 }, 30)).toEqual(a);
  });
  it("names copies in order", () => {
    expect(nextName("A7", ["A7", "A8"])).toBe("A9");
    expect(nextName("North", ["North"])).toBe("North 2");
  });
});

describe("occupancy", () => {
  const list = [planting("p", 0, 45, "2027-05-01", "2027-07-01"), planting("q", 60, 30, "2027-06-01", "2027-08-01")];
  it("finds gaps on a day", () => {
    expect(gapsOn(bed, list, "2027-06-15")).toEqual([{ start: 45, length: 15 }]);
    expect(gapsOn(bed, list, "2027-07-01")).toEqual([{ start: 0, length: 60 }]);
    expect(gapsOn(bed, [planting("s", 0.5, 89, "2027-05-01", "2027-07-01")], "2027-06-01")).toEqual([]);
    expect(feetUsed(bed, list, "2027-04-01")).toBe(0);
    expect(feetUsed(bed, list, "2027-06-15")).toBe(75);
  });
  it("warns only when space and time both overlap", () => {
    const base = list[0];
    const pair = (o) => findConflicts([base, { ...base, id: "z", ...o }]).length;
    expect(pair({})).toBe(1);
    expect(pair({ begins: "2027-07-01", ends: "2027-09-01" })).toBe(0);
    expect(pair({ start: 45 })).toBe(0);
    expect(pair({ start: 44 })).toBe(0); // neighbors drawn a foot into each other
    expect(pair({ start: 43.5 })).toBe(1);
    expect(pair({ bedId: "other" })).toBe(0);
    expect(findConflicts([{ ...base, to: 15 }, { ...base, id: "z", from: 15 }])).toEqual([]);
  });
});

describe("perennial beds", () => {
  it("goes by the name unless the bed says otherwise", () => {
    expect(["CN1", "CN2", "CN3", "AN5", "C2"].map((name) => isPerennial({ name }))).toEqual([true, true, false, false, false]);
    expect(isPerennial({ name: "CN4", perennial: true })).toBe(true);
  });
});

describe("Seedtime layout", () => {
  const rect = (x1, y1, x2, y2) => ({ segments: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map(([x, y]) => ({ start: { x: x * 120, y: y * 120 } })), rotation: 0 });
  const id = (kind, n) => btoa(`gid://seedtime/GardenPlan::${kind}/${n}`);
  const list = (...n) => ({ edges: n.map((node) => ({ node })), pageInfo: { hasNextPage: false } });
  const crop = { cropName: "Lettuce", title: "Lettuce - 02 - Dragoon", color: "#0f0", groundOccupationStart: "2026-05-01", groundOccupationEnd: "2026-06-01" };
  const file = (extra) => ({ data: { me: { primaryGarden: { gardenPlan: {
    groups: list({ id: id("Group", 9), name: "Section A", hidden: false }), landmarks: list({ id: id("Landmark", 3), name: "Shed", fillColor: "#797979", shape: rect(0, 0, 10, 10) }),
    plantingLocations: list({ id: id("PlantingLocation", 1), name: "A1", groupId: id("Group", 9), shape: rect(10, 10, 12.5, 55), plantingFormations: list({ id: id("PlantingFormation", 2), shape: rect(10.25, 10, 12.25, 32.5), gardenCrop: crop }) }), ...extra } } } } });
  it("reads beds that run up and down, with plantings in feet", () => {
    const out = readLayout(file());
    expect(out.beds).toEqual([{ id: "st-1", name: "A1", x: 11.25, y: 32.5, length: 45, width: 30, angle: 90, groupId: "st-9" }]);
    expect(out.plantings[0]).toMatchObject({ id: "st-2", bedId: "st-1", start: 0, length: 22.5, from: 3, to: 27, varietyName: "Dragoon", family: "Asteraceae" });
    expect(out.landmarks[0]).toMatchObject({ id: "st-3", name: "Shed" });
  });
  it("treats codes like R01A as no variety chosen", () => {
    expect(["R01A", "R01C", "Red Carpet", "R", undefined].map(realVariety)).toEqual(["", "", "Red Carpet", "R", ""]);
  });
  it("refuses a file that's cut short", () => {
    expect(() => readLayout(file({ plantingLocations: { edges: [], pageInfo: { hasNextPage: true } } }))).toThrow(/cut short/);
  });
});

describe("placing crops", () => {
  const row = (crop, extra = {}) => ({ id: "c", crop: { method: "transplant", dtm: 45, dtmFrom: "field", nurseryWeeks: 4, harvestWeeks: 2, yieldPerBedFoot: 4, presetId: "lettuce", ...crop }, own: {}, total: 360, bedFeet: 90, firstDate: "2027-06-05", lastDate: "2027-10-30", ...extra });
  const p = { start: 0, length: 90 };

  it("snaps only to halves, thirds and quarters of the bed", () => {
    expect([22, 30.9, 44, 60.5, 68].map((f) => snapEdge(f, 90, 1))).toEqual([22.5, 30, 45, 60, 67.5]);
    expect([18, 36, 54.3, 80].map((f) => snapEdge(f, 90, 1))).toEqual([18, 36, 54.3, 80]);
    expect(snapEdge(45.4, 90, 0)).toBe(45.4);
  });
  it("shrinks from either end and stays on the bed", () => {
    expect(resized(p, bed, "end", 44.2, 1)).toEqual({ start: 0, length: 45 });
    expect(resized(p, bed, "start", 60.3, 1)).toEqual({ start: 60, length: 30 });
    expect(resized(p, bed, "end", 500, 1)).toEqual({ start: 0, length: 90 });
    expect(resized({ start: 30, length: 30 }, bed, "end", 10, 1)).toEqual({ start: 30, length: 1 });
  });
  it("slides without changing length", () => {
    expect(slid({ start: 0, length: 30 }, bed, 29.5, 1)).toEqual({ start: 30, length: 30 });
    expect(slid({ start: 0, length: 20 }, bed, 24.6, 1)).toEqual({ start: 25, length: 20 }); // its end meets the half
    expect(slid({ start: 0, length: 20 }, bed, 200, 0)).toEqual({ start: 70, length: 20 });
  });
  it("keeps the same share on a bed of another length", () => {
    expect(scaledTo({ start: 45, length: 45 }, 90, { length: 45, width: 42 })).toEqual({ start: 22.5, length: 22.5, from: 0, to: 42 });
    expect([90, 45, 30, 33].map((n) => shareLabel(n, 90))).toEqual(["Full bed", "½", "⅓", ""]);
  });
  it("fills the whole bed, or the longest open stretch for those dates", () => {
    const early = planting("e", 0, 60, "2027-04-01", "2027-06-01");
    expect(spaceFor(bed, [], "2027-05-01", "2027-07-01")).toEqual({ start: 0, length: 90 });
    expect(spaceFor(bed, [early], "2027-05-01", "2027-07-01")).toEqual({ start: 60, length: 30 });
    expect(spaceFor(bed, [early], "2027-06-01", "2027-07-01")).toEqual({ start: 0, length: 90 });
    expect(spaceFor(bed, [{ ...early, length: 90 }], "2027-05-01", "2027-07-01")).toBeNull();
  });
  it("works out dates from demand, and frees the bed after the crop's own harvest", () => {
    expect(plantingDates(row(), null, "05-11", 2027)).toEqual({ seedingDate: "2027-03-24", begins: "2027-04-21", harvestStart: "2027-06-05", ends: "2027-06-19" });
    expect(plantingDates(row({}, { firstDate: null }), null, "05-11", 2027).begins).toBe("2027-05-11");
    expect(plantingDates(row({}, { own: { fieldDate: "2027-05-01" } }), { dtm: 50 }, "05-11", 2027)).toMatchObject({ seedingDate: "2027-04-03", begins: "2027-05-01", harvestStart: "2027-06-20" });
    expect(plantingDates(row({ method: "direct" }), null, "05-11", 2027).seedingDate).toBeNull();
  });
  it("moves and stretches timeline bars without crossing dates", () => {
    const d = { seedingDate: "2027-03-24", begins: "2027-04-21", harvestStart: "2027-06-05", ends: "2027-06-19" };
    expect(shiftDates(d, 7)).toEqual({ seedingDate: "2027-03-31", begins: "2027-04-28", harvestStart: "2027-06-12", ends: "2027-06-26" });
    expect(stretchDates(d, "end", -100)).toEqual({ ends: "2027-06-06" });
    expect(stretchDates(d, "start", 100)).toEqual({ seedingDate: "2027-04-20" });
    expect(stretchDates({ ...d, seedingDate: null }, "start", 3)).toEqual({ begins: "2027-04-24" });
    expect(dateProblem(d)).toBeNull();
    expect(dateProblem({ ...d, begins: "2027-06-10" })).toMatch(/order/);
  });
  it("tracks yield against the target, counting rows", () => {
    const pattern = { rows: 3, spacing: 8 };
    expect(progressFor(row(), [{ bedId: "b", length: 45, pattern }, { bedId: null, length: 45, pattern }])).toMatchObject({ feet: 45, feetLeft: 45, amount: 180, target: 360, met: false });
    expect(progressFor(row(), [{ bedId: "b", length: 90, pattern }]).met).toBe(true);
    expect(progressFor(row(), [{ bedId: "b", length: 45, pattern: { rows: 6, spacing: 8 } }]).amount).toBe(360);
  });
  it("updates seed needs from what's placed", () => {
    const pattern = { rows: 3, spacing: 8 };
    const v = { id: "v", cropId: "c", name: "Dragoon", seasons: { 2027: { share: null } }, seed: {} };
    const r = { ...row(), pattern, lines: [{}] };
    const needed = (list) => buildSeedPlan([r], [v], [], 2027, list).lines[0].needed;
    const on = (length, extra) => ({ cropId: "c", varietyId: "v", bedId: "b", length, pattern, ...extra });
    expect(needed([])).toBe(446);
    expect(needed([on(90)])).toBe(446);
    expect(needed([on(45)])).toBe(446); // half placed, half still estimated
    expect(needed([on(180)])).toBe(891); // more than required is counted in full
    expect(needed([on(90, { varietyId: null })])).toBe(446);
    expect(needed([on(90), on(45, { bedId: null })])).toBe(446);
  });
});
