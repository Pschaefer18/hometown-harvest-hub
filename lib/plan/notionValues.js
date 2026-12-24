// Reads Notion property values into plain text, numbers and dates.
import { parseDay } from "./dates";
import { normalizeUnit } from "./units";

export const FIELDS = [
  { id: "crop", label: "Crop", required: true },
  { id: "quantity", label: "Quantity", required: true },
  { id: "unit", label: "Unit" },
  { id: "beginDate", label: "Begin date" },
  { id: "endDate", label: "End date" },
  { id: "price", label: "Price" },
  { id: "yieldPerBedFoot", label: "Yield per bed-foot (new crops)" }, // starting value only
];

const plain = (rich) => (rich || []).map((r) => r.plain_text ?? "").join("").trim();

// `relationTitles` maps related page IDs to titles, for crops stored as relations.
export function propText(prop, relationTitles = {}) {
  if (!prop) return "";
  switch (prop.type) {
    case "title": case "rich_text": return plain(prop[prop.type]);
    case "number": return prop.number == null ? "" : String(prop.number);
    case "select": case "status": return prop[prop.type]?.name || "";
    case "multi_select": return prop.multi_select.map((o) => o.name).join(", ");
    case "date": return prop.date?.start || "";
    case "formula": case "rollup": {
      const v = prop[prop.type];
      if (v?.type === "array") return v.array.map((x) => propText(x, relationTitles)).filter(Boolean).join(", ");
      if (v?.type === "date") return v.date?.start || "";
      const inner = v?.[v?.type];
      return inner == null || typeof inner === "object" ? "" : String(inner);
    }
    case "relation": return prop.relation.map((r) => relationTitles[r.id]).filter(Boolean).join(", ");
    default: return "";
  }
}

// "$3.50" → 3.5, "1,200" → 1200. "10-15" or "5 lb" → null: ambiguous, so it's reported.
export function propNumber(prop) {
  if (prop?.type === "number") return prop.number;
  const s = propText(prop).replace(/[$,\s]/g, "");
  return /^-?\d*\.?\d+$/.test(s) ? Number(s) : null;
}

function propDates(prop) {
  if (!prop) return {};
  const date = prop.type === "date" ? prop.date : prop.type === "formula" && prop.formula?.type === "date" ? prop.formula.date : null;
  if (date) return { start: parseDay(date.start), end: parseDay(date.end) };
  return { start: parseDay(propText(prop)), end: null };
}

const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const findProp = (page, id) =>
  id ? Object.values(page.properties || {}).find((p) => p.id === id || safeDecode(p.id) === safeDecode(id)) : undefined;

// One Notion page → one demand row, plus anything that needs fixing in Notion.
export function parseRow(page, source, relationTitles = {}) {
  const get = (field) => findProp(page, source.fields?.[field]);
  const problems = [];
  const crop = propText(get("crop"), relationTitles);

  const quantityProp = get("quantity");
  const quantity = propNumber(quantityProp);
  if (quantity == null) {
    const text = propText(quantityProp);
    problems.push(text ? `Quantity "${text}" isn't a plain number` : "No quantity");
  }

  const begin = propDates(get("beginDate"));
  const endProp = propDates(get("endDate"));
  const sameProp = source.fields?.endDate && source.fields.endDate === source.fields.beginDate;
  const beginDate = begin.start || null;
  const endDate = (source.fields?.endDate && !sameProp ? endProp.end || endProp.start : begin.end) || null;
  for (const [field, value] of [["beginDate", beginDate], ["endDate", endDate]]) {
    const text = propText(get(field));
    if (!value && text && !parseDay(text)) problems.push(`Couldn't read the date "${text}"`);
  }
  if (beginDate && endDate && endDate < beginDate) problems.push("End date is before begin date");
  if (source.basis === "week" && !(beginDate && endDate)) problems.push("Weekly quantity needs begin and end dates");

  return {
    id: page.id.replace(/-/g, ""),
    url: page.url || "",
    crop,
    quantity,
    unit: normalizeUnit(propText(get("unit"), relationTitles)) || source.defaultUnit || "",
    beginDate,
    endDate,
    price: propNumber(get("price")),
    yieldPerBedFoot: propNumber(get("yieldPerBedFoot")),
    problems,
  };
}

// First guess at the column for each field: best name match wins, dates only
// from date-like columns. The settings page shows the guess so it can be corrected.
const GUESSES = {
  crop: [/^crop/i, /crop|product|vegetable|item/i],
  quantity: [/quant|qty/i, /amount|target/i],
  unit: [/^units?$/i, /^(?!.*price).*unit/i],
  beginDate: [/begin|start|first/i, /date/i],
  endDate: [/\bend|finish|last/i, /date/i],
  price: [/price/i, /\$|cost/i],
  yieldPerBedFoot: [/yield.*(bed|foot|ft)/i],
};
export function guessFields(properties) {
  const fields = {};
  for (const { id } of FIELDS) {
    const usable = id.endsWith("Date") ? properties.filter((p) => ["date", "formula"].includes(p.type)) : properties;
    fields[id] = GUESSES[id].map((re) => usable.find((p) => re.test(p.name))).find(Boolean)?.id || "";
  }
  fields.crop ||= properties.find((p) => p.type === "title")?.id || "";
  return fields;
}

// "Target Supply (weekly)" is per week; anything else is taken as a season total.
export const guessBasis = (properties, fields) =>
  /week/i.test(properties.find((p) => p.id === fields.quantity)?.name || "") ? "week" : "season";
