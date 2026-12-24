// What's in each bed and when. A planting is { bedId, start, length (ft), from, to
// (inches across the bed), begins, ends }. It holds its space from the day it's
// planted up to, but not including, the day it ends.
// Beds named like CN2 (section, N, number) are meant for native perennials, but only
// these are planted so far. The rest take annual crops until they're marked as
// perennial in Edit map. Perennial beds aren't open space for annual crops.
const NATIVE_BEDS = ["CN1", "CN2"];
export const isPerennial = (bed) => bed.perennial ?? NATIVE_BEDS.includes(bed.name);

export const isActive = (p, day) => p.begins <= day && day < p.ends;

const overlap = (a1, a2, b1, b2) => Math.min(a2, b2) - Math.max(a1, b1);

// Empty stretches of a bed on a day: [{ start, length }]. A narrow planting still
// uses its stretch, though another can be put beside it. Slivers under a foot are ignored.
const MIN_GAP = 1;
export const gapsOn = (bed, plantings, day) => openStretches(bed, plantings.filter((p) => isActive(p, day)));

// Stretches that stay empty for a whole period, from `begins` up to `ends`.
export const gapsBetween = (bed, plantings, begins, ends) => openStretches(bed, plantings.filter((p) => p.begins < ends && begins < p.ends));

function openStretches(bed, list) {
  const used = [...list].sort((a, b) => a.start - b.start);
  const gaps = [];
  let at = 0;
  for (const p of used) {
    if (p.start - at >= MIN_GAP) gaps.push({ start: at, length: p.start - at });
    at = Math.max(at, p.start + p.length);
  }
  if (bed.length - at >= MIN_GAP) gaps.push({ start: at, length: bed.length - at });
  return gaps;
}

export const feetUsed = (bed, plantings, day) => bed.length - gapsOn(bed, plantings, day).reduce((s, g) => s + g.length, 0);

// Pairs wanting the same space at the same time. Up to a foot along the bed or
// an inch across it is treated as touching, not overlapping.
export function findConflicts(plantings) {
  const byBed = new Map();
  for (const p of plantings) byBed.set(p.bedId, [...(byBed.get(p.bedId) || []), p]);
  const found = [];
  for (const [bedId, list] of byBed) {
    list.sort((a, b) => a.begins.localeCompare(b.begins));
    list.forEach((a, i) => {
      for (const b of list.slice(i + 1)) {
        if (b.begins >= a.ends) break;
        if (b.ends <= b.begins) continue;
        const feet = overlap(a.start, a.start + a.length, b.start, b.start + b.length);
        if (feet > 1 && overlap(a.from, a.to, b.from, b.to) > 1) {
          found.push({ bedId, a, b, feet, begins: b.begins, ends: a.ends < b.ends ? a.ends : b.ends });
        }
      }
    });
  }
  return found.sort((x, y) => x.begins.localeCompare(y.begins));
}
