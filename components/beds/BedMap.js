"use client";

// The map: pan by dragging, zoom with the wheel, buttons or two fingers. In edit
// mode, unlocked beds and landmarks can be dragged, rotated and drawn.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isPerennial } from "@/lib/plan/occupancy";
import { bedBetween, bedCorners, boundsOf, centerOf, normalizeAngle, rotatePoint, round, toBed } from "@/lib/plan/geometry";
import { groupMove, resized, scaledTo, shareLabel, slid } from "@/lib/plan/plantings";

const CLICK_PX = 4;
const PATH = 18; // inches
const clampScale = (s) => Math.min(60, Math.max(0.5, s));

export default function BedMap({ beds, landmarks, plantingsByBed, conflictBeds, selected, onSelect, editing, tool, isLocked, onMove, onDraw, newWidth, brushing, onFill, dropBed, onPlanting, group, onGroup }) {
  const svgRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 }); // unknown until measured
  const [view, setView] = useState(null); // { x, y: map feet at the top left, k: pixels per foot }
  const [drag, setDrag] = useState(null);
  // `group` is the selected plantings; several of them move as one.
  const picked = useMemo(() => new Set(group.map((p) => p.id)), [group]);
  const several = group.length > 1;
  const pointers = useRef(new Map());
  const pinch = useRef(null);

  const fit = useCallback(() => {
    if (!size.w) return;
    const b = boundsOf([...beds.flatMap(bedCorners), ...(beds.length ? [] : landmarks.flatMap((l) => l.points))]);
    const k = clampScale(Math.min(size.w / (b.w + 12), size.h / (b.h + 12)));
    setView({ k, x: b.x + b.w / 2 - size.w / k / 2, y: b.y + b.h / 2 - size.h / k / 2 });
  }, [beds, landmarks, size]);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(svgRef.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (!view) fit(); }, [view, fit]);
  // Making the map taller or shorter shows the whole farm again, unless it's been zoomed or moved.
  const moved = useRef(false);
  useEffect(() => { if (!moved.current) fit(); }, [size.h]); // eslint-disable-line react-hooks/exhaustive-deps
  // Show everything once the first beds arrive.
  const hadBeds = useRef(beds.length > 0);
  useEffect(() => {
    if (!hadBeds.current && beds.length) { hadBeds.current = true; fit(); }
  }, [beds.length, fit]);

  const zoomAt = useCallback((px, py, factor) => { moved.current = true; setView((v) => {
    if (!v) return v;
    const k = clampScale(v.k * factor);
    return { k, x: v.x + px / v.k - px / k, y: v.y + py / v.k - py / k };
  }); }, []);
  useEffect(() => {
    const el = svgRef.current;
    const wheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomAt]);

  const panTo = (next) => { moved.current = true; setView(next); };
  const v = view || { x: 0, y: 0, k: 3 };
  const at = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top, x: v.x + (e.clientX - r.left) / v.k, y: v.y + (e.clientY - r.top) / v.k };
  };

  const down = (e) => {
    if (e.button) return;
    const p = at(e);
    svgRef.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a.px - b.px, a.py - b.py);
      return setDrag(null);
    }
    const hit = e.target.closest("[data-kind]");
    let item = hit ? { kind: hit.dataset.kind, id: hit.dataset.id } : null;
    // While filling or editing the map, a click on a planting means the bed under it.
    if (item?.kind === "planting" && (editing || brushing)) item = { kind: "bed", id: hit.closest(".map-bed").dataset.id };
    const target = item && item.kind !== "planting" && (item.kind === "bed" ? beds : landmarks).find((x) => x.id === item.id);
    let mode = "pan";
    if (editing && tool) mode = "draw";
    else if (editing && e.target.closest("[data-rotate]")) mode = "rotate";
    else if (editing && target && selected?.id === item.id && !isLocked(target)) mode = "move";
    if (!editing && !brushing && item?.kind === "planting" && picked.has(item.id) && !e.shiftKey) mode = e.target.closest("[data-edge]")?.dataset.edge || "slide";
    setDrag({ mode, item: mode === "rotate" ? selected : item, start: p, now: p, view: v, moved: false });
  };

  const move = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = at(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const gap = Math.hypot(a.px - b.px, a.py - b.py);
      if (pinch.current) zoomAt((a.px + b.px) / 2, (a.py + b.py) / 2, gap / pinch.current);
      pinch.current = gap;
      return;
    }
    if (!drag) return;
    const moved = drag.moved || Math.hypot(p.px - drag.start.px, p.py - drag.start.py) > CLICK_PX;
    if (drag.mode === "pan" && moved) panTo({ ...drag.view, x: drag.view.x - (p.px - drag.start.px) / v.k, y: drag.view.y - (p.py - drag.start.py) / v.k });
    setDrag({ ...drag, now: p, moved });
  };

  const up = (e) => {
    const cancelled = e.type === "pointercancel";
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (!drag) return;
    setDrag(null);
    if (cancelled) return;
    // Finish exactly where the pointer was let go, not at the last drawn frame.
    const now = at(e);
    const end = { ...drag, now, moved: drag.moved || Math.hypot(now.px - drag.start.px, now.py - drag.start.py) > CLICK_PX };
    if (end.mode === "draw") return onDraw(tool, drawn(end));
    if (!end.moved) return brushing && end.item?.kind === "bed" ? onFill(end.item.id) : onSelect(end.item, e.shiftKey);
    if (end.mode === "slide" && several) {
      const { target, slide } = aim(end);
      return onGroup(end.item.id, target?.id ?? null, slide);
    }
    if (["start", "end", "slide"].includes(end.mode)) {
      const change = replanted(end);
      return change && onPlanting(end.item.id, change);
    }
    if (end.mode === "move" || end.mode === "rotate") onMove(end.item, (x) => dragged(x, end));
  };

  const drawn = ({ start, now, moved }) => {
    if (tool === "bed") return moved ? bedBetween(start, now, newWidth) : { x: round(start.x), y: round(start.y), length: 90, width: newWidth, angle: 0 };
    const end = moved ? now : { x: start.x + 20, y: start.y + 15 };
    const [a, b] = [{ x: round(start.x, 0.5), y: round(start.y, 0.5) }, { x: round(end.x, 0.5), y: round(end.y, 0.5) }];
    return { points: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }] };
  };

  const bedUnder = (point) => beds.find((b) => { const s = toBed(b, point); return s.along >= 0 && s.along <= b.length && s.across >= 0 && s.across <= b.width; });
  // For several plantings: the bed the dragged one is headed for, and how far along its
  // own bed it has slid. Wandering onto the path beside its own bed still counts as sliding.
  const aim = (d) => {
    const p = group.find((x) => x.id === d.item.id);
    const home = beds.find((b) => b.id === p?.bedId);
    if (!home) return { target: null, slide: 0 };
    const s = toBed(home, d.now);
    const beside = s.across > -PATH && s.across < home.width + PATH && s.along > -3 && s.along < home.length + 3;
    const target = bedUnder(d.now) || (beside ? home : null);
    const slide = slid(p, home, p.start + s.along - toBed(home, d.start).along, Math.min(8 / v.k, home.length * 0.03)).start - p.start;
    return { target, slide };
  };
  // Where the dragged planting would land. Edges catch at quarters, thirds and halves
  // when the pointer is close; everywhere else they move freely.
  const replanted = (d) => {
    const home = beds.find((b) => plantingsByBed.get(b.id)?.some((p) => p.id === d.item.id));
    const p = home && plantingsByBed.get(home.id).find((x) => x.id === d.item.id);
    if (!p) return null;
    const tolerance = Math.min(8 / v.k, home.length * 0.03);
    if (d.mode !== "slide") return { bed: home, bedId: home.id, ...resized(p, home, d.mode, toBed(home, d.now).along, tolerance) };
    const over = bedUnder(d.now);
    if (over && over.id !== home.id) return { bed: over, bedId: over.id, ...scaledTo(p, home.length, over) };
    return { bed: home, bedId: home.id, ...slid(p, home, p.start + toBed(home, d.now).along - toBed(home, d.start).along, tolerance) };
  };
  const sliding = drag?.moved && ["start", "end", "slide"].includes(drag.mode);
  const asGroup = sliding && several && drag.mode === "slide";
  const landing = sliding && !asGroup ? replanted(drag) : null;
  let landings = landing && [{ id: drag.item.id, ...landing }];
  if (asGroup) {
    const { target, slide } = aim(drag);
    landings = groupMove(group, group.find((p) => p.id === drag.item.id), target, beds, slide);
  }
  const plantingsFor = (bed) => {
    const list = plantingsByBed.get(bed.id);
    if (!landings) return list;
    const going = new Map(landings.map((l) => [l.id, l]));
    const rest = (list || []).filter((p) => !going.has(p.id));
    const arriving = landings.filter((l) => l.bedId === bed.id).flatMap((l) => {
      const p = shown.get(l.id);
      return p ? [{ ...p, start: l.start, length: l.length, from: l.from ?? p.from, to: l.to ?? p.to }] : [];
    });
    return arriving.length ? [...rest, ...arriving] : rest.length === list?.length ? list : rest;
  };
  const shown = new Map(landings ? [...plantingsByBed.values()].flat().map((p) => [p.id, p]) : []);

  const live = (kind, item) => (drag?.moved && ["move", "rotate"].includes(drag.mode) && drag.item?.kind === kind && drag.item.id === item.id ? dragged(item, drag) : item);
  const chosen = selected && (selected.kind === "bed" ? beds : landmarks).find((x) => x.id === selected.id);
  const preview = drag?.mode === "draw" && drag.moved ? drawn(drag) : null;

  return (
    <div className="map-wrap">
      <svg ref={svgRef} className={`bed-map${(editing && tool) || brushing ? " drawing" : ""}`} role="img" aria-label="Map of beds. Use the Go to bed list to choose a bed with the keyboard."
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <g transform={`scale(${v.k}) translate(${-v.x} ${-v.y})`}>
          {landmarks.map((l) => <Landmark key={l.id} item={live("landmark", l)} k={v.k} selected={chosen === l} />)}
          {beds.map((b) => (
            <Bed key={b.id} bed={live("bed", b)} plantings={plantingsFor(b)} selected={chosen === b} drop={dropBed === b.id} picked={picked} conflict={conflictBeds.has(b.id)} k={v.k} />
          ))}
          {preview && (preview.points
            ? <polygon points={preview.points.map((p) => `${p.x},${p.y}`).join(" ")} className="map-preview" />
            : <polygon points={bedCorners(preview).map((p) => `${p.x},${p.y}`).join(" ")} className="map-preview" />)}
          {editing && chosen && !tool && !isLocked(chosen) && <RotateHandle item={live(selected.kind, chosen)} k={v.k} />}
        </g>
        {landing && <text x={12} y={24} className="map-note">{landing.bed.name}: {round(landing.length, 0.1)} ft{shareLabel(landing.length, landing.bed.length) && ` · ${shareLabel(landing.length, landing.bed.length)}`}</text>}
        {asGroup && <text x={12} y={24} className={`map-note${landings ? "" : " bad"}`}>{landings ? `${group.length} plantings line up` : "Doesn't line up: let go to put them back"}</text>}
        {preview?.length && <text x={12} y={24} className="map-note">{preview.length} ft</text>}
      </svg>
      <div className="map-buttons">
        <button aria-label="Zoom in" onClick={() => zoomAt(size.w / 2, size.h / 2, 1.4)}>+</button>
        <button aria-label="Zoom out" onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / 1.4)}>−</button>
        <button onClick={() => { moved.current = false; fit(); }}>Fit</button>
      </div>
      <Scale k={v.k} />
    </div>
  );
}

const itemCenter = (item) => (item.points ? centerOf(item.points) : item);

// The item as it would be if the drag ended now. Moves snap to 3 inches, turns to 5°.
function dragged(item, { mode, start, now }) {
  if (mode === "move") {
    const [dx, dy] = [round(now.x - start.x, 0.25), round(now.y - start.y, 0.25)];
    if (item.points) return { ...item, points: item.points.map((p) => ({ x: round(p.x + dx), y: round(p.y + dy) })) };
    return { ...item, x: round(item.x + dx), y: round(item.y + dy) };
  }
  const c = itemCenter(item);
  const turn = ((Math.atan2(now.y - c.y, now.x - c.x) - Math.atan2(start.y - c.y, start.x - c.x)) * 180) / Math.PI;
  if (item.points) return { ...item, points: item.points.map((p) => rotatePoint(p, c, round(turn, 5))) };
  return { ...item, angle: normalizeAngle(round(item.angle + turn, 5)) };
}

const Bed = memo(function Bed({ bed, plantings = [], selected, conflict, k, drop, picked }) {
  const h = bed.width / 12;
  const font = Math.min(12 / k, h * 1.4);
  return (
    <g data-kind="bed" data-id={bed.id} transform={`translate(${bed.x} ${bed.y}) rotate(${bed.angle}) translate(${-bed.length / 2} ${-h / 2})`} className={`map-bed${selected ? " selected" : ""}${conflict ? " conflict" : ""}${drop ? " drop" : ""}${isPerennial(bed) ? " perennial" : ""}`}>
      <title>{`${bed.name || "Unnamed bed"}: ${bed.length} ft × ${bed.width}"${plantings.length ? ` – ${plantings.map((p) => p.label).join(", ")}` : isPerennial(bed) ? " – native perennials" : " – empty"}`}</title>
      <rect width={bed.length} height={h} />
      {plantings.map((p) => <Planting key={p.id} p={p} k={k} />)}
      {font * k >= 7 && <text x={0.6} y={h / 2} dy="0.35em" fontSize={font}>{bed.name}</text>}
      <rect className="map-outline" width={bed.length} height={h} />
      {plantings.filter((p) => picked.has(p.id)).map((p) => (
        <g key={p.id} data-kind="planting" data-id={p.id} className="map-picked">
          <rect x={p.start} width={p.length} y={p.from / 12} height={(p.to - p.from) / 12} />
          {picked.size === 1 && [["start", p.start], ["end", p.start + p.length]].map(([edge, x]) => <circle key={edge} data-edge={edge} cx={x} cy={h / 2} r={Math.max(7 / k, h * 0.35)}><title>Drag to change the length</title></circle>)}
        </g>
      ))}
    </g>
  );
});

// Rows run along the bed whichever way it faces, and each dot is one plant. Zoomed out,
// where dots would blur together, rows are drawn as lines.
function Planting({ p, k }) {
  const { rows, spacing, staggered } = p.pattern || {};
  const height = Math.max(0.2, (p.to - p.from) / 12);
  const gap = spacing / 12;
  const show = rows > 0 && spacing > 0 && (height / rows) * k >= 3;
  const dots = show && gap * k >= 4;
  const size = Math.min(gap || 1, height / (rows || 1)) * 0.55;
  return (
    <g data-kind="planting" data-id={p.id} className="map-planting">
      <rect x={p.start} width={p.length} y={p.from / 12} height={height} style={{ fill: p.color }} />
      {show && Array.from({ length: rows }, (_, i) => {
        const y = p.from / 12 + (height * (i + 0.5)) / rows;
        const x = p.start + (dots ? gap / 2 + (staggered && i % 2 ? gap / 2 : 0) : 0);
        return x < p.start + p.length && <line key={i} x1={x} x2={p.start + p.length - (dots ? 0.01 : 0)} y1={y} y2={y} strokeWidth={dots ? size : 1 / k} strokeLinecap={dots ? "round" : "butt"} strokeDasharray={dots ? `0 ${gap}` : undefined} />;
      })}
    </g>
  );
}

const Landmark = memo(function Landmark({ item, k, selected }) {
  const b = boundsOf(item.points);
  const c = centerOf(item.points);
  const font = 11 / k;
  return (
    <g data-kind="landmark" data-id={item.id} className={`map-landmark${selected ? " selected" : ""}`}>
      <title>{item.name || "Landmark"}</title>
      <polygon points={item.points.map((p) => `${p.x},${p.y}`).join(" ")} style={{ fill: item.color }} />
      {item.name && item.name.length * font * 0.55 < b.w && font < b.h && <text x={c.x} y={c.y} dy="0.35em" textAnchor="middle" fontSize={font}>{item.name}</text>}
    </g>
  );
});

function RotateHandle({ item, k }) {
  const c = itemCenter(item);
  const reach = item.points ? boundsOf(item.points).h / 2 : item.width / 24;
  const tip = rotatePoint({ x: c.x, y: c.y - reach - 28 / k }, c, item.angle || 0);
  return (
    <g data-rotate="1" className="map-rotate">
      <line x1={c.x} y1={c.y} x2={tip.x} y2={tip.y} />
      <circle cx={tip.x} cy={tip.y} r={9 / k}><title>Drag to rotate</title></circle>
    </g>
  );
}

function Scale({ k }) {
  const feet = [1, 2, 5, 10, 20, 50, 100, 200].find((f) => f * k >= 50) || 200;
  return <div className="map-scale" style={{ width: feet * k }}>{feet} ft</div>;
}
