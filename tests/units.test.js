import { describe, expect, it } from "vitest";
import { buildPlanRows, demandSummary } from "@/lib/plan/demand";
import { progressFor } from "@/lib/plan/plantings";
import { findPreset, newCrop, PRESETS } from "@/lib/plan/presets";
import { pastVarieties } from "@/lib/plan/seedtime";
import { changeUnit, conversionAnswer, conversionQuestion, factorTo, unitFactor, withConversion } from "@/lib/plan/units";

const demand = [
  { outlet: "Restaurant", quantity: 100, unit: "lb", basis: "season", price: 2 },
  { outlet: "Market", quantity: 200, unit: "bunch", basis: "season", price: 3 },
];

describe("preferred unit", () => {
  it("adds bunches and pounds once the bunch weight is known", () => {
    const before = demandSummary({ unit: "lb" }, demand);
    expect(before).toMatchObject({ total: 100, uncounted: { bunch: 200 }, minPrice: 2, maxPrice: 2 });
    const after = demandSummary({ unit: "lb", conversions: { bunch: 0.75 } }, demand);
    expect(after).toMatchObject({ total: 250, uncounted: {}, issues: [], minPrice: 2, maxPrice: 4 });
  });
  it("gives the same demand and bed-feet whichever unit is preferred", () => {
    const lb = { id: "c", name: "Carrots", unit: "lb", conversions: { bunch: 0.75 }, yieldPerBedFoot: 3 };
    const bunch = { ...lb, ...changeUnit(lb, "bunch", factorTo(lb, "bunch")) };
    const lines = demand.map((d) => ({ ...d, cropId: "c", season: 2027 }));
    const [a] = buildPlanRows([lb], lines, 2027);
    const [b] = buildPlanRows([bunch], lines, 2027);
    expect(bunch.yieldPerBedFoot).toBe(4);
    expect(b.total).toBeCloseTo(250 / 0.75, 3);
    expect(b.bedFeet).toBeCloseTo(a.bedFeet, 3);
    const back = { ...bunch, ...changeUnit(bunch, "lb", factorTo(bunch, "lb")) };
    expect(back.yieldPerBedFoot).toBeCloseTo(3, 5);
    expect(back.conversions.bunch).toBeCloseTo(0.75, 5);
  });
  it("always asks for the weight of a bunch", () => {
    expect(conversionQuestion("bunch", "lb")).toMatchObject({ one: "bunch", other: "lb" });
    expect(conversionQuestion("lb", "bunch")).toMatchObject({ one: "bunch", other: "lb" });
    const radish = { unit: "bunch", conversions: withConversion({ unit: "bunch" }, "lb", 0.6) };
    expect(conversionAnswer(radish, "lb")).toBe(0.6);
    expect(unitFactor("lb", "bunch", radish.conversions)).toBeCloseTo(1 / 0.6, 6);
    expect(unitFactor("oz", "bunch", radish.conversions)).toBeCloseTo(1 / 9.6, 6);
    expect(withConversion(radish, "lb", null)).toEqual({});
  });
  it("doesn't call a target met while some demand can't be counted", () => {
    const row = { crop: { yieldPerBedFoot: 1 }, bedFeet: 100, total: 100, uncounted: { bunch: 200 } };
    const beds = [{ bedId: "a", length: 100 }];
    expect(progressFor(row, beds).met).toBe(false);
    expect(progressFor({ ...row, uncounted: {} }, beds).met).toBe(true);
  });
  it("starts new crops in the unit chosen on the presets page", () => {
    const presets = PRESETS.map((p) => (p.id === "carrot" ? { ...p, unitChosen: true, conversions: { bunch: 0.75 } } : p));
    expect(newCrop({ name: "Carrots", unit: "bunch", yieldPerBedFoot: 4 }, presets)).toMatchObject({ unit: "lb", yieldPerBedFoot: 3, conversions: { bunch: 0.75 } });
    expect(newCrop({ name: "Carrots", unit: "bunch", yieldPerBedFoot: 4 })).toMatchObject({ unit: "bunch", yieldPerBedFoot: 4 });
    expect(findPreset("Carrots").id).toBe("carrot");
  });
});

it("offers varieties grown before, and unclear ones to every crop they could be", () => {
  const crops = [{ id: "bell", name: "Bell Peppers", presetId: "pepper" }, { id: "hot", name: "Hot Peppers", presetId: "pepper" }, { id: "kale", name: "Kale", presetId: "kale" }];
  const preset = findPreset("Peppers").id;
  crops[0].presetId = crops[1].presetId = preset;
  const past = pastVarieties([
    { cropName: "Peppers", varietyName: "Carmen" }, { cropName: "Peppers", varietyName: "Carmen (F1)" }, { cropName: "Kale", varietyName: "R01A" },
    { cropName: "kale transplants", varietyName: "Winterbor" },
  ], crops);
  expect(past.get("bell")).toEqual(["Carmen"]);
  expect(past.get("hot")).toEqual(["Carmen"]);
  expect(past.get("kale")).toEqual(["Winterbor"]);
});
