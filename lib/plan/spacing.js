// Starting spacing and seeding rates for a 30" bed, by crop preset ID.
// Spacing follows the notes in the farm's Notion plan, then its 2026 layout.
//
// rows | inches in the row | seeds: "2c" = 2 per cell or spot, "25f" = 25 per
// foot of row | ordered by (default seeds) | plants from one of those units
const SPACING = `
arugula|5|0.5|40f
artichoke|1|36|1c
asparagus|1|12|1c|crown|1
basil|3|9|3c
bean|2|2|7f
beet|3|3|8f
bok-choy|3|8|1c
broccoli|2|18|1c
brussel-sprout|2|18|1c
cabbage|2|18|1c
carrot|5|1.5|25f
cauliflower|2|18|1c
celery|3|8|1c
cherry-tomato|1|18|1c
chicory|3|10|1c
chinese-cabbage|2|12|1c
cilantro|5|0.5|24f
collard|3|12|1c
corn|1|7|2c
cucumber|1|12|1c
dill|5|0.5|24f
edamame|3|2|7f
eggplant|2|18|1c
fennel|3|8|1c
garlic|3|6|1c|lb|50
ginger|2|8|1c|lb|8
kale|3|12|1c
kohlrabi|3|8|1c
komatsuna|4|2|12f
leaf-lettuce-mix|3|8|1c
leek|3|6|1c
lettuce|3|8|1c
melon|1|24|1c
mizuna|5|0.5|40f
okra|1|12|1c
onion|3|4|1c
parsley|3|8|2c
parsnip|3|3|15f
pea|2|2|12f
pepper|2|18|1c
potato|1|12|1c|lb|8
pumpkin|1|36|1c
radish|6|1.5|12f
rutabaga|3|6|6f
scallion|5|4|8c
shallot|3|6|1c
spinach|5|1|15f
strawberry|2|12|1c|plant|1
summer-squash|1|24|1c
sunflower|4|6|1c
sweet-potato|1|12|1c|slip|1
swiss-chard|3|12|1c
tomatillo|1|24|1c
tomato|1|18|1c
turmeric|2|8|1c|lb|8
turnip|4|3|10f
watermelon|1|36|1c
winter-squash|1|24|1c
zinnia|3|9|1c
zucchini|1|24|1c
`;

const DEFAULTS = new Map(
  SPACING.trim().split("\n").map((line) => {
    const [id, rows, spacing, rate, orderUnit = "seed", plantsPerUnit = "1"] = line.split("|");
    const n = parseFloat(rate);
    return [id, {
      pattern: { rows: Number(rows), spacing: Number(spacing) },
      seed: { ...(rate.endsWith("f") ? { method: "foot", perFoot: n } : { method: "cell", perCell: n }), orderUnit, plantsPerUnit: Number(plantsPerUnit) },
    }];
  })
);

export const SPACING_IDS = [...DEFAULTS.keys()];
export const ORDER_UNITS = ["seed", "lb", "oz", "plant", "slip", "crown", "bulb"];

// The crop's own pattern for a bed width, or the starting one for 30" beds. Never
// stretched to another width. `estimated` is true until it's been edited.
export function patternOf(crop, width = 30) {
  const own = crop.patterns?.[width];
  const start = width === 30 ? DEFAULTS.get(crop.presetId)?.pattern : null;
  if (!own && !start) return null;
  return { rows: own?.rows ?? start?.rows ?? null, spacing: own?.spacing ?? start?.spacing ?? null, staggered: !!own?.staggered, estimated: !own };
}

// Seed settings for a variety: its own values over the crop type's defaults.
export function seedSettings(crop, variety = {}) {
  const base = { method: "cell", perCell: 1, perFoot: null, orderUnit: "seed", plantsPerUnit: 1, overage: 10, ...DEFAULTS.get(crop.presetId)?.seed };
  const own = Object.fromEntries(Object.entries(variety.seed || {}).filter(([, v]) => v != null));
  return { ...base, ...own };
}
