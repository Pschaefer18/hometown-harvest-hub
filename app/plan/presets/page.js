"use client";

import { useState } from "react";
import Cell from "@/components/plan/Cell";
import { PLAN } from "@/lib/config";
import { Conversion, UnitSelect } from "@/components/plan/PreferredUnit";
import { PRESETS } from "@/lib/plan/presets";
import { changeUnit, factorTo, isWeight, unitFactor } from "@/lib/plan/units";
import { commit, save, usePlanData } from "@/lib/plan/usePlanData";

const NUMBERS = [["dtm", "Days to maturity"], ["nurseryWeeks", "Weeks in nursery"], ["harvestWeeks", "Harvest weeks"], ["yieldPerBedFoot", "Yield / bed-ft"]];

const BUILT_IN = new Map(PRESETS.map((p) => [p.id, p.unit]));
// The unit to show a weight for: what the crop is counted in, or bunches.
const countUnit = (p) => [p.unit, ...Object.keys(p.conversions || {}), BUILT_IN.get(p.id)].find((u) => u && !isWeight(u)) || "bunch";

// Saves a preset's unit or conversion, and the same change on plan crops made from it.
function saveUnits(preset, changes, crops) {
  const next = { ...preset, ...changes };
  const ops = [["update", PLAN.presets, preset.id, { ...changes, unitChosen: true }]];
  const stuck = [];
  for (const crop of crops.filter((c) => c.presetId === preset.id)) {
    if (crop.unit === next.unit) {
      ops.push(["update", PLAN.crops, crop.id, { conversions: { ...crop.conversions, ...next.conversions } }]);
      continue;
    }
    const back = unitFactor(crop.unit, next.unit, next.conversions);
    const factor = factorTo(crop, next.unit) || back;
    if (!factor && crop.unit && crop.yieldPerBedFoot > 0) stuck.push(crop.name);
    else {
      const changed = changeUnit(crop, next.unit, factor);
      ops.push(["update", PLAN.crops, crop.id, { ...changed, conversions: { ...changed.conversions, ...next.conversions } }]);
    }
  }
  return commit(ops)
    .then(() => stuck.length && alert(`${stuck.join(", ")} kept the old unit because its yield can't be converted yet. Change it on the Master plan.`))
    .catch((err) => alert(`Couldn't save: ${err.message}`));
}

export default function PresetsPage() {
  const { data, error } = usePlanData(["presets", "crops"]);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading presets…</p>;

  const term = search.trim().toLowerCase();
  const shown = data.presets
    .filter((p) => (!type || p.type === type) && (!term || [p.name, p.family, ...(p.aliases || [])].some((v) => v.toLowerCase().includes(term))))
    .sort((a, b) => a.name.localeCompare(b.name));
  const edit = (p, field) => (value) => save("update", PLAN.presets, p.id, { [field]: value });

  return (
    <>
      <p className="muted small">
        New crops start with these values. They&apos;re general estimates, so check them against your seed packets.
        A weight is only needed for crops sold both by weight and by count.
        Preferred units and weights also change the matching crops already in your plan; other changes only affect new crops. Yields are per foot of a 30&quot; bed.
      </p>
      <div className="toolbar">
        <input type="search" aria-label="Search presets" placeholder="Search presets…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Crop type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option><option value="vegetable">Vegetables</option><option value="herb">Herbs</option><option value="flower">Flowers</option>
        </select>
      </div>
      <div className="table-scroll">
        <table className="plan-table">
          <thead><tr><th className="sticky-col">Crop</th><th>Family</th><th>Method</th><th>Counted from</th>{NUMBERS.map(([f, l]) => <th key={f}>{l}</th>)}<th>Preferred unit</th><th>Weight</th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="sticky-col">{p.name}{p.aliases?.length > 0 && <div className="muted small alias">{p.aliases.join(", ")}</div>}</th>
                <td><Cell label={`Family for ${p.name}`} value={p.family} onSave={edit(p, "family")} /></td>
                <td><Cell label={`Method for ${p.name}`} value={p.method} options={[["direct", "Direct seed"], ["transplant", "Transplant"]]} onSave={edit(p, "method")} /></td>
                <td><Cell label={`Days counted from for ${p.name}`} value={p.dtmFrom} options={[["seeding", "Seeding"], ["field", "Transplanting"]]} onSave={edit(p, "dtmFrom")} /></td>
                {NUMBERS.map(([f, l]) => <td key={f}><Cell type="number" label={`${l} for ${p.name}`} value={p[f]} onSave={edit(p, f)} /></td>)}
                <td><UnitSelect item={p} onSave={(changes) => saveUnits(p, changes, data.crops)} /></td>
                <td><Conversion optional item={p} unit={isWeight(p.unit) ? countUnit(p) : "lb"} onSave={(changes) => saveUnits(p, changes, data.crops)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="empty">No presets match.</p>}
      </div>
    </>
  );
}
