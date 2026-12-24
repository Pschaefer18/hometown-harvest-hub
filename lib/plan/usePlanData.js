"use client";

// Live crop-planning data from Firestore, plus small save helpers.
import { useEffect, useMemo, useState } from "react";
import { collection, disableNetwork, doc, enableNetwork, onSnapshot, writeBatch } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { DEFAULT_PLAN_SETTINGS, PLAN } from "@/lib/config";
import { PRESETS } from "./presets";

const RETRY_MS = 4000;
const BATCH_LIMIT = 450; // Firestore allows 500 writes per batch

// ops: [["set" | "update" | "delete", collectionName, id, data?]]
export async function commit(ops) {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const [kind, name, id, data] of ops.slice(i, i + BATCH_LIMIT)) {
      const ref = doc(db, name, id);
      if (kind === "delete") batch.delete(ref);
      else if (kind === "update") batch.update(ref, data);
      else batch.set(ref, data);
    }
    await batch.commit();
  }
}

export const save = (...op) => commit([op]).catch((err) => alert(`Couldn't save: ${err.message}`));

// Calls one of the hub's own API routes as the signed-in user.
export async function api(path, options = {}) {
  const token = await auth.currentUser.getIdToken();
  const res = await fetch(path, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// usePlanData(["crops", "demand"]) → { data: { crops: [...], demand: [...] } or null, error }
export function usePlanData(names) {
  const [lists, setLists] = useState({});
  const [error, setError] = useState("");
  const wanted = names.join(",");

  useEffect(() => {
    const waiting = new Set(wanted.split(","));
    const stops = [...waiting].map((name) =>
      onSnapshot(
        collection(db, PLAN[name]),
        { includeMetadataChanges: true },
        (snap) => {
          // Before the server answers, the local copy can look empty when it isn't.
          if (waiting.has(name) && snap.metadata.fromCache) return;
          waiting.delete(name);
          setLists((prev) => ({ ...prev, [name]: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }));
          // First run: store the starting presets so they can be edited.
          if (name === "presets" && snap.empty && !snap.metadata.fromCache) {
            commit(PRESETS.map(({ id, ...preset }) => ["set", PLAN.presets, id, preset])).catch((err) => setError(err.message));
          }
        },
        (err) => {
          waiting.delete(name);
          setError(err.code === "permission-denied" ? "No permission to read the crop plan. Have the updated Firestore rules been published?" : err.message);
        }
      )
    );
    // A stuck connection never recovers by itself, so open a new one if the first
    // answers don't come.
    const retry = setInterval(() => {
      if (!waiting.size) return clearInterval(retry);
      disableNetwork(db).then(() => enableNetwork(db)).catch(console.warn);
    }, RETRY_MS);
    return () => {
      clearInterval(retry);
      stops.forEach((stop) => stop());
    };
  }, [wanted]);

  const data = useMemo(() => (wanted.split(",").every((n) => lists[n]) ? lists : null), [lists, wanted]);
  return { data, error };
}

export const planSettings = (settings) => ({ ...DEFAULT_PLAN_SETTINGS, ...settings?.find((s) => s.id === "main") });
