// Starting values by crop type. Covers the vegetable, flower and herb types a
// full-line seed catalog carries. These are general growing estimates, not any
// seed company's data: check days to maturity against your own seed packets.
//
// name | family | D direct / T transplant | days to maturity | S from seeding / F from
// field planting | weeks in nursery | harvest weeks | unit | yield per 30" bed-foot | other names
// Blank = no sensible default. Perennials use first-harvest timing.
import { cropKey } from "./names";
import { changeUnit, unitFactor } from "./units";

const VEGETABLES = `
Artichoke|Asteraceae|T|90|F|8|8|each||
Asparagus|Asparagaceae|T|730|F|10|6|lb||
Beans|Fabaceae|D|55|S|0|3|lb|0.5|Green Beans, Bush Beans, Pole Beans, Green Beans - Bush, Dry Beans
Beets|Amaranthaceae|D|55|S|0|4|lb|2|
Broccoli|Brassicaceae|T|60|F|5|2|lb|0.7|Broccolini
Brussels Sprouts|Brassicaceae|T|100|F|5|6|lb|1|
Burdock|Asteraceae|D|120|S|0|4|lb||Gobo
Cabbage|Brassicaceae|T|70|F|5|3|head|1.3|
Cardoon|Asteraceae|T|110|F|8|4|each||
Carrots|Apiaceae|D|70|S|0|4|lb|3|
Cauliflower|Brassicaceae|T|65|F|5|2|head|1.2|Romanesco
Celery|Apiaceae|T|85|F|10|4|head||
Celeriac|Apiaceae|T|100|F|10|6|lb||Celery Root
Chicory|Asteraceae|T|60|F|4|3|head|2.5|Radicchio, Endive, Escarole, Frisee
Chinese Cabbage|Brassicaceae|T|50|F|4|2|head|1.8|Napa Cabbage
Collards|Brassicaceae|T|55|F|5|12|bunch|1|
Corn|Poaceae|D|75|S|0|1|each|1.5|Sweet Corn, Popcorn
Cucumbers|Cucurbitaceae|T|50|F|3|6|lb|4|
Edamame|Fabaceae|D|80|S|0|2|lb|0.4|Soybean, Soybeans
Eggplant|Solanaceae|T|65|F|8|8|lb|2|
Fennel|Apiaceae|T|70|F|5|2|head|3|Bulb Fennel, Fennel Hearts
Garlic|Amaryllidaceae|D|270|S|0|2|head|5|
Ginger|Zingiberaceae|T|150|F|8|4|lb||
Gourds|Cucurbitaceae|D|100|S|0|3|each||
Greens|Brassicaceae|D|35|S|0|2|lb|0.5|Salad Mix, Mustard Greens, Mustard, Asian Greens
Arugula|Brassicaceae|D|30|S|0|2|lb|0.5|
Bok Choy|Brassicaceae|T|40|F|4|2|head|4|Pak Choi, Pac Choi, Joi Choi
Mizuna|Brassicaceae|D|35|S|0|2|lb|0.5|
Komatsuna|Brassicaceae|D|35|S|0|2|bunch||
Tatsoi|Brassicaceae|D|40|S|0|2|bunch||
Mache|Caprifoliaceae|D|50|S|0|2|lb||Corn Salad
Purslane|Portulacaceae|D|50|S|0|4|lb||
Horseradish|Brassicaceae|T|150|F|0|6|lb||
Husk Cherry|Solanaceae|T|70|F|7|8|pint||Ground Cherry
Kale|Brassicaceae|T|55|F|5|14|bunch|1|
Kalettes|Brassicaceae|T|110|F|5|6|lb||
Kohlrabi|Brassicaceae|T|45|F|4|2|each|3|
Leeks|Amaryllidaceae|T|95|F|10|8|lb|2|
Lettuce|Asteraceae|T|45|F|4|1.5|head|4|Head Lettuce, Lettuce Head, Romaine
Leaf Lettuce Mix|Asteraceae|D|30|S|0|2|lb|0.5|Lettuce Mix, Baby Lettuce, Bagged Lettuce, Lettuce Bagged, Salanova
Melons|Cucurbitaceae|T|80|F|3|3|lb|2|Cantaloupe, Muskmelon, Honeydew
Microgreens|Mixed|D|14|S|0|1|lb||
Okra|Malvaceae|T|55|F|5|8|lb|0.8|
Onions|Amaryllidaceae|T|100|F|9|3|lb|3.5|
Scallions|Amaryllidaceae|T|60|F|6|3|bunch|3|Bunching Onions, Green Onions
Parsnips|Apiaceae|D|115|S|0|8|lb|2|
Peas|Fabaceae|D|60|S|0|3|lb|0.4|Snap Peas, Snow Peas, Shelling Peas
Peppers|Solanaceae|T|75|F|8|9|lb|2|Sweet Peppers, Hot Peppers, Bell Peppers
Potatoes|Solanaceae|D|95|S|0|4|lb|2.2|
Pumpkins|Cucurbitaceae|T|100|F|3|4|each||
Radishes|Brassicaceae|D|28|S|0|1.5|bunch|2|Radish, Daikon
Rutabagas|Brassicaceae|D|95|S|0|6|lb|2|
Salsify|Asteraceae|D|120|S|0|6|lb||
Scorzonera|Asteraceae|D|120|S|0|6|lb||
Shallots|Amaryllidaceae|T|100|F|9|3|lb|2|
Shoots|Mixed|D|14|S|0|1|lb||Pea Shoots, Sunflower Shoots
Spinach|Amaranthaceae|D|40|S|0|2|lb|0.5|
Sprouts|Mixed|D|5|S|0|1|lb||
Summer Squash|Cucurbitaceae|T|50|F|3|7|lb|3|Yellow Squash, Patty Pan
Winter Squash|Cucurbitaceae|T|95|F|3|3|lb|2.5|Butternut, Butternut Squash, Acorn Squash, Delicata, Delicata Squash, Kabocha, Kabocha Squash, Spaghetti Squash
Zucchini|Cucurbitaceae|T|50|F|3|7|lb|3|
Strawberries|Rosaceae|T|365|F|0|4|quart||
Sweet Potatoes|Convolvulaceae|T|100|F|0|3|lb|3.9|
Swiss Chard|Amaranthaceae|T|50|F|4|12|bunch|1|Chard
Tomatillos|Solanaceae|T|65|F|6|8|lb|3|
Tomatoes|Solanaceae|T|75|F|6|9|lb|5|Slicing Tomatoes, Heirloom Tomatoes, Tomatoes - Indeterminate, Tomatoes - Determinate, Tomatoes (I), Tomatoes (D)
Cherry Tomatoes|Solanaceae|T|65|F|6|10|pint|4|Grape Tomatoes
Turmeric|Zingiberaceae|T|210|F|10|4|lb||
Turnips|Brassicaceae|D|45|S|0|3|lb|1.5|Salad Turnips, Hakurei
Watermelon|Cucurbitaceae|T|80|F|3|3|lb|3|
`;

const HERBS = `
Angelica|Apiaceae|T|365|F|10|6|bunch||
Anise Hyssop|Lamiaceae|T|80|F|8|8|bunch||
Basil|Lamiaceae|T|50|F|5|10|bunch|1.5|Genovese Basil, Thai Basil
Catnip|Lamiaceae|T|75|F|7|8|bunch||
Chamomile|Asteraceae|T|60|F|6|6|bunch||
Chervil|Apiaceae|D|50|S|0|3|bunch||
Chives|Amaryllidaceae|T|80|F|8|16|bunch||
Cilantro|Apiaceae|D|50|S|0|2|bunch|2|Coriander
Culinary Herbs|Mixed|T|75|F|7|10|bunch||
Cumin|Apiaceae|D|110|S|0|2|lb||
Cutting Celery|Apiaceae|T|70|F|9|8|bunch||
Dandelion|Asteraceae|D|50|S|0|4|bunch||
Dill|Apiaceae|D|50|S|0|3|bunch|2|
Leaf Fennel|Apiaceae|D|55|S|0|6|bunch||Fennel Leaf
Ginseng|Araliaceae|D|1825|S|0|4|lb||
Hyssop|Lamiaceae|T|80|F|8|8|bunch||
Lemon Balm|Lamiaceae|T|70|F|8|12|bunch||
Lemongrass|Poaceae|T|100|F|9|6|bunch||Lemon Grass
Lovage|Apiaceae|T|90|F|7|10|bunch||
Marjoram|Lamiaceae|T|75|F|8|10|bunch||
Mexican Mint Marigold|Asteraceae|T|80|F|7|8|bunch||
Mint|Lamiaceae|T|75|F|9|14|bunch||Peppermint, Spearmint
Oregano|Lamiaceae|T|80|F|8|14|bunch||
Parsley|Apiaceae|T|70|F|8|14|bunch|1.5|
Rosemary|Lamiaceae|T|100|F|12|12|bunch||
Rue|Rutaceae|T|85|F|8|8|bunch||
Saffron Crocus|Iridaceae|D|60|S|0|3|each||
Sage|Lamiaceae|T|80|F|8|14|bunch||
Salad Burnet|Rosaceae|T|70|F|6|10|bunch||
Saltwort|Amaranthaceae|T|50|F|5|6|bunch||Agretti
Savory|Lamiaceae|T|65|F|7|8|bunch||
Shiso|Lamiaceae|T|75|F|7|8|bunch||Perilla
Sorrel|Polygonaceae|T|60|F|5|14|bunch||
Stevia|Asteraceae|T|90|F|10|6|bunch||
Tarragon|Asteraceae|T|80|F|8|12|bunch||
Thyme|Lamiaceae|T|85|F|9|14|bunch||
Valerian|Caprifoliaceae|T|365|F|8|4|bunch||
`;

const FLOWERS = `
Ageratum|Asteraceae|T|70|F|8|8|bunch||
Agrostemma|Caryophyllaceae|D|70|S|0|4|bunch||Corn Cockle
Alyssum|Brassicaceae|T|50|F|5|12|bunch||
Amaranthus|Amaranthaceae|T|70|F|5|7|bunch||Amaranth
Ammi|Apiaceae|D|70|S|0|4|bunch||False Queen Anne's Lace
Ammobium|Asteraceae|T|75|F|7|7|bunch||
Artemisia|Asteraceae|T|90|F|7|5|bunch||Sweet Annie
Asclepias|Apocynaceae|T|110|F|10|5|bunch||Butterfly Weed
Aster|Asteraceae|T|90|F|7|4|bunch||China Aster
Atriplex|Amaranthaceae|D|60|S|0|6|bunch||Orach
Ornamental Basil|Lamiaceae|T|65|F|6|9|bunch||
Bells of Ireland|Lamiaceae|T|90|F|9|4|bunch||
Borage|Boraginaceae|D|55|S|0|8|bunch||
Bupleurum|Apiaceae|D|65|S|0|3|bunch||
Calendula|Asteraceae|D|55|S|0|9|bunch||
Campanula|Campanulaceae|T|100|F|10|3|bunch||Bellflower
Carthamus|Asteraceae|D|95|S|0|2|bunch||Safflower
Celosia|Amaranthaceae|T|80|F|6|8|bunch||Cockscomb
Centaurea|Asteraceae|D|65|S|0|5|bunch||Bachelor's Button, Cornflower
Cerinthe|Boraginaceae|T|60|F|6|6|bunch||
Clarkia|Onagraceae|D|75|S|0|4|bunch||Godetia
Columbine|Ranunculaceae|T|365|F|10|4|bunch||
Cosmos|Asteraceae|T|65|F|5|10|bunch||
Craspedia|Asteraceae|T|95|F|9|8|bunch||Drumstick Flower, Billy Buttons
Ornamental Cress|Brassicaceae|D|75|S|0|2|bunch||
Crocus|Iridaceae|D|150|S|0|2|each||
Cynoglossum|Boraginaceae|D|65|S|0|4|bunch||Chinese Forget-me-not
Dahlia|Asteraceae|T|90|F|5|9|stem||
Daucus|Apiaceae|T|85|F|7|7|bunch||Queen Anne's Lace, Chocolate Lace Flower
Delphinium|Ranunculaceae|T|110|F|11|5|stem||
Dianthus|Caryophyllaceae|T|100|F|8|5|bunch||Sweet William, Carnation
Didiscus|Araliaceae|T|85|F|9|5|bunch||Blue Lace Flower
Digitalis|Plantaginaceae|T|110|F|10|3|stem||Foxglove
Dusty Miller|Asteraceae|T|90|F|11|10|bunch||
Echinacea|Asteraceae|T|365|F|9|8|bunch||Coneflower
Echinops|Asteraceae|T|365|F|8|5|bunch||Globe Thistle
Eryngium|Apiaceae|T|365|F|10|5|bunch||Sea Holly
Eucalyptus|Myrtaceae|T|120|F|12|8|bunch||
Euphorbia|Euphorbiaceae|T|85|F|6|5|bunch||Snow on the Mountain
Flower Mixes|Mixed|D|65|S|0|8|bunch||Flower Collections, Mixed Flowers
Geranium|Geraniaceae|T|100|F|13|10|each||Pelargonium
Gomphrena|Amaranthaceae|T|80|F|7|9|bunch||Globe Amaranth
Ornamental Grasses|Poaceae|D|80|S|0|6|bunch||
Gypsophila|Caryophyllaceae|D|50|S|0|2|bunch||Baby's Breath
Helipterum|Asteraceae|D|70|S|0|4|bunch||Paper Daisy
Hibiscus|Malvaceae|T|100|F|8|7|bunch||Roselle, Mahogany Splendor
Hyacinth Bean|Fabaceae|T|85|F|5|6|bunch||
Ornamental Kale|Brassicaceae|T|90|F|5|7|stem||Flowering Kale
Larkspur|Ranunculaceae|D|90|S|0|4|bunch||
Lavender|Lamiaceae|T|365|F|11|4|bunch||
Lisianthus|Gentianaceae|T|110|F|12|5|bunch||
Lupine|Fabaceae|T|365|F|7|3|stem||
Marigold|Asteraceae|T|65|F|6|11|bunch||
Matricaria|Asteraceae|T|80|F|8|6|bunch||Feverfew
Monarda|Lamiaceae|T|90|F|8|5|bunch||Bee Balm
Morning Glory|Convolvulaceae|D|80|S|0|8|each||
Mountain Mint|Lamiaceae|T|365|F|9|8|bunch||
Narcissus|Amaryllidaceae|D|180|S|0|3|bunch||Daffodil
Nasturtium|Tropaeolaceae|D|55|S|0|10|pint||
Nicotiana|Solanaceae|T|65|F|8|8|bunch||
Nigella|Ranunculaceae|D|65|S|0|3|bunch||Love-in-a-mist
Orlaya|Apiaceae|D|80|S|0|4|bunch||
Petunia|Solanaceae|T|60|F|11|14|each||
Phacelia|Boraginaceae|D|60|S|0|4|bunch||
Phlox|Polemoniaceae|T|65|F|6|6|bunch||
Poppy|Papaveraceae|D|75|S|0|3|bunch||Poppies, Iceland Poppy
Portulaca|Portulacaceae|T|60|F|9|12|each||Moss Rose
Ranunculus|Ranunculaceae|T|90|F|4|5|bunch||
Rudbeckia|Asteraceae|T|95|F|9|8|bunch||Black-Eyed Susan
Salvia|Lamiaceae|T|75|F|8|11|bunch||
Saponaria|Caryophyllaceae|D|60|S|0|2|bunch||
Scabiosa|Caprifoliaceae|T|85|F|5|9|bunch||Pincushion Flower, Starflower
Scarlet Runner Bean|Fabaceae|D|75|S|0|7|lb||
Snapdragon|Plantaginaceae|T|85|F|9|8|bunch||
Statice|Plumbaginaceae|T|85|F|8|8|bunch||
Stock|Brassicaceae|T|65|F|6|2|bunch||
Strawflower|Asteraceae|T|80|F|6|10|bunch||
Sunflowers|Asteraceae|D|60|S|0|1.5|stem||
Sweet Peas|Fabaceae|T|75|F|5|5|bunch||
Tithonia|Asteraceae|T|80|F|5|9|stem||Mexican Sunflower
Tulips|Liliaceae|D|180|S|0|2|stem||
Verbena|Verbenaceae|T|85|F|9|10|bunch||
Viola|Violaceae|T|55|F|11|9|pint||Pansy, Pansies
Wildflower Mixes|Mixed|D|70|S|0|10|bunch||Wildflowers
Xeranthemum|Asteraceae|D|80|S|0|4|bunch||
Yarrow|Asteraceae|T|120|F|9|7|bunch||Achillea
Zinnias|Asteraceae|T|65|F|4|11|bunch||
`;

const num = (s) => (s === "" ? null : Number(s));
const parse = (text, type) =>
  text.trim().split("\n").map((line) => {
    const [name, family, method, dtm, from, nursery, harvest, unit, yld, aliases] = line.split("|");
    return {
      id: cropKey(name),
      name,
      type,
      family,
      method: method === "T" ? "transplant" : "direct",
      dtm: num(dtm),
      dtmFrom: from === "S" ? "seeding" : "field",
      nurseryWeeks: num(nursery),
      harvestWeeks: num(harvest),
      unit,
      yieldPerBedFoot: num(yld),
      aliases: aliases ? aliases.split(",").map((a) => a.trim()) : [],
    };
  });

export const PRESETS = [...parse(VEGETABLES, "vegetable"), ...parse(HERBS, "herb"), ...parse(FLOWERS, "flower")];

const BUILT_IN = new Map(PRESETS.map((p) => [p.id, p]));

// Finds the preset for a crop name by exact name or alias, then by a trailing
// type word ("Sungold Cherry Tomatoes" → Cherry Tomatoes). Null if nothing fits.
export function findPreset(name, presets = PRESETS) {
  const key = cropKey(name);
  if (!key) return null;
  // Other names come from this file, so improvements reach presets already saved.
  const keysOf = (p) => [p.name, ...(BUILT_IN.get(p.id)?.aliases || p.aliases || [])].map(cropKey);
  const exact = presets.find((p) => cropKey(p.name) === key) || presets.find((p) => keysOf(p).includes(key));
  if (exact) return exact;
  let best = null;
  for (const p of presets) {
    for (const k of keysOf(p)) if (key.endsWith(`-${k}`) && k.length > (best?.length || 0)) best = { p, length: k.length };
  }
  return best?.p || null;
}

export const PRESET_FIELDS = ["family", "type", "method", "dtm", "dtmFrom", "nurseryWeeks", "harvestWeeks", "unit", "yieldPerBedFoot"];
// Yields measured on this farm, so they aren't marked as estimates.
const MEASURED_YIELDS = ["carrot", "onion", "sweet-potato", "potato"];
const COLORS = ["#2f7d4f", "#d9443b", "#e08a1e", "#7a4fb5", "#2a78c4", "#b5485d", "#6b8e23", "#c2a012", "#1d8f8a", "#8b5a2b"];

// A new Crops document with the preset's values copied in (then edited freely).
// The farm's own unit and yield from Notion win, then are converted if a preferred
// unit was chosen on the presets page and the conversion is known. A preset yield is only used when
// it's in the same unit: 3 lb per foot says nothing about 3 squash per foot.
export function newCrop({ name, unit = "", yieldPerBedFoot = null }, presets = PRESETS) {
  const preset = findPreset(name, presets);
  const crop = { name: name.trim(), conversions: {}, seasons: {}, notes: "", presetId: preset?.id || null };
  for (const f of PRESET_FIELDS) crop[f] = preset?.[f] ?? null;
  crop.type ||= "vegetable";
  crop.method ||= "transplant";
  crop.dtmFrom ||= "field";
  if (unit && unit !== crop.unit) crop.yieldPerBedFoot = null;
  crop.unit = unit || crop.unit || "";
  crop.estimated = preset ? ["dtm", "yieldPerBedFoot"].filter((f) => crop[f] != null && !(f === "yieldPerBedFoot" && MEASURED_YIELDS.includes(preset.id))) : [];
  if (yieldPerBedFoot > 0) {
    crop.yieldPerBedFoot = yieldPerBedFoot;
    crop.estimated = crop.estimated.filter((f) => f !== "yieldPerBedFoot");
  }
  if (preset && crop.unit === preset.unit) crop.conversions = { ...preset.conversions };
  else if (preset?.unitChosen) {
    const factor = unitFactor(crop.unit, preset.unit, preset.conversions);
    if (factor) Object.assign(crop, changeUnit(crop, preset.unit, factor), { conversions: { ...preset.conversions } });
  }
  crop.color = COLORS[[...cropKey(name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
  return crop;
}
