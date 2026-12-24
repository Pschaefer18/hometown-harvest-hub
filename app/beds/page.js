"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, doc } from "firebase/firestore";
import BedMap from "@/components/beds/BedMap";
import BedPanel from "@/components/beds/BedPanel";
import PlantingPanel from "@/components/beds/PlantingPanel";
import SeedtimeLayout from "@/components/beds/SeedtimeLayout";
import Timeline from "@/components/beds/Timeline";
import VarietySelect from "@/components/plan/VarietySelect";
import { PLAN } from "@/lib/config";
import { db } from "@/lib/firebase";
import { addDays, diffDays, formatDay, isDay } from "@/lib/plan/dates";
import { buildPlanRows } from "@/lib/plan/demand";
import { nextName, rotatePoint, round } from "@/lib/plan/geometry";
import { feetUsed, findConflicts, isActive, isPerennial } from "@/lib/plan/occupancy";
import { dateProblem, firstDay, groupMove, plantingDates, progressFor, scaledTo, seasonOf, shareLabel, shiftDates, spaceFor } from "@/lib/plan/plantings";
import { guessCrop, pastVarieties, realVariety } from "@/lib/plan/seedtime";
import { patternOf } from "@/lib/plan/spacing";
import { commit, planSettings, usePlanData } from "@/lib/plan/usePlanData";
import { formatAmount, toDayKey } from "@/lib/orders";

const NONE = "ungrouped"; // layer settings for things without a group, kept in PlanSettings
const byName = (a, b) => (a.name || "~").localeCompare(b.name || "~", "en", { numeric: true });
const VIEWS = [["both", "Map and timeline"], ["map", "Map"], ["time", "Timeline"]];
const PREFS = "hub-layout-view"; // how this browser last had the page arranged
const readPrefs = () => {
  try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch { return {}; }
};
const clampSplit = (n) => Math.min(0.88, Math.max(0.12, n));
const newId = (name) => doc(collection(db, name)).id;

export default function LayoutPage() {
  const { data, error } = usePlanData(["beds", "groups", "landmarks", "plantings", "crops", "settings", "demand", "varieties"]);
  const [picked, setPicked] = useState(null);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState(null);
  const [newWidth, setNewWidth] = useState(30);
  const [undo, setUndo] = useState([]);
  const [notice, setNotice] = useState("");
  const [brush, setBrush] = useState(null); // { cropId, varietyId } while clicking beds to fill
  const [dropBed, setDropBed] = useState(null);
  const [prefs, setPrefs] = useState(() => ({ view: "both", split: 0.5, slider: true, ...(typeof window !== "undefined" && readPrefs()) }));
  const { view, split, slider } = prefs; // split: the map's share of the height
  const arrange = (changes) => setPrefs((now) => ({ ...now, ...changes }));
  useEffect(() => localStorage.setItem(PREFS, JSON.stringify(prefs)), [prefs]);
  const [groupBy, setGroupBy] = useState("crop");

  // Clicking elsewhere closes the Layers and conflicts menus.
  useEffect(() => {
    const close = (e) => document.querySelectorAll(".menu[open]").forEach((m) => { if (!m.contains(e.target)) m.open = false; });
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  // "Place" links on the Master plan open this page ready to fill beds.
  useEffect(() => {
    const cropId = new URLSearchParams(window.location.search).get("crop");
    if (cropId) setBrush({ cropId, varietyId: null });
  }, []);

  const season = planSettings(data?.settings).season;
  const today = toDayKey(new Date());
  // Opens on today in season, otherwise on June 15 of the season being planned.
  const day = picked || (today.startsWith(String(season)) ? today : `${season}-06-15`);
  const year = day.slice(0, 4);

  const layers = useMemo(() => {
    if (!data) return [];
    const none = data.settings.find((s) => s.id === NONE);
    return [...[...data.groups].sort(byName), { id: NONE, name: "No group", hidden: !!none?.hidden, locked: !!none?.locked }];
  }, [data]);
  const layerOf = useCallback((item) => layers.find((l) => l.id === item.groupId) || layers[layers.length - 1], [layers]);
  const isLocked = useCallback((item) => !!layerOf(item)?.locked, [layerOf]);
  const beds = useMemo(() => (data ? data.beds.filter((b) => !layerOf(b).hidden).sort(byName) : []), [data, layerOf]);
  const landmarks = useMemo(() => (data ? data.landmarks.filter((l) => !l.hidden && !layerOf(l).hidden) : []), [data, layerOf]);

  const plantings = useMemo(() => {
    if (!data) return [];
    const crops = new Map(data.crops.map((c) => [c.id, c]));
    const varieties = new Map(data.varieties.map((v) => [v.id, v]));
    const widths = new Map(data.beds.map((b) => [b.id, b.width]));
    return data.plantings.map((p) => {
      // Plantings brought in before their crop existed are matched now, for this season only.
      const cropId = p.cropId || (seasonOf(p) === season ? guessCrop(p.cropName, data.crops) : null);
      const crop = crops.get(cropId);
      const variety = varieties.get(p.varietyId)?.name || realVariety(p.varietyName);
      const pattern = p.pattern || (crop && seasonOf(p) === season ? patternOf(crop, widths.get(p.bedId) || 30) : null);
      return { ...p, cropId, pattern, variety, color: (seasonOf(p) === season && crop?.color) || p.color || crop?.color || "#6b8e23", label: [crop && p.source === "hub" ? crop.name : p.cropName || crop?.name, variety].filter(Boolean).join(" ") };
    });
  }, [data, season]);
  const past = useMemo(() => (data ? pastVarieties(data.plantings, data.crops) : new Map()), [data]);
  const rows = useMemo(() => (data ? buildPlanRows(data.crops, data.demand, season) : []), [data, season]);
  const mine = useMemo(() => plantings.filter((p) => seasonOf(p) === season), [plantings, season]);
  // Selected plantings: `ids` when several were shift-clicked, otherwise just the one.
  const group = useMemo(() => {
    const ids = selected?.kind === "planting" ? new Set(selected.ids || [selected.id]) : new Set();
    return plantings.filter((p) => ids.has(p.id));
  }, [plantings, selected]);
  const selectedIds = useMemo(() => new Set(group.map((p) => p.id)), [group]);
  useEffect(() => {
    const key = (e) => { if (e.key === "Escape" && !e.target.closest?.("input, select")) setSelected(null); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const allByBed = useMemo(() => {
    const map = new Map();
    for (const p of plantings) map.set(p.bedId, [...(map.get(p.bedId) || []), p]);
    return map;
  }, [plantings]);
  const conflicts = useMemo(() => findConflicts(plantings.filter((p) => p.bedId)).filter((c) => c.begins.startsWith(year)), [plantings, year]);
  const conflictBeds = useMemo(() => new Set(conflicts.filter((c) => c.begins <= day && day < c.ends).map((c) => c.bedId)), [conflicts, day]);
  const todayByBed = useMemo(() => new Map([...allByBed].map(([id, list]) => [id, list.filter((p) => isActive(p, day))])), [allByBed, day]);

  const groups = useMemo(() => {
    if (!data) return [];
    const bedNames = new Map(data.beds.map((b) => [b.id, b.name || "Unnamed bed"]));
    const lengths = new Map(data.beds.map((b) => [b.id, b.length]));
    const lastFrost = planSettings(data.settings).lastFrost;
    const item = (p, inBed) => {
      const share = p.bedId ? shareLabel(p.length, lengths.get(p.bedId)) || `${round(p.length, 0.1)} ft` : "";
      const where = p.bedId ? `${bedNames.get(p.bedId)} · ${share}` : "Unplaced";
      return { ...p, bedName: bedNames.get(p.bedId) || "", barText: p.label, rowText: inBed ? `${p.label} · ${share || "Unplaced"}` : `${where}${p.variety ? ` · ${p.variety}` : ""}` };
    };
    const byDate = (a, b) => firstDay(a).localeCompare(firstDay(b));
    const perCrop = rows.map((row) => {
      const own = mine.filter((p) => p.cropId === row.id);
      const progress = progressFor(row, own);
      const { crop } = row;
      const goal = row.bedFeetOverridden || progress.amount == null || !row.total
        ? progress.goalFeet == null ? null : `${Math.round(progress.feet)} / ${Math.round(progress.goalFeet)} bed-ft`
        : `${Math.round(progress.amount).toLocaleString()} / ${formatAmount(Math.round(row.total).toLocaleString(), crop.unit)}`;
      const uncounted = Object.entries(row.uncounted).map(([u, n]) => ` + ${formatAmount(Math.round(n), u)}?`).join("");
      const ghost = { id: `ghost-${row.id}`, ghost: true, cropId: row.id, color: crop.color, label: crop.name, ...plantingDates(row, null, lastFrost, season) };
      return { row, own, progress, group: { id: row.id, cropId: row.id, label: crop.name, color: crop.color, progress: goal && { ...progress, text: `${progress.met ? "✓ " : ""}${goal}${row.bedFeetOverridden ? "" : uncounted}` }, ghost: progress.met ? null : ghost, rows: own.map((p) => item(p)).sort(byDate) } };
    }).filter((g) => g.own.length || g.row.lines.length || brush?.cropId === g.row.id).sort((a, b) => a.group.label.localeCompare(b.group.label));
    if (groupBy === "crop") {
      const strays = mine.filter((p) => !p.cropId).map((p) => item(p));
      return [...perCrop.map((g) => g.group), ...(strays.length ? [{ id: "strays", label: "Not in the Master plan", rows: strays.sort(byDate) }] : [])];
    }
    // By bed: anything still to place comes first, then each planted bed.
    const loose = mine.filter((p) => !p.bedId).map((p) => item(p, true));
    const todo = perCrop.filter((g) => !g.progress.met && g.row.bedFeet !== 0).map((g) => ({ ...g.group, id: `todo-${g.row.id}`, rows: [] }));
    const planted = [...data.beds].sort(byName).map((b) => ({ id: b.id, label: b.name || "Unnamed bed", rows: mine.filter((p) => p.bedId === b.id).map((p) => item(p, true)).sort(byDate) })).filter((g) => g.rows.length);
    return [...(loose.length ? [{ id: "unplaced", label: "Unplaced", rows: loose.sort(byDate) }] : []), ...todo, ...planted];
  }, [data, rows, mine, groupBy, brush, season]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading layout…</p>;

  const planting = group.length === 1 ? group[0] : null;
  const item = selected && selected.kind !== "planting" && (selected.kind === "bed" ? data.beds : data.landmarks).find((x) => x.id === selected.id);
  const nameOf = (id) => data.beds.find((b) => b.id === id)?.name || "Unnamed bed";
  const choose = (next) => { setSelected(next); if (tool) setTool(null); };
  // Shift-click adds a planting to the selection, or takes it back out.
  const toggle = (id) => {
    const ids = selectedIds.has(id) ? [...selectedIds].filter((x) => x !== id) : [...selectedIds, id];
    setSelected(ids.length ? { kind: "planting", id: ids[ids.length - 1], ids } : null);
  };

  // Saves, and remembers how to reverse it.
  const run = (ops, inverse) =>
    commit(ops).then(() => setUndo((u) => [...u.slice(-29), inverse])).catch((err) => alert(`Couldn't save: ${err.message}`));
  const table = (kind) => (kind === "bed" ? PLAN.beds : PLAN.landmarks);
  const update = (kind, before, changes) => {
    const old = Object.fromEntries(Object.keys(changes).map((k) => [k, before[k] ?? null]));
    return run([["update", table(kind), before.id, changes]], [["update", table(kind), before.id, old]]);
  };
  const create = (kind, fields) => {
    const id = newId(table(kind));
    run([["set", table(kind), id, fields]], [["delete", table(kind), id]]);
    setSelected({ kind, id });
  };
  const move = (target, change) => {
    const before = (target.kind === "bed" ? data.beds : data.landmarks).find((x) => x.id === target.id);
    if (!before) return;
    const after = change(before);
    update(target.kind, before, target.kind === "bed" ? { x: after.x, y: after.y, angle: after.angle } : { points: after.points });
  };
  const draw = (kind, shape) => {
    const names = data.beds.map((b) => b.name);
    create(kind, kind === "bed" ? { name: nextName("Bed 0", names), groupId: null, ...shape } : { name: "", color: "#919191", hidden: false, groupId: null, ...shape });
    setTool(null);
  };
  const duplicate = () => {
    const { id, ...copy } = item;
    if (selected.kind === "landmark") return create("landmark", { ...copy, points: copy.points.map((p) => ({ x: p.x + 5, y: p.y + 5 })) });
    // Beside the original, with an 18" path between them.
    const spot = rotatePoint({ x: item.x, y: item.y + item.width / 12 + 1.5 }, item, item.angle);
    create("bed", { ...copy, ...spot, name: nextName(item.name || "Bed 0", data.beds.map((b) => b.name)) });
  };
  const remove = () => {
    const count = (allByBed.get(item.id) || []).length;
    if (count) return alert(`${item.name || "This bed"} has ${count} planting${count === 1 ? "" : "s"} on record, so it can't be deleted. Move it to a hidden group to keep the history.`);
    if (!confirm(`Delete ${item.name || "this"}?`)) return;
    const { id, ...fields } = item;
    run([["delete", table(selected.kind), id]], [["set", table(selected.kind), id, fields]]);
    setSelected(null);
  };
  const undoLast = () => {
    const last = undo[undo.length - 1];
    commit(last).then(() => setUndo((u) => u.slice(0, -1))).catch((err) => alert(`Couldn't undo: ${err.message}`));
  };
  const setLayer = (l, changes) => commit([l.id === NONE
    ? ["set", PLAN.settings, NONE, { hidden: l.hidden, locked: l.locked, ...changes }]
    : ["update", PLAN.groups, l.id, changes]]).catch((err) => alert(`Couldn't save: ${err.message}`));
  const addGroup = () => {
    const name = prompt("Name for the new group or field")?.trim();
    if (name) commit([["set", PLAN.groups, newId(PLAN.groups), { name, hidden: false, locked: false }]]).catch((err) => alert(err.message));
  };

  const annual = beds.filter((b) => !isPerennial(b));
  // ── Plantings ──────────────────────────────────────────────────────────────
  const cropOf = (id) => data.crops.find((c) => c.id === id);
  const bedOf = (id) => data.beds.find((b) => b.id === id);
  const updatePlanting = (p, changes, extra = []) => {
    const saved = data.plantings.find((x) => x.id === p.id);
    const old = Object.fromEntries(Object.keys(changes).map((k) => [k, saved[k] ?? null]));
    return run([["update", PLAN.plantings, p.id, changes], ...extra], [["update", PLAN.plantings, p.id, old]]);
  };
  // A variety used in a planting counts as chosen for the season.
  const chooseVariety = (id) => {
    const v = data.varieties.find((x) => x.id === id);
    return v && !v.seasons?.[season] ? [["update", PLAN.varieties, id, { [`seasons.${season}`]: { share: null } }]] : [];
  };
  // The crop's pattern for this bed's width. Asks once if there isn't one: spacing for a
  // 30" bed is never stretched to fit a wider one.
  const patternFor = (crop, width) => {
    const known = patternOf(crop, width);
    if (known?.rows && known.spacing) return { pattern: { rows: known.rows, spacing: known.spacing, staggered: known.staggered }, ops: [] };
    const answer = prompt(`${crop.name} has no pattern for a ${width}" bed yet.\nHow many rows, and how many inches apart in the row? For example: 3, 8`);
    if (answer == null) return null;
    const [rows, spacing] = (answer.match(/\d+(\.\d+)?/g) || []).map(Number);
    if (!(rows >= 1) || !(spacing > 0)) { alert("Type two numbers, such as 3, 8"); return null; }
    const pattern = { rows: Math.round(rows), spacing, staggered: false };
    return { pattern, ops: [["update", PLAN.crops, crop.id, { [`patterns.${width}`]: pattern }]] };
  };
  const show = (p) => { if (!isActive(p, day)) setPicked(p.begins); };
  // Room on a bed for these dates, or null after explaining why not.
  const roomOn = (bed, dates, ignoreId) => {
    if (isPerennial(bed)) { setNotice(`${bed.name} is a native perennial bed, so nothing was planted there.`); return null; }
    const space = spaceFor(bed, (allByBed.get(bed.id) || []).filter((p) => p.id !== ignoreId), dates.begins, dates.ends);
    if (!space) setNotice(`${bed.name || "That bed"} is full between ${formatDay(dates.begins)} and ${formatDay(dates.ends)}. Change the dates or pick another bed.`);
    return space;
  };
  const fill = (bedId, cropId, varietyId = null, dates = null) => {
    const bed = bedOf(bedId);
    const crop = cropOf(cropId);
    if (!bed || !crop) return;
    const variety = data.varieties.find((v) => v.id === varietyId);
    const when = dates || plantingDates(rows.find((r) => r.id === cropId), variety, planSettings(data.settings).lastFrost, season);
    const space = roomOn(bed, when);
    const fit = space && patternFor(crop, bed.width);
    if (!fit) return;
    setNotice("");
    const id = newId(PLAN.plantings);
    run([["set", PLAN.plantings, id, { season, cropId, varietyId, bedId, ...space, from: 0, to: bed.width, ...when, pattern: fit.pattern, source: "hub" }], ...fit.ops, ...chooseVariety(varietyId)], [["delete", PLAN.plantings, id]]);
    show(when);
    if (!brush) setSelected({ kind: "planting", id });
  };
  const addUnplaced = (cropId, from) => {
    const row = rows.find((r) => r.id === cropId);
    const last = from || mine.filter((p) => p.cropId === cropId).sort((a, b) => b.begins.localeCompare(a.begins))[0];
    // The next succession starts after the crop's interval, or two weeks later.
    const dates = last ? shiftDates(last, row.own.intervalDays || 14) : plantingDates(row, null, planSettings(data.settings).lastFrost, season);
    const id = newId(PLAN.plantings);
    const pattern = patternOf(row.crop);
    run([["set", PLAN.plantings, id, { season, cropId, varietyId: last?.varietyId || null, bedId: null, start: 0, length: last?.length || 90, from: 0, to: 30, ...dates, pattern: pattern && { rows: pattern.rows, spacing: pattern.spacing, staggered: pattern.staggered }, source: "hub" }]], [["delete", PLAN.plantings, id]]);
    setSelected({ kind: "planting", id });
  };
  const placeOn = (p, bedId) => {
    const from = bedOf(p.bedId);
    const crop = cropOf(p.cropId);
    if (!bedId) {
      // Unplaced plantings always carry the 30" pattern, so one from a wider bed goes back to it.
      const normal = from && from.width !== 30 && crop && patternOf(crop);
      return updatePlanting(p, { bedId: null, ...(normal && { from: 0, to: 30, pattern: { rows: normal.rows, spacing: normal.spacing, staggered: normal.staggered } }) });
    }
    const bed = bedOf(bedId);
    const space = roomOn(bed, p, p.id);
    if (!space) return;
    let spot = space;
    if (from) {
      const same = scaledTo(p, from.length, bed);
      const open = (allByBed.get(bedId) || []).every((o) => o.id === p.id || o.begins >= p.ends || p.begins >= o.ends || o.start >= same.start + same.length || o.start + o.length <= same.start);
      spot = open ? same : { start: space.start, length: Math.min(space.length, same.length) };
    }
    // Moving to another width needs that width's own pattern.
    const refit = crop && bed.width !== (from?.width || 30);
    const fit = refit ? patternFor(crop, bed.width) : { pattern: p.pattern || null, ops: [] };
    if (!fit) return;
    setNotice("");
    updatePlanting(p, { bedId, start: spot.start, length: spot.length, from: 0, to: bed.width, pattern: fit.pattern }, fit.ops);
    show(p);
    setSelected({ kind: "planting", id: p.id });
  };
  // ── Several plantings at once ──────────────────────────────────────────────
  // Saves changes to many plantings as one step, so Undo reverses them together.
  const updateMany = (list, extra = []) => run(
    [...list.map(([id, changes]) => ["update", PLAN.plantings, id, changes]), ...extra],
    list.map(([id, changes]) => {
      const saved = data.plantings.find((x) => x.id === id);
      return ["update", PLAN.plantings, id, Object.fromEntries(Object.keys(changes).map((k) => [k, saved[k] ?? null]))];
    }));
  // All of them move or none do.
  const placeGroup = (anchorId, bedId, slide = 0) => {
    const stay = (why) => setNotice(`${why} Nothing was moved.`);
    const moves = groupMove(group, group.find((p) => p.id === anchorId), beds.find((b) => b.id === bedId), beds, slide);
    if (!moves) return stay(group.some((p) => !p.bedId) ? "Some of those plantings aren't on a bed yet, so they can't move as a group." : `Those ${group.length} plantings don't all line up with a bed there.`);
    const native = moves.map((m) => bedOf(m.bedId)).find(isPerennial);
    if (native) return stay(`${native.name} is a native perennial bed.`);
    const spots = new Map(moves.map((m) => [m.id, m]));
    // Overlaps the move would create. Ones that were already there don't count against it.
    const pair = (c) => [c.a.id, c.b.id].sort().join();
    const before = new Set(findConflicts(plantings.filter((p) => p.bedId)).map(pair));
    const clash = findConflicts(plantings.filter((p) => p.bedId).map((p) => ({ ...p, ...spots.get(p.id) }))).find((c) => (spots.has(c.a.id) || spots.has(c.b.id)) && !before.has(pair(c)));
    if (clash) return stay(`${nameOf(clash.bedId)} doesn't have room: ${clash.a.label} and ${clash.b.label} would overlap from ${formatDay(clash.begins)} to ${formatDay(clash.ends)}.`);
    const fits = new Map(); // so each crop is asked about once per width
    const list = [];
    for (const m of moves) {
      const p = group.find((x) => x.id === m.id);
      const crop = cropOf(p.cropId);
      const width = bedOf(m.bedId).width;
      const { id, ...changes } = m;
      if (crop && width !== bedOf(p.bedId).width) {
        const key = `${crop.id} ${width}`;
        if (!fits.has(key)) fits.set(key, patternFor(crop, width));
        if (!fits.get(key)) return stay("A pattern is needed for that bed width.");
        changes.pattern = fits.get(key).pattern;
      }
      list.push([id, changes]);
    }
    setNotice("");
    updateMany(list, [...fits.values()].flatMap((f) => f.ops));
  };
  const setColor = (cropId, color) => run([["update", PLAN.crops, cropId, { color }]], [["update", PLAN.crops, cropId, { color: cropOf(cropId).color ?? null }]]);
  const removeGroup = () => {
    const saved = group.map((p) => data.plantings.find((x) => x.id === p.id));
    if (!confirm(`Delete these ${saved.length} plantings?`)) return;
    run(saved.map((p) => ["delete", PLAN.plantings, p.id]), saved.map(({ id, ...fields }) => ["set", PLAN.plantings, id, fields]));
    setSelected(null);
  };
  const bedAt = (px, py) => {
    const id = px == null ? null : document.elementFromPoint(px, py)?.closest(".map-bed")?.dataset.id || null;
    setDropBed(id);
    return id;
  };
  const startBrush = (cropId) => {
    setBrush(brush?.cropId === cropId ? null : { cropId, varietyId: null });
    setSelected(null);
    setEditing(false);
    setTool(null);
    if (view === "time") arrange({ view: "both" });
  };
  // Changing a bed's length keeps this season's plantings the same share of it.
  const updateItem = (changes) => {
    if (selected.kind !== "bed" || !(changes.length > 0) || changes.length === item.length) return update(selected.kind, item, changes);
    const scaled = mine.filter((p) => p.bedId === item.id);
    const k = changes.length / item.length;
    run([["update", PLAN.beds, item.id, changes], ...scaled.map((p) => ["update", PLAN.plantings, p.id, { start: round(p.start * k), length: round(p.length * k) }])],
      [["update", PLAN.beds, item.id, { length: item.length }], ...scaled.map((p) => ["update", PLAN.plantings, p.id, { start: p.start, length: p.length }])]);
  };
  const setDates = (p, dates) => {
    const problem = dateProblem({ ...p, ...dates });
    if (problem) return alert(problem);
    updatePlanting(p, dates);
  };
  const brushRow = brush && rows.find((r) => r.id === brush.cropId);
  const brushGroup = brush && groups.find((g) => g.cropId === brush.cropId);
  const pickable = rows.map((r) => ({ id: r.id, name: r.crop.name, feet: progressFor(r, mine.filter((p) => p.cropId === r.id)).feetLeft }))
    .map((c) => ({ ...c, left: c.feet > 0 ? `${Math.ceil(c.feet)} ft to go` : "" })).sort((a, b) => !a.left - !b.left || a.name.localeCompare(b.name));
  const { lastFrost, firstFrost } = planSettings(data.settings);

  const total = annual.reduce((s, b) => s + b.length, 0);
  const used = annual.reduce((s, b) => s + feetUsed(b, allByBed.get(b.id) || [], day), 0);
  const days = diffDays(`${year}-01-01`, `${year}-12-31`);
  const go = (d) => isDay(d) && setPicked(d);

  return (
    <div className="wide-page fit-page">
      {(!data.beds.length || editing) && <SeedtimeLayout data={data} onDone={setNotice} />}
      {notice && <p role="status" className="notice toast">{notice} <button className="suggest" onClick={() => setNotice("")}>OK</button></p>}
      <div className="toolbar view-bar">
        <div className="segmented" role="group" aria-label="View">
          {VIEWS.map(([id, text]) => <button key={id} className={view === id ? "active" : ""} aria-pressed={view === id} onClick={() => arrange({ view: id })}>{text}</button>)}
        </div>
        <button className="chip" aria-expanded={slider} onClick={() => arrange({ slider: !slider })}>{slider ? "▴ Hide date slider" : `▾ ${formatDay(day, true)}`}</button>
        <button className="chip" disabled={!undo.length} onClick={undoLast}>Undo</button>
        <span className="bar-right">
          {conflicts.length > 0 && (
            <details className="menu">
              <summary className="chip alert">{conflicts.length} space conflict{conflicts.length === 1 ? "" : "s"}</summary>
              <div className="card"><strong>Conflicts in {year}</strong>
                <ul className="items">{conflicts.map((c) => (
                  <li key={`${c.a.id}${c.b.id}`}><span>{nameOf(c.bedId)}: {c.a.label} and {c.b.label}</span>
                    <button className="suggest" onClick={() => { go(c.begins); choose({ kind: "bed", id: c.bedId }); }}>{formatDay(c.begins)} – {formatDay(c.ends)}</button></li>
                ))}</ul>
              </div>
            </details>
          )}
          <select aria-label="Go to bed" value={selected?.kind === "bed" ? selected.id : ""} onChange={(e) => choose(e.target.value ? { kind: "bed", id: e.target.value } : null)}>
            <option value="">Go to bed…</option>{beds.map((b) => <option key={b.id} value={b.id}>{b.name || "Unnamed bed"}</option>)}
          </select>
          <details className="menu">
            <summary className="chip">Layers</summary>
            <div className="card">
              <ul className="items">
                {layers.map((l) => (
                  <li key={l.id}>
                    <span>{l.name} <span className="muted small">{data.beds.filter((b) => layerOf(b) === l).length} beds, {data.landmarks.filter((m) => layerOf(m) === l).length} landmarks</span></span>
                    <span className="layer-toggles">
                      <label><input type="checkbox" checked={!l.hidden} onChange={(e) => setLayer(l, { hidden: !e.target.checked })} /> Show<span className="sr-only"> {l.name}</span></label>
                      <label><input type="checkbox" checked={!!l.locked} onChange={(e) => setLayer(l, { locked: e.target.checked })} /> Lock<span className="sr-only"> {l.name}</span></label>
                    </span>
                  </li>
                ))}
              </ul>
              <button className="btn" onClick={addGroup}>Add group</button>
            </div>
          </details>
          <button className={editing ? "chip on" : "chip"} aria-pressed={editing} onClick={() => { setEditing(!editing); setTool(null); setBrush(null); if (selected?.kind === "planting") setSelected(null); }}>{editing ? "Done editing" : "Edit map"}</button>
        </span>
      </div>
      {slider && (
        <div className="toolbar day-bar">
          <input type="date" aria-label="Date" value={day} onChange={(e) => go(e.target.value)} />
          <label className="field grow"><span>{formatDay(day, true)} · {Math.round(used).toLocaleString()} of {Math.round(total).toLocaleString()} bed-feet planted</span>
            <input type="range" aria-label="Day of the year" aria-valuetext={formatDay(day, true)} min={0} max={days} value={diffDays(`${year}-01-01`, day)} onChange={(e) => go(addDays(`${year}-01-01`, Number(e.target.value)))} />
          </label>
          <button className="btn" onClick={() => go(today)}>Today</button>
        </div>
      )}
      {editing && (
        <div className="toolbar">
          <button className={tool === "bed" ? "chip on" : "chip"} aria-pressed={tool === "bed"} onClick={() => setTool(tool === "bed" ? null : "bed")}>Draw a bed</button>
          <label className="small">Width{" "}
            <select value={newWidth} onChange={(e) => setNewWidth(Number(e.target.value))}>{[30, 40, 42].map((w) => <option key={w} value={w}>{w}&quot;</option>)}</select>
          </label>
          <button className={tool === "landmark" ? "chip on" : "chip"} aria-pressed={tool === "landmark"} onClick={() => setTool(tool === "landmark" ? null : "landmark")}>Draw a landmark</button>
          <span className="muted small">{tool ? "Drag on the map to draw. A click makes a standard size." : "Click something to select it, then drag to move it or use the round handle to turn it."}</span>
        </div>
      )}

      {brushRow && (
        <div className="brush-bar" role="status">
          <span><span className="swatch inline" style={{ background: brushRow.crop.color }} /> <strong>Filling with {brushRow.crop.name}.</strong> Click each bed to fill it.</span>
          <label className="small">Variety{" "}
            <VarietySelect cropId={brush.cropId} season={season} varieties={data.varieties} past={past.get(brush.cropId)} value={brush.varietyId} blank="Choose later"
              onChange={(id, ops) => { setBrush({ ...brush, varietyId: id }); if (ops.length) commit(ops).catch((err) => alert(`Couldn't save: ${err.message}`)); }} />
          </label>
          {brushGroup?.progress && <span>{brushGroup.progress.text}</span>}
          <button className="btn" disabled={!undo.length} onClick={undoLast}>Undo</button>
          <button className="btn btn-primary" onClick={() => setBrush(null)}>Done</button>
        </div>
      )}
      <div className={`map-grid plan-split${item || group.length ? " with-panel" : ""}${view === "map" ? " map-only" : view === "time" ? " time-only" : ""}`}>
        <div className="plan-main" style={{ "--split": split }}>
          <BedMap beds={beds} landmarks={landmarks} plantingsByBed={todayByBed} conflictBeds={conflictBeds} selected={selected} onSelect={(next, add) => { if (!add) choose(next); else if (next?.kind === "planting") toggle(next.id); }}
            group={group} onGroup={placeGroup}
            editing={editing} tool={tool} isLocked={isLocked} onMove={move} onDraw={draw} newWidth={newWidth}
            brushing={!!brushRow} onFill={(bedId) => fill(bedId, brush.cropId, brush.varietyId)} dropBed={dropBed}
            onPlanting={(id, { bedId, start, length }) => {
              const p = plantings.find((x) => x.id === id);
              return bedId === p.bedId ? updatePlanting(p, { start, length }) : placeOn(p, bedId);
            }} />
          {view === "both" && <Splitter value={split} onChange={(n) => arrange({ split: clampSplit(n) })} />}
          <Timeline groups={groups} season={season} day={day} today={today} selectedId={selected?.kind === "planting" ? selected.id : null} selectedIds={selectedIds} onColor={setColor}
            onShiftMany={(days) => updateMany(group.map((p) => [p.id, shiftDates(p, days)]))} brushId={brush?.cropId} groupBy={groupBy} onGroupBy={setGroupBy}
            frosts={[{ day: `${season}-${lastFrost}`, label: "Last frost" }, { day: `${season}-${firstFrost}`, label: "First frost" }]}
            onDay={go} onBrush={startBrush} onAdd={(cropId) => addUnplaced(cropId)} onDragOver={bedAt} onDates={setDates}
            onSelect={(id, add) => { if (add) { setBrush(null); return toggle(id); } const p = plantings.find((x) => x.id === id); setBrush(null); choose({ kind: "planting", id }); if (p.bedId) show(p); }}
            onDrop={(it, bedId) => (it.ghost ? fill(bedId, it.cropId) : group.length > 1 && selectedIds.has(it.id) ? placeGroup(it.id, bedId) : placeOn(plantings.find((p) => p.id === it.id), bedId))} />
        </div>
        {planting && (
          <PlantingPanel key={planting.id} planting={planting} bed={bedOf(planting.bedId)} beds={[...data.beds].filter((b) => !isPerennial(b)).sort(byName)} crop={cropOf(planting.cropId)} season={season} varieties={data.varieties} past={past.get(planting.cropId)}
            conflicts={conflicts.filter((c) => c.a.id === planting.id || c.b.id === planting.id)}
            onUpdate={(changes) => updatePlanting(planting, changes)} onVariety={(id, ops) => updatePlanting(planting, { varietyId: id, ...(id && planting.varietyName && { varietyName: "" }) }, ops)} onBed={(id) => placeOn(planting, id)}
            onSuccession={() => addUnplaced(planting.cropId, planting)}
            onColor={(color) => setColor(planting.cropId, color)}
            onSaveDefault={(p, width) => run([["update", PLAN.crops, planting.cropId, { [`patterns.${width}`]: { rows: p.rows, spacing: p.spacing, staggered: !!p.staggered } }]], [["update", PLAN.crops, planting.cropId, { [`patterns.${width}`]: cropOf(planting.cropId).patterns?.[width] ?? null }]])}
            onRemove={() => { const { id, ...fields } = data.plantings.find((x) => x.id === planting.id); run([["delete", PLAN.plantings, id]], [["set", PLAN.plantings, id, fields]]); setSelected(null); }}
            onClose={() => setSelected(null)} />
        )}
        {group.length > 1 && (
          <aside className="card bed-panel" aria-label="Selected plantings">
            <div className="order-head"><h2 className="flush">{group.length} plantings selected</h2><button className="suggest" onClick={() => setSelected(null)}>Clear</button></div>
            <p className="muted small">Drag any one on the map to move them all, or on the timeline to change all their dates. Shift-click to add or remove one.</p>
            <ul className="items">
              {group.map((p) => (
                <li key={p.id}><span><span className="swatch inline" style={{ background: p.color }} /> {p.label} <span className="muted small">{p.bedId ? nameOf(p.bedId) : "Unplaced"}</span></span>
                  <button className="suggest" aria-label={`Remove ${p.label} from the selection`} onClick={() => toggle(p.id)}>✕</button></li>
              ))}
            </ul>
            <button className="btn" onClick={removeGroup}>Delete {group.length} plantings</button>
          </aside>
        )}
        {item && (
          <BedPanel key={item.id} kind={selected.kind} item={item} groups={layers.slice(0, -1)} plantings={(selected.kind === "bed" && allByBed.get(item.id)) || []}
            conflicts={conflicts.filter((c) => c.bedId === item.id)} day={day} editing={editing} locked={isLocked(item)} crops={pickable} onFill={(cropId) => fill(item.id, cropId)}
            onUpdate={updateItem} onDuplicate={duplicate} onDelete={remove} onDay={go} onClose={() => setSelected(null)} />
        )}
      </div>
    </div>
  );
}

// The bar between the map and the timeline. Drag it, use the arrow keys, or
// double-click to split the space evenly.
function Splitter({ value, onChange }) {
  const drag = (e) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.parentElement.getBoundingClientRect();
    onChange((e.clientY - box.top) / box.height);
  };
  return (
    <div className="splitter" role="separator" aria-orientation="horizontal" aria-label="Map and timeline sizes" aria-valuemin={12} aria-valuemax={88} aria-valuenow={Math.round(value * 100)} tabIndex={0}
      title="Drag to resize. Double-click to split evenly." onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={drag} onDoubleClick={() => onChange(0.5)}
      onKeyDown={(e) => { const step = { ArrowUp: -0.05, ArrowDown: 0.05 }[e.key]; if (step) { e.preventDefault(); onChange(value + step); } }} />
  );
}
