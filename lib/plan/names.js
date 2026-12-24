// Matching crop and variety names that people type slightly differently.
const singular = (w) => {
  if (w.length < 4 || /(ss|us|is)$/.test(w)) return w;
  if (/ies$/.test(w)) return `${w.slice(0, -3)}y`;
  if (/(oes|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
  return w.endsWith("s") ? w.slice(0, -1) : w;
};

const words = (s) =>
  String(s ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim().split(" ").filter(Boolean);

// "Tomatoes" → "tomato"
export const cropKey = (s) => words(s).map(singular).join("-");

// "Bolero (F1) Organic" → "bolero". F1/organic describe the seed, not the variety.
export const varietyKey = (s) => {
  const all = words(s);
  const kept = all.filter((w) => !["f1", "organic", "og", "pelleted"].includes(w));
  return (kept.length ? kept : all).join("-");
};

// Also the Firestore ID for new crops, so the same name can't create two rows.
// Demand is per crop, so crops leave the variety out; it's used for Varieties IDs.
export const matchKey = (crop, variety) => `${cropKey(crop)}--${varietyKey(variety) || "any"}`;

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

// Keys that look like typos of `key`, closest first.
export function similarKeys(key, others) {
  return others
    .filter((o) => o !== key)
    .map((o) => ({ o, d: editDistance(key, o) }))
    .filter(({ o, d }) => d <= Math.max(1, Math.floor(Math.min(key.length, o.length) / 8)))
    .sort((a, b) => a.d - b.d)
    .map(({ o }) => o);
}
