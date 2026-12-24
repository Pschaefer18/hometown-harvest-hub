"use client";

// Details and editing for the selected bed or landmark.
import Cell from "@/components/plan/Cell";
import { formatDay } from "@/lib/plan/dates";
import { normalizeAngle, round } from "@/lib/plan/geometry";
import { gapsOn, isActive, isPerennial } from "@/lib/plan/occupancy";

const ft = (n) => `${round(n, 0.1)} ft`;

export default function BedPanel({ kind, item, groups, plantings, conflicts, day, editing, locked, onUpdate, onDuplicate, onDelete, onDay, onClose, crops, onFill }) {
  const bed = kind === "bed";
  const can = editing && !locked;
  const years = [...new Set(plantings.map((p) => p.begins.slice(0, 4)))].sort().reverse();
  const set = (field) => (value) => onUpdate({ [field]: value });
  return (
    <aside className="card bed-panel" aria-label={bed ? "Bed details" : "Landmark details"}>
      <div className="order-head">
        <h2 className="flush">{item.name || (bed ? "Unnamed bed" : "Landmark")}</h2>
        <button className="suggest" onClick={onClose}>Close</button>
      </div>
      {bed && !can && <p className="muted">{item.length} ft × {item.width}&quot; · {groups.find((g) => g.id === item.groupId)?.name || "No group"}{isPerennial(item) ? " · Native perennials" : ""}</p>}
      {editing && locked && <p className="notice">This layer is locked.</p>}
      {can && (
        <>
          <div className="toolbar">
            <label className="field"><span>Name</span><Cell label="Name" value={item.name} onSave={(v) => onUpdate({ name: v || "" })} /></label>
            {bed && <label className="field"><span>Length (ft)</span><Cell type="number" min={1} label="Length in feet" value={item.length} onSave={(v) => {
              if (!v) return;
              onUpdate({ length: v });
            }} /></label>}
            {bed && <label className="field"><span>Width (in)</span><Cell type="number" min={6} label="Width in inches" list="bed-widths" value={item.width} onSave={(v) => v && onUpdate({ width: v })} /></label>}
            {bed && <label className="field"><span>Angle (°)</span><Cell type="number" min={-360} label="Angle in degrees" value={item.angle} onSave={(v) => onUpdate({ angle: normalizeAngle(v || 0) })} /></label>}
            {!bed && <label className="field"><span>Color</span><input type="color" value={item.color} onChange={(e) => set("color")(e.target.value)} /></label>}
            <label className="field"><span>Group</span>
              <select value={item.groupId || ""} onChange={(e) => set("groupId")(e.target.value || null)}>
                <option value="">No group</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
          </div>
          {bed && <label className="toggle"><input type="checkbox" checked={isPerennial(item)} onChange={(e) => set("perennial")(e.target.checked)} /><span>Perennial bed (not open for annual crops)</span></label>}
          <datalist id="bed-widths"><option value="30" /><option value="40" /><option value="42" /></datalist>
          <div className="toolbar"><button className="btn" onClick={onDuplicate}>Duplicate</button><button className="btn" onClick={onDelete}>Delete</button></div>
        </>
      )}
      {bed && !editing && !isPerennial(item) && (
        <label className="field"><span>Fill this bed with</span>
          <select value="" onChange={(e) => e.target.value && onFill(e.target.value)}>
            <option value="">Pick a crop…</option>
            {crops.map((c) => <option key={c.id} value={c.id}>{c.name}{c.left ? ` (${c.left})` : ""}</option>)}
          </select>
        </label>
      )}
      {bed && (
        <>
          <h3>On {formatDay(day, true)}</h3>
          <ul className="items">
            {plantings.filter((p) => isActive(p, day)).sort((a, b) => a.start - b.start).map((p) => (
              <li key={p.id}><span><span className="swatch inline" style={{ background: p.color }} /> {p.label}</span><span className="muted small">{ft(p.start)} – {ft(p.start + p.length)}</span></li>
            ))}
            {gapsOn(item, plantings, day).map((g) => <li key={`gap${g.start}`}><span className="muted">{isPerennial(item) ? "Native perennials" : "Empty"}</span><span className="muted small">{ft(g.start)} – {ft(g.start + g.length)}</span></li>)}
          </ul>
          {conflicts.map((c) => (
            <p key={`${c.a.id}${c.b.id}`} className="notice">{c.a.label} and {c.b.label} overlap by {ft(c.feet)}, {formatDay(c.begins)} – {formatDay(c.ends, true)}. <button className="suggest" onClick={() => onDay(c.begins)}>Show</button></p>
          ))}
          <h3>History</h3>
          {!years.length && <p className="muted">Nothing planted here yet.</p>}
          {years.map((y) => (
            <div key={y}>
              <strong>{y}</strong>
              <ul className="items">
                {plantings.filter((p) => p.begins.startsWith(y)).sort((a, b) => a.begins.localeCompare(b.begins)).map((p) => (
                  <li key={p.id}><span>{p.label}<div className="muted small">{p.family || "Family unknown"}</div></span><button className="suggest" onClick={() => onDay(p.begins)}>{formatDay(p.begins)} – {formatDay(p.ends)}</button></li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </aside>
  );
}
