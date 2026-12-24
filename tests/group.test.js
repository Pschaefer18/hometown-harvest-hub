import { describe, expect, it } from "vitest";
import { groupMove } from "@/lib/plan/plantings";

// Four upright 90 ft beds 4 ft apart, three upright 45 ft beds above, three flat ones.
const beds = [
  ...[1, 2, 3, 4].map((n) => ({ id: `D${n}`, x: n * 4, y: 100, length: 90, width: 30, angle: 90 })),
  ...[1, 2, 3].map((n) => ({ id: `A${n}`, x: n * 4, y: 20, length: 45, width: 30, angle: 90 })),
  ...[1, 2, 3].map((n) => ({ id: `C${n}`, x: 200, y: n * 4, length: 90, width: 42, angle: 0 })),
];
const bed = (id) => beds.find((b) => b.id === id);
const crop = (id, bedId, more) => ({ id, bedId, start: 0, length: 90, from: 0, to: 30, ...more });
const two = [crop("a", "D1"), crop("b", "D2", { start: 45, length: 45 })];
const where = (moves) => moves?.map((m) => `${m.id}:${m.bedId}`).join(" ") ?? null;

describe("moving several plantings", () => {
  it("keeps their places around the one dragged", () => {
    expect(where(groupMove(two, two[0], bed("D3"), beds))).toBe("a:D3 b:D4");
    expect(where(groupMove(two, two[1], bed("D3"), beds))).toBe("a:D2 b:D3");
  });
  it("moves none if any would miss a bed", () => {
    expect(groupMove(two, two[0], bed("D4"), beds)).toBeNull();
    expect(groupMove(two, two[0], null, beds)).toBeNull();
    expect(groupMove([...two, crop("c", null)], two[0], bed("D2"), beds)).toBeNull();
  });
  it("scales to shorter beds and turns for beds running the other way", () => {
    expect(groupMove(two, two[0], bed("A1"), beds)).toMatchObject([{ bedId: "A1", start: 0, length: 45 }, { bedId: "A2", start: 22.5, length: 22.5 }]);
    const flat = groupMove(two, two[0], bed("C1"), beds);
    expect(where(flat)).toBe("a:C1 b:C2");
    expect(flat[0]).toMatchObject({ from: 0, to: 42 });
    expect(where(groupMove(two, two[0], bed("C3"), beds))).toBe("a:C3 b:C2");
  });
  it("slides along their own beds only while all fit", () => {
    const halves = [crop("a", "D1", { length: 45 }), crop("b", "D2", { length: 45 })];
    expect(groupMove(halves, halves[0], bed("D1"), beds, 20).map((m) => m.start)).toEqual([20, 20]);
    expect(groupMove(two, two[0], bed("D1"), beds, 20)).toBeNull();
  });
});
