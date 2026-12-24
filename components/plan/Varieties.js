"use client";

// Varieties chosen to meet one crop's demand this season.
import { useState } from "react";
import { deleteField } from "firebase/firestore";
import Cell from "./Cell";
import { PLAN } from "@/lib/config";
import { formatDay } from "@/lib/plan/dates";
import { matchKey, varietyKey } from "@/lib/plan/names";
import { save } from "@/lib/plan/usePlanData";

export const addVariety = (cropId, name, season, all) => {
  const id = `${cropId}--${matchKey("", name).slice(2)}`;
  return all.some((v) => v.id === id)
    ? ["update", PLAN.varieties, id, { [`seasons.${season}`]: { share: null } }]
    : ["set", PLAN.varieties, id, { cropId, name: name.trim(), dtm: null, nurseryWeeks: null, seed: {}, seasons: { [season]: { share: null } } }];
};

export default function Varieties({ row, lines, varieties, grown = [], season }) {
  const [name, setName] = useState("");
  const chosen = new Set(lines.map((l) => varietyKey(l.variety.name)));
  const past = [...new Map([...grown, ...varieties.filter((v) => v.cropId === row.id).map((v) => v.name)].map((n) => [varietyKey(n), n]))].filter(([key]) => !chosen.has(key)).map(([, n]) => n);
  const add = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    save(...addVariety(row.id, name, season, varieties));
    setName("");
  };
  const update = (v, field) => (value) => save("update", PLAN.varieties, v.id, { [field]: value });
  const typed = lines.map((l) => l.variety.seasons[season].share);
  const sum = typed.reduce((a, b) => a + (b || 0), 0);

  return (
    <section>
      <h3>Varieties for {season}</h3>
      {lines.length > 0 && (
        <table className="pack-table">
          <thead><tr><th>Variety</th><th>% of crop</th><th>Bed-feet</th><th>Days to maturity</th><th>Weeks in nursery</th><th>Seed by</th><th /></tr></thead>
          <tbody>
            {lines.map(({ variety: v, feet, suggested }) => (
              <tr key={v.id}>
                <td>{v.name}</td>
                <td><Cell type="number" label={`Percent of crop for ${v.name}`} placeholder="even" value={v.seasons[season].share} onSave={update(v, `seasons.${season}.share`)} /></td>
                <td>{feet == null ? "—" : Math.round(feet * 10) / 10}</td>
                <td><Cell type="number" label={`Days to maturity for ${v.name}`} placeholder={String(row.crop.dtm ?? "")} value={v.dtm} onSave={update(v, "dtm")} /></td>
                <td><Cell type="number" label={`Weeks in nursery for ${v.name}`} placeholder={String(row.crop.nurseryWeeks ?? "")} value={v.nurseryWeeks} onSave={update(v, "nurseryWeeks")} /></td>
                <td>{formatDay(suggested.seedingDate) || "—"}</td>
                <td><button className="suggest" onClick={() => save("update", PLAN.varieties, v.id, { [`seasons.${season}`]: deleteField() })}>Not this year</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {lines.length > 0 && typed.every((s) => typeof s === "number") && sum !== 100 && <p className="notice">Percents add up to {sum}, so they&apos;re scaled to 100.</p>}
      <form className="toolbar" onSubmit={add}>
        <input className="cell boxed" aria-label={`Add a variety of ${row.crop.name}`} placeholder="Variety name…" list={`past-${row.id}`} value={name} onChange={(e) => setName(e.target.value)} />
        <datalist id={`past-${row.id}`}>{past.map((n) => <option key={n} value={n} />)}</datalist>
        <button className="btn" disabled={!name.trim()}>Add variety</button>
      </form>
    </section>
  );
}
