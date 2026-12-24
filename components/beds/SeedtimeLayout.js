"use client";

// One-time copy of beds, landmarks and past plantings from the saved Seedtime file.
import { useState } from "react";
import { PLAN } from "@/lib/config";
import { readLayout } from "@/lib/plan/seedtime";
import { commit } from "@/lib/plan/usePlanData";

const KINDS = [["groups", "layers"], ["beds", "beds"], ["landmarks", "landmarks"], ["plantings", "plantings"]];

export default function SeedtimeLayout({ data, onDone }) {
  const [fresh, setFresh] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const read = async (file) => {
    if (!file) return;
    setMessage("");
    setFresh(null);
    try {
      const layout = readLayout(JSON.parse(await file.text()), data.crops);
      // Only what isn't here yet, so edits made in the hub are never overwritten.
      const have = Object.fromEntries(KINDS.map(([k]) => [k, new Set(data[k].map((d) => d.id))]));
      setFresh(Object.fromEntries(KINDS.map(([k]) => [k, layout[k].filter((d) => !have[k].has(d.id))])));
    } catch (err) {
      setMessage(err instanceof SyntaxError ? "That file isn't readable JSON." : err.message);
    }
  };
  const summary = fresh && KINDS.map(([k, label]) => `${fresh[k].length} ${label}`).join(", ");
  const empty = fresh && KINDS.every(([k]) => !fresh[k].length);
  const add = async () => {
    setBusy(true);
    try {
      await commit(KINDS.flatMap(([k]) => fresh[k].map(({ id, ...d }) => ["set", PLAN[k], id, d])));
      setFresh(null);
      onDone(`Added ${summary}.`);
    } catch (err) {
      setMessage(`Couldn't save everything: ${err.message}. It's safe to try again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="card" open={!data.beds.length || undefined}>
      <summary><strong>Bring in beds from Seedtime</strong></summary>
      <p className="muted small">Choose Documents/seed_inventory_files/data-2026-12.json. Anything already here is left alone.</p>
      <input type="file" accept=".json,application/json" aria-label="Seedtime layout file" onChange={(e) => read(e.target.files[0])} />
      {message && <p role="status" className="notice">{message}</p>}
      {fresh && (empty ? <p>Everything in this file is already here.</p> : (
        <p>New in this file: {summary}. <button className="btn btn-primary" disabled={busy} onClick={add}>{busy ? "Adding…" : "Add them"}</button></p>
      ))}
    </details>
  );
}
