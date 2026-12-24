"use client";

// Picks a variety: this season's, others saved, ones grown before, or a new name.
// onChange(id or null, ops): ops save the variety when it isn't chosen for the season yet.
import { varietyKey } from "@/lib/plan/names";
import { varietiesFor } from "@/lib/plan/seeds";
import { addVariety } from "./Varieties";

const NEW = "+new";
const PAST = "past:";

export default function VarietySelect({ cropId, season, varieties, past = [], value, onChange, blank }) {
  const chosen = varietiesFor(varieties, cropId, season);
  const saved = varieties.filter((v) => v.cropId === cropId);
  const others = saved.filter((v) => !chosen.includes(v)).sort((a, b) => a.name.localeCompare(b.name));
  const known = new Set(saved.map((v) => varietyKey(v.name)));
  const grown = past.filter((name) => !known.has(varietyKey(name)));

  const pick = (choice) => {
    if (!choice) return onChange(null, []);
    let name = saved.find((v) => v.id === choice)?.name;
    if (choice === NEW) name = prompt("Variety name")?.trim();
    else if (choice.startsWith(PAST)) name = choice.slice(PAST.length);
    if (!name) return;
    const op = addVariety(cropId, name, season, varieties);
    const id = saved.some((v) => v.id === choice) ? choice : op[2];
    const already = varieties.find((v) => v.id === id)?.seasons?.[season];
    onChange(id, already ? [] : [[op[0], op[1], id, op[3]]]);
  };
  const group = (label, list) => list.length > 0 && <optgroup label={label}>{list}</optgroup>;
  return (
    <select aria-label="Variety" value={value || ""} onChange={(e) => pick(e.target.value)}>
      <option value="">{blank}</option>
      {group(`Chosen for ${season}`, chosen.map((v) => <option key={v.id} value={v.id}>{v.name}</option>))}
      {group("Other saved varieties", others.map((v) => <option key={v.id} value={v.id}>{v.name}</option>))}
      {group("Grown before", grown.map((name) => <option key={name} value={PAST + name}>{name}</option>))}
      <option value={NEW}>Add a new variety…</option>
    </select>
  );
}
