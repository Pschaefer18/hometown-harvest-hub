"use client";

// The unit a crop is planned in, and how other units convert to it. Used for crops
// and for presets, which store both the same way.
import Cell from "./Cell";
import { changeUnit, conversionAnswer, conversionQuestion, factorTo, UNITS, withConversion } from "@/lib/plan/units";

// The fields to save for a new unit, or null if cancelled. A yield can't be carried
// over without knowing the conversion, so that's asked for first.
export function unitChange(item, to) {
  let factor = factorTo(item, to);
  if (!factor && item.unit && item.yieldPerBedFoot > 0) {
    const q = conversionQuestion(item.unit, to);
    const answer = prompt(`${item.name}: how many ${q.other} is 1 ${q.one}?\nIts yield per bed-foot will be converted too.`);
    if (answer == null) return null;
    const n = Number(answer);
    if (!(n > 0)) { alert("Type a number, such as 0.75"); return null; }
    factor = q.flip ? 1 / n : n;
  }
  return changeUnit(item, to, factor);
}

export function UnitSelect({ item, onSave }) {
  const units = [...new Set([...UNITS, ...(item.unit ? [item.unit] : [])])];
  return (
    <Cell label={`Preferred unit for ${item.name}`} value={item.unit} options={[...(item.unit ? [] : [["", "Choose…"]]), ...units.map((u) => [u, u])]}
      onSave={(to) => { const changes = to && unitChange(item, to); if (changes) onSave(changes); }} />
  );
}

// "1 bunch = [0.75] lb"
export function Conversion({ item, unit, onSave, optional }) {
  const q = conversionQuestion(unit, item.unit);
  const value = conversionAnswer(item, unit);
  return (
    <span className={`convert${value == null && !optional ? " missing" : ""}`}>1 {q.one} = <Cell type="number" label={`${q.other} per ${q.one} for ${item.name}`} placeholder="?" value={value}
      onSave={(v) => onSave({ conversions: withConversion(item, unit, v) })} /> {q.other}</span>
  );
}
