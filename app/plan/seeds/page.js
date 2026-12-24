"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { increment } from "firebase/firestore";
import Cell from "@/components/plan/Cell";
import SeedtimeVarieties from "@/components/plan/SeedtimeVarieties";
import { PLAN } from "@/lib/config";
import { formatDay } from "@/lib/plan/dates";
import { buildPlanRows } from "@/lib/plan/demand";
import { seasonOf } from "@/lib/plan/plantings";
import { buildSeedPlan } from "@/lib/plan/seeds";
import { ORDER_UNITS } from "@/lib/plan/spacing";
import { commit, planSettings, save, usePlanData } from "@/lib/plan/usePlanData";

const fmt = (n) => (n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 1 }));
const money = (n) => (n == null ? "—" : `$${n.toFixed(2)}`);
const plural = (unit, n) => (n === 1 || ["lb", "oz"].includes(unit) ? unit : `${unit}s`);
const PILLS = { "to order": "pill-order", check: "pill-order", ordered: "pill-delivery", received: "pill-pickup", "in stock": "pill-pickup", "none needed": "pill-none" };

export default function SeedsPage() {
  const { data, error } = usePlanData(["crops", "demand", "settings", "varieties", "seedOrders", "plantings"]);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState("");
  const [details, setDetails] = useState(false);
  const season = planSettings(data?.settings).season;
  const plan = useMemo(
    () => (data ? buildSeedPlan(buildPlanRows(data.crops, data.demand, season), data.varieties, data.seedOrders, season, data.plantings.filter((p) => seasonOf(p) === season)) : null),
    [data, season]
  );
  if (error) return <p className="error">{error}</p>;
  if (!plan) return <p className="muted">Loading seed order…</p>;

  const term = search.trim().toLowerCase();
  const shown = plan.lines
    .filter((l) => (!show || l.status === show) && (!term || [l.row.crop.name, l.variety.name, l.supplier].some((v) => v.toLowerCase().includes(term))))
    .sort((a, b) => a.row.crop.name.localeCompare(b.row.crop.name) || a.variety.name.localeCompare(b.variety.name));
  const suppliers = [...new Set(shown.map((l) => l.supplier))].sort((a, b) => !a - !b || a.localeCompare(b));
  const names = [...new Set(data.varieties.map((v) => v.seed?.supplier).filter(Boolean))].sort();
  const cost = (lines) => lines.reduce((s, l) => s + (l.cost || 0), 0);
  const unpriced = plan.lines.filter((l) => l.packs > 0 && l.cost == null).length;
  const run = (ops) => commit(ops).catch((err) => alert(`Couldn't save: ${err.message}`));

  const order = (l) => run([["set", PLAN.seedOrders, l.orderId, {
    season, varietyId: l.id, status: "ordered", orderedAt: new Date().toISOString(),
    // Ordering more while some is on the way adds to that order, counted in today's pack size.
    packs: l.packs + l.onOrder / l.variety.seed.packSize, packSize: l.variety.seed.packSize,
  }]]);
  const receive = (l) => run([
    ["update", PLAN.seedOrders, l.orderId, { status: "received", receivedAt: new Date().toISOString() }],
    ["update", PLAN.varieties, l.id, { "seed.onHand": increment(l.onOrder) }],
  ]);

  return (
    <>
      <div className="stats">
        <div className="stat"><div className="stat-value">{plan.lines.length}</div><div className="stat-label">Varieties chosen</div></div>
        <div className="stat"><div className="stat-value">{plan.lines.filter((l) => l.packs > 0).length}</div><div className="stat-label">To order</div></div>
        <div className="stat"><div className="stat-value">{money(cost(plan.lines))}</div><div className="stat-label">Left to spend{unpriced ? ` (${unpriced} without a price)` : ""}</div></div>
        <div className="stat"><div className="stat-value">{plan.unchosen.length}</div><div className="stat-label">Crops without a variety</div></div>
      </div>
      {plan.unchosen.length > 0 && (
        <p className="notice">
          Choose varieties for {plan.unchosen.slice(0, 8).map((r) => r.crop.name).join(", ")}{plan.unchosen.length > 8 ? ` and ${plan.unchosen.length - 8} more` : ""}: open the crop in the <Link href="/plan">Master plan</Link>, or bring in last year&apos;s below.
        </p>
      )}
      <SeedtimeVarieties crops={data.crops} varieties={data.varieties} season={season} />

      <div className="toolbar">
        <input type="search" aria-label="Search seed order" placeholder="Search crop, variety, supplier…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Status" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="">Any status</option><option value="to order">To order</option><option value="ordered">Ordered</option><option value="received">Received</option><option value="in stock">In stock</option><option value="check">Needs details</option>
        </select>
        <button className={details ? "chip on" : "chip"} aria-pressed={details} onClick={() => setDetails(!details)}>Seeding rates</button>
      </div>
      <p className="muted small">
        Crops on beds are counted as planted. Bed-feet still to place are estimated from the crop&apos;s 30&quot; bed spacing.
      </p>
      <datalist id="suppliers">{names.map((n) => <option key={n} value={n} />)}</datalist>

      {shown.length === 0 ? <p className="empty">{plan.lines.length ? "No varieties match." : "No varieties chosen yet."}</p> : (
        <div className="table-scroll">
          <table className="plan-table">
            <thead>
              <tr>
                <th className="sticky-col">Crop and variety</th><th>Status</th><th>Seed by</th><th>Bed-feet</th><th>Plants</th>
                {details && <><th>Sown by</th><th>Seeds each</th><th>Extra %</th><th>Ordered by</th><th>Plants per unit</th></>}
                <th>Needed</th><th>On hand</th><th>Pack size</th><th>Pack price</th><th>Packs to buy</th><th>Cost</th><th>Supplier</th><th />
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => {
                const lines = shown.filter((l) => l.supplier === s);
                return (
                  <Fragment key={s || "none"}>
                    <tr className="supplier-row"><th className="sticky-col" scope="rowgroup">{s || "No supplier yet"}</th><td colSpan={details ? 17 : 12}>{lines.filter((l) => l.packs > 0).length} to order · {money(cost(lines))}</td></tr>
                    {lines.map((l) => <SeedRow key={l.id} line={l} details={details} onOrder={order} onReceive={receive} />)}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function SeedRow({ line: l, details, onOrder, onReceive }) {
  const { settings: s, variety: v } = l;
  const name = `${l.row.crop.name} ${v.name}`;
  const set = (field) => (value) => save("update", PLAN.varieties, v.id, { [`seed.${field}`]: value });
  const rate = s.method === "foot" ? "perFoot" : "perCell";
  return (
    <tr>
      <th scope="row" className="sticky-col"><strong>{l.row.crop.name}</strong> <span className="muted">{v.name}</span></th>
      <td><span className={`pill ${PILLS[l.status]}`} title={l.issue || undefined}>{l.issue || l.status}</span></td>
      <td>{formatDay(l.suggested.seedingDate) || "—"}</td>
      <td className="num">{fmt(l.feet)}</td>
      <td className="num">{l.plants == null || s.method === "foot" ? "—" : fmt(Math.ceil(l.plants))}</td>
      {details && (
        <>
          <td><Cell label={`Sown by for ${name}`} value={s.method} options={[["cell", "Cell or spot"], ["foot", "Foot of row"]]} onSave={set("method")} /></td>
          <td><Cell type="number" label={`Seeds each for ${name}`} value={s[rate]} onSave={set(rate)} /></td>
          <td><Cell type="number" label={`Extra percent for ${name}`} value={s.overage} onSave={set("overage")} /></td>
          <td><Cell label={`Ordered by for ${name}`} value={s.orderUnit} options={ORDER_UNITS.map((u) => [u, u])} onSave={set("orderUnit")} /></td>
          <td><Cell type="number" label={`Plants per unit for ${name}`} value={s.plantsPerUnit} onSave={set("plantsPerUnit")} /></td>
        </>
      )}
      <td className="num"><strong>{fmt(l.needed)}</strong> {plural(s.orderUnit, l.needed)}</td>
      <td><Cell type="number" label={`On hand for ${name}`} value={v.seed?.onHand} onSave={set("onHand")} /></td>
      <td><Cell type="number" label={`Pack size for ${name}`} placeholder={plural(s.orderUnit, 2)} value={v.seed?.packSize} onSave={set("packSize")} /></td>
      <td><Cell type="number" label={`Pack price for ${name}`} placeholder="$" value={v.seed?.packPrice} onSave={set("packPrice")} /></td>
      <td className="num">{l.packs == null ? "—" : fmt(l.packs)}{l.onOrder > 0 && <div className="muted small">{fmt(l.onOrder)} on order</div>}</td>
      <td className="num">{money(l.cost)}</td>
      <td><Cell label={`Supplier for ${name}`} list="suppliers" value={v.seed?.supplier} onSave={set("supplier")} /></td>
      <td>
        {l.packs > 0 && <button className="suggest" onClick={() => onOrder(l)}>Mark ordered</button>}{" "}
        {l.onOrder > 0 && <button className="suggest" onClick={() => onReceive(l)}>Received</button>}
      </td>
    </tr>
  );
}
