"use client";

// Picks last year's varieties out of the saved Seedtime file.
import { useState } from "react";
import { commit } from "@/lib/plan/usePlanData";
import { guessCrop, readVarieties } from "@/lib/plan/seedtime";
import { addVariety } from "./Varieties";

export default function SeedtimeVarieties({ crops, varieties, season }) {
  const [found, setFound] = useState(null);
  const [message, setMessage] = useState("");
  const sorted = [...crops].sort((a, b) => a.name.localeCompare(b.name));

  const read = async (file) => {
    if (!file) return;
    setMessage("");
    try {
      const list = readVarieties(JSON.parse(await file.text()), season - 1);
      setFound(list.map((v) => ({ ...v, cropId: guessCrop(v.crop, crops) || "" })));
    } catch (err) {
      setFound(null);
      setMessage(err instanceof SyntaxError ? "That file isn't readable JSON." : err.message);
    }
  };
  const chosen = (found || []).filter((f) => f.cropId);
  const add = async () => {
    try {
      // Leave varieties already chosen this season alone, including their percents.
      const ops = new Map(chosen.map((f) => addVariety(f.cropId, f.variety, season, varieties)).map((op) => [op[2], op]));
      for (const v of varieties) if (v.seasons?.[season]) ops.delete(v.id);
      await commit([...ops.values()]);
      setFound(null);
      setMessage(`Added ${ops.size} varieties to ${season}.`);
    } catch (err) {
      setMessage(`Couldn't save: ${err.message}`);
    }
  };

  return (
    <details className="card">
      <summary><strong>Bring in last year&apos;s varieties</strong></summary>
      <p className="muted small">Choose Documents/seed_inventory_files/data-2026-12.json. The file is read here in your browser; only the varieties you add are saved.</p>
      <input type="file" accept=".json,application/json" aria-label="Seedtime data file" onChange={(e) => read(e.target.files[0])} />
      {message && <p role="status" className="notice">{message}</p>}
      {found && (
        <>
          <p>{found.length} varieties from {season - 1}. Choose the {season} crop each belongs to, or leave it on Skip.</p>
          <div className="table-scroll short">
            <table className="plan-table">
              <thead><tr><th>In Seedtime</th><th>Variety</th><th>Use for</th></tr></thead>
              <tbody>
                {found.map((f, i) => (
                  <tr key={f.key}>
                    <td>{f.crop}</td><td>{f.variety}</td>
                    <td>
                      <select className="cell" aria-label={`Crop for ${f.variety}`} value={f.cropId} onChange={(e) => setFound(found.map((x, j) => (j === i ? { ...x, cropId: e.target.value } : x)))}>
                        <option value="">Skip</option>
                        {sorted.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn btn-primary" disabled={!chosen.length} onClick={add}>Add {chosen.length} varieties</button>
        </>
      )}
    </details>
  );
}
