"use client";

// Choose which Notion databases to read, map their columns, then sync:
// read → review → apply. Nothing is saved until "Apply" is pressed.
import { useMemo, useState } from "react";
import { PLAN } from "@/lib/config";
import { formatDay } from "@/lib/plan/dates";
import { FIELDS, guessBasis, guessFields } from "@/lib/plan/notionValues";
import { newCrop } from "@/lib/plan/presets";
import { planSync } from "@/lib/plan/sync";
import { UNITS } from "@/lib/plan/units";
import { api, commit, planSettings, save, usePlanData } from "@/lib/plan/usePlanData";
import Cell from "@/components/plan/Cell";

const ready = (s) => s.enabled && s.outlet && s.fields?.crop && s.fields?.quantity;

export default function NotionPage() {
  const { data, error } = usePlanData(["sources", "crops", "demand", "links", "settings", "presets"]);
  const [available, setAvailable] = useState(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [results, setResults] = useState(null);
  const [failures, setFailures] = useState([]);
  const [choices, setChoices] = useState({});
  const season = planSettings(data?.settings).season;

  const plan = useMemo(() => {
    if (!data || !results) return null;
    const links = Object.fromEntries(data.links.map((l) => [l.id, l.cropId]));
    return planSync({ results, crops: data.crops, links, demand: data.demand, choices, season });
  }, [data, results, choices, season]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading Notion settings…</p>;

  const run = async (label, work) => {
    setBusy(label);
    setMessage("");
    try { await work(); } catch (err) { setMessage(err.message); } finally { setBusy(""); }
  };
  const find = (pasted) => run("Looking in Notion…", async () => {
    const { sources } = await api(`/api/notion/sources${pasted ? `?link=${encodeURIComponent(pasted)}` : ""}`);
    setAvailable((prev) => (pasted ? [...sources, ...(prev || []).filter((p) => !sources.some((s) => s.id === p.id))] : sources));
    if (!sources.length) setMessage("No databases found. Share each one with the connection in Notion, then try again.");
  });
  const add = (s) => {
    const fields = guessFields(s.properties);
    save("set", PLAN.sources, s.id, { title: s.title, outlet: s.title, basis: guessBasis(s.properties, fields), defaultUnit: "", enabled: true, properties: s.properties, fields });
  };

  const sync = () => run("Reading Notion…", async () => {
    setResults(null);
    const good = [];
    const bad = [];
    for (const source of data.sources.filter(ready)) {
      setBusy(`Reading ${source.outlet}…`);
      try {
        const { id, fields, basis, defaultUnit } = source;
        good.push({ source, ...(await api("/api/notion/rows", { method: "POST", body: JSON.stringify({ source: { id, fields, basis, defaultUnit } }) })) });
      } catch (err) {
        bad.push(`${source.outlet}: ${err.message}`);
      }
    }
    setFailures(bad);
    if (!good.length) return;
    // Names that look like a typo of another crop are left for a person to decide.
    const links = Object.fromEntries(data.links.map((l) => [l.id, l.cropId]));
    const first = planSync({ results: good, crops: data.crops, links, demand: data.demand, season });
    setChoices(Object.fromEntries(first.unmatched.filter((u) => !u.suggestions.length).map((u) => [u.key, "new"])));
    setResults(good);
  });

  const apply = () => run("Saving…", async () => {
    await commit([
      ...plan.newCrops.map((u) => ["set", PLAN.crops, u.key, newCrop({ name: u.crop, unit: u.unit, yieldPerBedFoot: u.yieldPerBedFoot }, data.presets)]),
      ...Object.entries(plan.newLinks).map(([key, cropId]) => ["set", PLAN.links, key, { cropId }]),
      ...plan.added.map((a) => ["set", PLAN.demand, a.id, a.next]),
      ...plan.changed.map((c) => ["update", PLAN.demand, c.id, c.next]),
      ...plan.removed.map((r) => ["delete", PLAN.demand, r.id]),
      ...results.map(({ source }) => ["update", PLAN.sources, source.id, { lastSyncedAt: new Date().toISOString() }]),
    ]);
    setResults(null);
    setMessage(`Saved: ${plan.added.length} added, ${plan.changed.length} changed, ${plan.removed.length} removed.`);
  });

  const unused = (available || []).filter((a) => !data.sources.some((s) => s.id === a.id));
  const nothing = plan && !plan.added.length && !plan.changed.length && !plan.removed.length && !plan.unmatched.length;

  return (
    <>
      <div className="toolbar">
        <button className="btn btn-primary" disabled={!!busy || !data.sources.some(ready)} onClick={sync}>Sync now</button>
        <button className="btn" disabled={!!busy} onClick={() => find()}>Find my databases</button>
        <input type="search" aria-label="Notion database link" placeholder="Or paste a database link…" value={link} onChange={(e) => setLink(e.target.value)} />
        <button className="btn" disabled={!!busy || !link.trim()} onClick={() => find(link.trim())}>Look up</button>
      </div>
      <p role="status" className={message || busy ? "notice" : ""}>{busy || message}</p>
      {failures.map((f) => <p key={f} className="error">{f} Nothing from this outlet will change.</p>)}

      {plan && (
        <section className="card">
          <h2 className="flush">Review before saving</h2>
          {nothing && <p>Everything already matches Notion. Nothing to save.</p>}
          {plan.unmatched.length > 0 && (
            <>
              <h3>New names ({plan.unmatched.length})</h3>
              <p className="muted small">Add each as a new crop, or link it to one that exists. Links are remembered.</p>
              <table className="pack-table"><tbody>
                {plan.unmatched.map((u) => (
                  <tr key={u.key}>
                    <td>{u.crop}<div className="muted small">{u.outlets.join(", ")}{u.suggestions.length > 0 && " · looks like a name below or already in the plan"}</div></td>
                    <td><LinkChoice unmatched={u} all={plan.unmatched} crops={data.crops} value={choices[u.key] || ""} onChange={(v) => setChoices({ ...choices, [u.key]: v })} /></td>
                  </tr>
                ))}
              </tbody></table>
            </>
          )}
          <Changes title="Added" items={plan.added} text={(a) => describe(a.next)} />
          <Changes title="Changed" items={plan.changed} text={(c) => c.fields.map((f) => `${FIELD_LABELS[f] || f}: ${show(f, c.before[f], data.crops)} → ${show(f, c.next[f], data.crops)}`).join(", ")} />
          <Changes title="Removed" items={plan.removed} text={(r) => describe(r.before)} />
          <Changes title="Worth fixing in Notion" items={plan.problems.map((p, i) => ({ ...p, id: i }))} text={(p) => <>{p.outlet}: {p.text} {p.url && <a href={p.url} target="_blank" rel="noreferrer">Open</a>}</>} />
          <p className="muted small">{plan.unchanged} unchanged. Yields, dates and other details entered in the hub are never touched.</p>
          {plan.undecided.length > 0 && <p className="notice">Choose what to do with {plan.undecided.length} name{plan.undecided.length === 1 ? "" : "s"} above first.</p>}
          <div className="toolbar">
            {!nothing && <button className="btn btn-primary" disabled={!!busy || plan.undecided.length > 0} onClick={apply}>Apply changes</button>}
            <button className="btn" disabled={!!busy} onClick={() => setResults(null)}>{nothing ? "Close" : "Cancel"}</button>
          </div>
        </section>
      )}

      {unused.length > 0 && (
        <section className="card">
          <h2 className="flush">Found in Notion</h2>
          {unused.map((s) => <div key={s.id} className="order-head found"><span>{s.title}</span><button className="btn" onClick={() => add(s)}>Use this database</button></div>)}
        </section>
      )}

      <h2>Outlet databases</h2>
      {data.sources.length === 0 && <p className="empty">None yet. Press Find my databases to begin.</p>}
      {[...data.sources].sort((a, b) => a.outlet.localeCompare(b.outlet)).map((s) => (
        <SourceCard key={s.id} source={s} fresh={available?.find((a) => a.id === s.id)} rows={data.demand.filter((d) => d.sourceId === s.id)} />
      ))}
    </>
  );
}

const FIELD_LABELS = { quantity: "quantity", unit: "unit", basis: "quantity is", beginDate: "begins", endDate: "ends", price: "price", outlet: "outlet", cropId: "crop", season: "season", notionCrop: "crop name", url: "link" };
const show = (field, v, crops) => {
  if (v == null || v === "") return "blank";
  if (field === "cropId") { const c = crops.find((x) => x.id === v); return c ? c.name : v; }
  if (field === "basis") return v === "week" ? "per week" : "season total";
  return String(v);
};
const describe = (d) => [d.outlet, `${d.quantity ?? "?"} ${d.unit}${d.basis === "week" ? " / week" : ""}`, d.beginDate && `${formatDay(d.beginDate, true)} – ${formatDay(d.endDate, true) || "?"}`].filter(Boolean).join(" · ");

function Changes({ title, items, text }) {
  if (!items.length) return null;
  return (
    <details open={items.length <= 15}>
      <summary><strong>{title} ({items.length})</strong></summary>
      <ul className="items">{items.map((i) => <li key={i.id}><span>{i.label}</span><span className="muted small">{text(i)}</span></li>)}</ul>
    </details>
  );
}

function LinkChoice({ unmatched, all, crops, value, onChange }) {
  const others = all.filter((u) => u.key !== unmatched.key);
  return (
    <select aria-label={`What to do with ${unmatched.crop}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose…</option>
      <option value="new">Add as a new crop</option>
      {crops.length > 0 && <optgroup label="Same as a crop in the plan">
        {[...crops].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </optgroup>}
      {others.length > 0 && <optgroup label="Same as another new name">
        {others.map((u) => <option key={u.key} value={u.key}>{u.crop}</option>)}
      </optgroup>}
    </select>
  );
}

function SourceCard({ source, fresh, rows }) {
  const properties = fresh?.properties || source.properties || [];
  const update = (changes) => save("update", PLAN.sources, source.id, { ...changes, ...(fresh ? { properties: fresh.properties, title: fresh.title } : {}) });
  const remove = () => {
    if (!confirm(`Stop reading "${source.outlet}"? This also removes its ${rows.length} demand row${rows.length === 1 ? "" : "s"} from the plan. Notion isn't changed.`)) return;
    commit([...rows.map((r) => ["delete", PLAN.demand, r.id]), ["delete", PLAN.sources, source.id]]).catch((err) => alert(`Couldn't remove it: ${err.message}`));
  };
  return (
    <section className="card">
      <div className="order-head">
        <h3>{source.outlet || source.title}</h3>
        <span className="muted small">{rows.length} rows · {source.lastSyncedAt ? `synced ${new Date(source.lastSyncedAt).toLocaleString()}` : "never synced"}</span>
      </div>
      <div className="toolbar">
        <label className="field"><span>Outlet name</span><Cell label="Outlet name" value={source.outlet} onSave={(v) => v && update({ outlet: v })} /></label>
        <label className="field"><span>Quantity means</span>
          <select value={source.basis} onChange={(e) => update({ basis: e.target.value })}><option value="season">Season total</option><option value="week">Per week</option></select>
        </label>
        {FIELDS.map((f) => (
          <label key={f.id} className="field"><span>{f.label}{f.required ? " (required)" : ""}</span>
            <select value={source.fields?.[f.id] || ""} onChange={(e) => update({ [`fields.${f.id}`]: e.target.value })}>
              <option value="">Not used</option>
              {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        ))}
        <label className="field"><span>Unit when blank</span>
          <select value={source.defaultUnit || ""} onChange={(e) => update({ defaultUnit: e.target.value })}><option value="">None</option>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
        </label>
      </div>
      {source.fields?.unit && source.fields.unit === source.fields.price && <p className="notice">Unit and Price use the same column. Choose the right one for Unit before syncing.</p>}
      <div className="order-head">
        <label className="toggle"><input type="checkbox" checked={!!source.enabled} onChange={(e) => update({ enabled: e.target.checked })} /><span>Include in sync</span></label>
        <button className="btn" onClick={remove}>Remove</button>
      </div>
    </section>
  );
}
