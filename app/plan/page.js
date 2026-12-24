"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { deleteField } from "firebase/firestore";
import Cell from "@/components/plan/Cell";
import ColorPicker from "@/components/plan/ColorPicker";
import { Conversion, UnitSelect } from "@/components/plan/PreferredUnit";
import Varieties from "@/components/plan/Varieties";
import { PLAN } from "@/lib/config";
import { formatDay } from "@/lib/plan/dates";
import { buildPlanRows } from "@/lib/plan/demand";
import { matchKey } from "@/lib/plan/names";
import { newCrop } from "@/lib/plan/presets";
import { progressFor, seasonOf } from "@/lib/plan/plantings";
import { buildSeedPlan } from "@/lib/plan/seeds";
import { pastVarieties } from "@/lib/plan/seedtime";
import { unitFactor } from "@/lib/plan/units";
import { formatAmount } from "@/lib/orders";
import { planSettings, save, usePlanData } from "@/lib/plan/usePlanData";

const fmt = (n, digits = 1) => (n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: digits }));
const money = (n) => `$${n.toFixed(2)}`;
const METHODS = [["direct", "Direct seed"], ["transplant", "Transplant"]];
const DTM_FROM = [["seeding", "Seeding"], ["field", "Transplanting"]];
const outletNames = (r) => [...new Set(r.lines.map((l) => l.outlet))];

const saveCrop = (row, field, value) =>
  save("update", PLAN.crops, row.id, { [field]: value, estimated: (row.crop.estimated || []).filter((f) => f !== field) });
const saveSeason = (row, season, field, value) =>
  save("update", PLAN.crops, row.id, { [`seasons.${season}.${field}`]: value ?? deleteField() });

const saveUnits = (row) => (changes) => save("update", PLAN.crops, row.id, changes);
// Units outlets use that need the farm's own conversion (oz to lb is already known).
const unitsToConvert = (r) => [...new Set([...r.lines.map((l) => l.unit), ...Object.keys(r.crop.conversions || {})])]
  .filter((u) => u && r.crop.unit && u !== r.crop.unit && (r.crop.conversions?.[u] || !unitFactor(u, r.crop.unit)));
const uncounted = (r) => Object.entries(r.uncounted).map(([u, n]) => formatAmount(Math.round(n * 10) / 10, u)).join(" + ");

const cropCell = (field, label, props = {}) => ({
  id: field, label, sort: (r) => r.crop[field],
  render: (r) => (
    <span className="cell-wrap">
      <Cell label={`${label} for ${r.crop.name}`} value={r.crop[field]} onSave={(v) => saveCrop(r, field, v)} {...props} />
      {r.crop.estimated?.includes(field) && <span className="est" title="Starting estimate. Type your own number to replace it.">est.</span>}
    </span>
  ),
});
const patternCell = (field, label) => ({
  id: field, label, sort: (r) => r.pattern?.[field],
  render: (r) => (
    <span className="cell-wrap">
      <Cell type="number" label={`${label} for ${r.crop.name}`} value={r.pattern?.[field]}
        onSave={(v) => save("update", PLAN.crops, r.id, { "patterns.30": { rows: r.pattern?.rows ?? null, spacing: r.pattern?.spacing ?? null, [field]: v } })} />
      {r.pattern?.estimated && <span className="est" title="Starting value. Type your own number to replace it.">est.</span>}
    </span>
  ),
});
const seasonNumber = (field, label) => ({
  id: field, label, sort: (r) => r.own[field],
  render: (r, season) => <Cell type="number" label={`${label} for ${r.crop.name}`} value={r.own[field]} onSave={(v) => saveSeason(r, season, field, v)} />,
});
// Typed dates are kept. A calculated date is only offered as a button.
const dateCell = (field, label) => ({
  id: field, label, sort: (r) => r.own[field] || r.suggested[field],
  render: (r, season) => (
    <span className="cell-wrap">
      <Cell type="date" label={`${label} for ${r.crop.name}`} value={r.own[field]} onSave={(v) => saveSeason(r, season, field, v)} />
      {!r.own[field] && r.suggested[field] && (
        <button className="suggest" title={`Use the calculated date, ${formatDay(r.suggested[field], true)}`} onClick={() => saveSeason(r, season, field, r.suggested[field])}>
          {formatDay(r.suggested[field])}?
        </button>
      )}
    </span>
  ),
});

const GROUPS = [
  { id: "crop", label: "Crop", columns: [cropCell("family", "Family"), cropCell("method", "Method", { options: METHODS })] },
  {
    id: "demand", label: "Demand", columns: [
      { id: "total", label: "Total needed", num: true, sort: (r) => r.total, render: (r) => (r.lines.length ? <><strong>{fmt(r.total)} {r.crop.unit}</strong>{uncounted(r) && <div className="small uncounted">+ {uncounted(r)} not counted</div>}</> : "—") },
      { id: "unit", label: "Preferred unit", sort: (r) => r.crop.unit, render: (r) => <UnitSelect item={r.crop} onSave={saveUnits(r)} /> },
      { id: "convert", label: "Conversions", sort: (r) => Object.keys(r.uncounted).length || null, render: (r) => unitsToConvert(r).map((u) => <Conversion key={u} item={r.crop} unit={u} onSave={saveUnits(r)} />) },
      { id: "outlets", label: "Outlets", sort: (r) => outletNames(r).join(", "), render: (r) => outletNames(r).join(", ") || "—" },
      { id: "dates", label: "Wanted", sort: (r) => r.firstDate, render: (r) => (r.firstDate ? `${formatDay(r.firstDate)} – ${formatDay(r.lastDate) || "?"}` : "—") },
      { id: "price", label: "Price per unit", num: true, sort: (r) => r.maxPrice, render: (r) => (r.maxPrice == null ? "—" : r.minPrice === r.maxPrice ? money(r.maxPrice) : `${money(r.minPrice)}–${money(r.maxPrice)}`) },
    ],
  },
  {
    id: "space", label: "Space", columns: [
      cropCell("yieldPerBedFoot", "Yield / bed-ft", { type: "number" }),
      {
        id: "bedFeet", label: "Bed-feet required", sort: (r) => r.bedFeet,
        render: (r, season) => (
          <span className="cell-wrap">
            <Cell type="number" label={`Bed-feet required for ${r.crop.name}`} value={r.bedFeet == null ? null : Math.round(r.bedFeet * 10) / 10} onSave={(v) => saveSeason(r, season, "bedFeetOverride", v)} />
            {r.bedFeetOverridden && <button className="suggest" title="Go back to the calculated number" onClick={() => saveSeason(r, season, "bedFeetOverride", null)}>reset</button>}
          </span>
        ),
      },
      { id: "placed", label: "Placed on beds", num: true, sort: (r) => r.progress.feet, render: (r) => <>{r.progress.met && "✓ "}{fmt(r.progress.feet, 0)} ft</> },
      { id: "left", label: "Still to place", num: true, sort: (r) => r.progress.feetLeft, render: (r) => <>{r.progress.feetLeft == null ? "—" : `${fmt(Math.ceil(r.progress.feetLeft), 0)} ft`} <Link href={`/beds?crop=${encodeURIComponent(r.id)}`}>Place</Link></> },
    ],
  },
  {
    id: "layout", label: "Layout (30\" bed)", columns: [
      patternCell("rows", "Rows"), patternCell("spacing", "Inches apart"),
      { id: "varieties", label: "Varieties", sort: (r) => r.varieties.map((l) => l.variety.name).join(", "), render: (r) => <span className="truncate" title={r.varieties.map((l) => l.variety.name).join(", ")}>{r.varieties.map((l) => l.variety.name).join(", ") || "—"}</span> },
    ],
  },
  {
    id: "timing", label: "Timing", columns: [
      cropCell("dtm", "Days to maturity", { type: "number" }),
      cropCell("dtmFrom", "Counted from", { options: DTM_FROM }),
      cropCell("nurseryWeeks", "Weeks in nursery", { type: "number" }),
      cropCell("harvestWeeks", "Harvest weeks", { type: "number" }),
      seasonNumber("successions", "Successions"),
      seasonNumber("intervalDays", "Days between"),
    ],
  },
  { id: "dates", label: "Dates", columns: [dateCell("seedingDate", "Seeding"), dateCell("fieldDate", "Planting / transplanting"), dateCell("harvestStart", "Harvest starts"), dateCell("harvestEnd", "Harvest ends")] },
];

function compare(a, b) {
  const blank = (v) => v == null || v === "";
  if (blank(a) || blank(b)) return blank(a) - blank(b);
  return typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
}

export default function PlanPage() {
  const { data, error } = usePlanData(["crops", "demand", "settings", "presets", "varieties", "plantings"]);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [show, setShow] = useState("all");
  const [hidden, setHidden] = useState([]);
  const [sort, setSort] = useState({ id: "name", dir: 1 });
  const [open, setOpen] = useState(null);

  const settings = planSettings(data?.settings);
  const season = settings.season;
  const rows = useMemo(() => {
    if (!data) return [];
    const plain = buildPlanRows(data.crops, data.demand, season);
    const mine = data.plantings.filter((p) => seasonOf(p) === season);
    const { lines } = buildSeedPlan(plain, data.varieties, [], season, mine);
    return plain.map((r) => ({ ...r, varieties: lines.filter((l) => l.row.id === r.id), progress: progressFor(r, mine.filter((p) => p.cropId === r.id)) }));
  }, [data, season]);
  const past = useMemo(() => (data ? pastVarieties(data.plantings, data.crops) : new Map()), [data]);
  const groups = GROUPS.filter((g) => !hidden.includes(g.id));

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading crop plan…</p>;

  const term = search.trim().toLowerCase();
  const sorter = sort.id === "name" ? (r) => r.crop.name : GROUPS.flatMap((g) => g.columns).find((c) => c.id === sort.id).sort;
  const shown = rows
    .filter((r) => {
      if (type && r.crop.type !== type) return false;
      if (show === "demand" && !r.lines.length) return false;
      if (show === "issues" && !needsAttention(r)) return false;
      return !term || [r.crop.name, r.crop.family, ...outletNames(r), ...r.varieties.map((l) => l.variety.name)].some((v) => String(v || "").toLowerCase().includes(term));
    })
    .sort((a, b) => {
      const [x, y] = [sorter(a), sorter(b)];
      const empties = (x == null || x === "") !== (y == null || y === "");
      return compare(x, y) * (empties ? 1 : sort.dir) || a.crop.name.localeCompare(b.crop.name);
    });

  const wanted = rows.filter((r) => r.lines.length);
  const issues = wanted.filter(needsAttention).length;
  const saveSettings = (field, value) => value && save("set", PLAN.settings, "main", { season, lastFrost: settings.lastFrost, firstFrost: settings.firstFrost, [field]: value });

  const addCrop = () => {
    const name = prompt("Crop name (for example Carrots)")?.trim();
    if (!name) return;
    const id = matchKey(name);
    if (data.crops.some((c) => c.id === id || matchKey(c.name) === id)) return alert("That crop is already in the plan.");
    save("set", PLAN.crops, id, newCrop({ name }, data.presets));
  };
  const header = (id, label) => (
    <button className="sort" onClick={() => setSort({ id, dir: sort.id === id ? -sort.dir : 1 })}>
      {label}{sort.id === id ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
    </button>
  );
  const ariaSort = (id) => (sort.id === id ? (sort.dir > 0 ? "ascending" : "descending") : undefined);

  return (
    <>
      <div className="stats">
        <div className="stat"><div className="stat-value">{wanted.length}</div><div className="stat-label">Crops with demand</div></div>
        <div className="stat"><div className="stat-value">{fmt(wanted.reduce((s, r) => s + (r.bedFeet || 0), 0), 0)}</div><div className="stat-label">Bed-feet required</div></div>
        <div className="stat"><div className="stat-value">{issues}</div><div className="stat-label">Need attention</div></div>
      </div>

      <div className="toolbar">
        <label className="field"><span>Season</span>
          <select value={season} onChange={(e) => saveSettings("season", Number(e.target.value))}>
            {[season - 1, season, season + 1].map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
        <label className="field"><span>Last frost</span>
          <Cell type="date" label="Last spring frost" value={`${season}-${settings.lastFrost}`} onSave={(v) => saveSettings("lastFrost", v?.slice(5))} />
        </label>
        <label className="field"><span>First frost</span>
          <Cell type="date" label="First fall frost" value={`${season}-${settings.firstFrost}`} onSave={(v) => saveSettings("firstFrost", v?.slice(5))} />
        </label>
        <input type="search" aria-label="Search crops" placeholder="Search crop, variety, outlet…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Crop type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option><option value="vegetable">Vegetables</option><option value="herb">Herbs</option><option value="flower">Flowers</option>
        </select>
        <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="all">All crops</option><option value="demand">With demand</option><option value="issues">Need attention</option>
        </select>
        <button className="btn" onClick={addCrop}>Add crop</button>
      </div>

      <div className="chips" role="group" aria-label="Column groups">
        {GROUPS.map((g) => (
          <button key={g.id} className={hidden.includes(g.id) ? "chip" : "chip on"} aria-pressed={!hidden.includes(g.id)}
            onClick={() => setHidden(hidden.includes(g.id) ? hidden.filter((h) => h !== g.id) : [...hidden, g.id])}>{g.label}</button>
        ))}
      </div>

      {rows.length === 0 ? <p className="empty">No crops yet. Connect your outlet databases under Notion sync, or add a crop here.</p> : (
        <div className="table-scroll">
          <table className="plan-table">
            <thead>
              <tr><th className="sticky-col" />{groups.map((g) => <th key={g.id} colSpan={g.columns.length} className="group-head">{g.label}</th>)}</tr>
              <tr>
                <th className="sticky-col" aria-sort={ariaSort("name")}>{header("name", "Crop")}</th>
                {groups.flatMap((g) => g.columns).map((c) => <th key={c.id} aria-sort={ariaSort(c.id)}>{header(c.id, c.label)}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <Fragment key={r.id}>
                  <tr>
                    <th scope="row" className="sticky-col">
                      <span className="crop-head">
                      <ColorPicker label={`Color for ${r.crop.name}`} value={r.crop.color} onSave={(v) => saveCrop(r, "color", v)} />
                      <button className="row-toggle" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                        <span>{r.crop.name}</span>
                        {needsAttention(r) && <span className="warn" title={attention(r).join("\n")}>!</span>}
                      </button>
                      </span>
                    </th>
                    {groups.flatMap((g) => g.columns).map((c) => <td key={c.id} className={c.num ? "num" : ""}>{c.render(r, season)}</td>)}
                  </tr>
                  {open === r.id && (
                    <tr className="detail-row"><td colSpan={1 + groups.reduce((n, g) => n + g.columns.length, 0)}><CropDetail row={r} allDemand={data.demand} varieties={data.varieties} past={past.get(r.id)} season={season} /></td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="empty">No crops match.</p>}
        </div>
      )}
    </>
  );
}

const attention = (r) => (r.lines.length ? [...r.issues, ...(r.bedFeet == null ? ["No yield per bed-foot"] : [])] : []);
const needsAttention = (r) => attention(r).length > 0;

function CropDetail({ row, allDemand, varieties, past, season }) {
  const { crop } = row;
  const inUse = allDemand.some((d) => d.cropId === crop.id) || varieties.some((v) => v.cropId === crop.id);
  const problems = attention(row);
  return (
    <div className="crop-detail">
      {problems.length > 0 && <p className="notice">{problems.join(" · ")}</p>}
      <div className="toolbar">
        <label className="field"><span>Crop</span><Cell label="Crop name" value={crop.name} onSave={(v) => v && saveCrop(row, "name", v)} /></label>
        <label className="field grow"><span>Notes</span><Cell label="Notes" value={crop.notes} onSave={(v) => saveCrop(row, "notes", v || "")} /></label>
      </div>
      <Varieties row={row} lines={row.varieties} varieties={varieties} grown={past} season={season} />
      <h3>Demand</h3>
      {row.lines.length ? (
        <table className="pack-table">
          <thead><tr><th>Outlet</th><th>Quantity</th><th>Season total</th><th>Dates</th><th>Price</th><th /></tr></thead>
          <tbody>
            {row.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.outlet}</td>
                <td>{l.quantity == null ? "—" : `${fmt(l.quantity)} ${l.unit}${l.basis === "week" ? " / week" : ""}`}</td>
                <td>{l.issue || `${fmt(l.converted)} ${crop.unit}`}</td>
                <td>{l.beginDate ? `${formatDay(l.beginDate)} – ${formatDay(l.endDate) || "?"}` : "—"}</td>
                <td>{l.price == null ? "—" : `${money(l.price)}${l.unit ? ` / ${l.unit}` : ""}`}</td>
                <td>{l.url && <a href={l.url} target="_blank" rel="noreferrer">Open in Notion</a>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="muted">No outlet wants this crop this season.</p>}
      {!inUse && <button className="btn" onClick={() => confirm(`Delete ${crop.name} from the plan?`) && save("delete", PLAN.crops, row.id)}>Delete crop</button>}
    </div>
  );
}
