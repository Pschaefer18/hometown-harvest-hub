"use client";

// Details for the selected planting. Pattern changes here affect this planting only.
import Cell from "@/components/plan/Cell";
import ColorPicker from "@/components/plan/ColorPicker";
import VarietySelect from "@/components/plan/VarietySelect";
import { formatDay } from "@/lib/plan/dates";
import { round } from "@/lib/plan/geometry";
import { dateProblem, shareLabel, SNAPS, standardFeet } from "@/lib/plan/plantings";
import { plantsIn, seedsNeeded } from "@/lib/plan/seeds";
import { patternOf, seedSettings } from "@/lib/plan/spacing";
import { formatAmount } from "@/lib/orders";

export default function PlantingPanel({ planting: p, bed, beds, crop, season, varieties, past, conflicts, onUpdate, onVariety, onBed, onSuccession, onSaveDefault, onColor, onRemove, onClose }) {
  const pattern = p.pattern || (crop && bed && patternOf(crop, bed.width)) || null;
  const normal = crop && patternOf(crop, bed?.width || 30);
  const same = normal && pattern && normal.rows === pattern.rows && normal.spacing === pattern.spacing && !!normal.staggered === !!pattern.staggered;
  const variety = varieties.find((v) => v.id === p.varietyId);
  const plants = plantsIn(p.length, pattern);
  const seeds = crop && seedsNeeded(p.length, pattern, seedSettings(crop, variety));
  const amount = crop?.yieldPerBedFoot > 0 ? round(standardFeet(crop, { ...p, pattern }) * crop.yieldPerBedFoot, 0.1) : null;
  const setPattern = (field) => (value) => onUpdate({ pattern: { rows: pattern?.rows ?? null, spacing: pattern?.spacing ?? null, staggered: !!pattern?.staggered, [field]: value } });
  const setDate = (field) => (value) => {
    const problem = dateProblem({ ...p, [field]: value });
    if (problem) return alert(problem);
    onUpdate({ [field]: value });
  };
  return (
    <aside className="card bed-panel" aria-label="Planting details">
      <div className="order-head">
        <h2 className="flush crop-head">{crop ? <ColorPicker label={`Color for ${crop.name}`} value={p.color} onSave={onColor} /> : <span className="swatch inline" style={{ background: p.color }} />} {p.label}</h2>
        <button className="suggest" onClick={onClose}>Close</button>
      </div>
      {conflicts.map((c) => <p key={`${c.a.id}${c.b.id}`} className="notice">Overlaps {c.a.id === p.id ? c.b.label : c.a.label} by {round(c.feet, 0.1)} ft, {formatDay(c.begins)} – {formatDay(c.ends)}.</p>)}
      <div className="toolbar">
        {crop && <label className="field"><span>Variety</span>
          <VarietySelect cropId={crop.id} season={season} varieties={varieties} past={past} value={p.varietyId} onChange={onVariety} blank={p.variety && !p.varietyId ? p.variety : "Not chosen"} />
        </label>}
        <label className="field"><span>Bed</span>
          <select value={p.bedId || ""} onChange={(e) => onBed(e.target.value || null)}>
            <option value="">Unplaced</option>{beds.map((b) => <option key={b.id} value={b.id}>{b.name || "Unnamed bed"}</option>)}
          </select>
        </label>
      </div>
      {bed && (
        <>
          <h3>Length {shareLabel(p.length, bed.length) && <span className="muted">· {shareLabel(p.length, bed.length)}</span>}</h3>
          <div className="chips">
            {SNAPS.slice(1).map(([f, text]) => {
              const length = round(f * bed.length);
              const start = Math.min(p.start, round(bed.length - length));
              return <button key={text} className={Math.abs(p.length - length) < 0.06 ? "chip on" : "chip"} onClick={() => onUpdate({ start, length })}>{text === "End" ? "Full" : text}</button>;
            })}
          </div>
          <div className="toolbar">
            <label className="field"><span>Feet long</span><Cell type="number" min={1} label="Planting length in feet" value={p.length} onSave={(v) => v && onUpdate({ length: Math.min(v, bed.length), start: Math.max(0, Math.min(p.start, round(bed.length - v))) })} /></label>
            <label className="field"><span>Starts at foot</span><Cell type="number" label="Planting start in feet" value={p.start} onSave={(v) => onUpdate({ start: Math.min(v || 0, round(bed.length - p.length)) })} /></label>
          </div>
        </>
      )}
      <ul className="items">
        <li><span>Plants</span><strong>{plants == null ? "Needs rows and spacing" : Math.ceil(plants).toLocaleString()}</strong></li>
        <li><span>Seeds to sow</span><strong>{seeds == null ? "—" : seeds.toLocaleString()}</strong></li>
        <li><span>Expected yield</span><strong>{amount == null ? "Needs a yield" : formatAmount(amount, crop.unit)}</strong></li>
      </ul>
      <h3>Dates</h3>
      <div className="toolbar">
        <label className="field"><span>Start in nursery</span><Cell type="date" label="Nursery date" value={p.seedingDate} onSave={setDate("seedingDate")} /></label>
        <label className="field"><span>Plant in bed</span><Cell type="date" label="Planting date" value={p.begins} onSave={setDate("begins")} /></label>
        <label className="field"><span>Harvest starts</span><Cell type="date" label="Harvest start date" value={p.harvestStart} onSave={setDate("harvestStart")} /></label>
        <label className="field"><span>Bed is free</span><Cell type="date" label="End date" value={p.ends} onSave={setDate("ends")} /></label>
      </div>
      <h3>Pattern {pattern && !same && <span className="muted">· changed for this planting</span>}</h3>
      <div className="toolbar">
        <label className="field"><span>Rows</span><Cell type="number" min={1} label="Rows in this planting" value={pattern?.rows} onSave={(v) => v && setPattern("rows")(Math.round(v))} /></label>
        <label className="field"><span>Inches apart</span><Cell type="number" min={0.1} label="Inches apart in this planting" value={pattern?.spacing} onSave={(v) => v && setPattern("spacing")(v)} /></label>
        <label className="toggle"><input type="checkbox" checked={!!pattern?.staggered} onChange={(e) => setPattern("staggered")(e.target.checked)} /><span>Staggered</span></label>
      </div>
      {crop && pattern?.rows && pattern.spacing && same && <p className="muted small">✓ This is the default for {crop.name} on {bed?.width || 30}&quot; beds.</p>}
      {pattern && !same && (
        <div className="toolbar">
          {crop && pattern.rows && pattern.spacing && <button className="btn btn-primary" onClick={() => onSaveDefault(pattern, bed?.width || 30)}>Make this the default</button>}
          {normal && <button className="btn" onClick={() => onUpdate({ pattern: { rows: normal.rows, spacing: normal.spacing, staggered: !!normal.staggered } })}>Reset to default</button>}
          {crop && <span className="muted small">The default fills new {bed?.width || 30}&quot; beds of {crop.name}. Beds already planted keep their spacing.</span>}
        </div>
      )}
      <div className="toolbar">
        {crop && <button className="btn" onClick={onSuccession}>Add succession</button>}
        <button className="btn" onClick={onRemove}>Delete planting</button>
      </div>
    </aside>
  );
}
