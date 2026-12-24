"use client";

// Notion-style timeline: names on the left, bars on the right. Drag a bar sideways to
// change its dates, drag its ends to stretch it, or drag it onto a bed on the map.
import ColorPicker from "@/components/plan/ColorPicker";
import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, diffDays, formatDay } from "@/lib/plan/dates";
import { firstDay, shiftDates, stretchDates } from "@/lib/plan/plantings";

const ZOOMS = [["day", "Day", 44], ["week", "Week", 20], ["two", "2 weeks", 12], ["month", "Month", 6], ["quarter", "Quarter", 3], ["year", "Year", 0]];
const CLICK_PX = 4;
const HEAD = 44;
const month = (d, opts) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

function ticksFor(from, to, zoom) {
  const top = [];
  const low = [];
  const coarse = zoom === "quarter" || zoom === "year";
  for (let d = `${from.slice(0, 7)}-01`; d <= to; d = addDays(d, 32).slice(0, 7) + "-01") {
    const at = d < from ? from : d;
    if (!coarse) top.push({ d: at, text: month(d, { month: "long", year: "numeric" }) });
    else {
      low.push({ d: at, text: month(d, { month: "short" }) });
      if (d.slice(5, 7) === "01" || !top.length) top.push({ d: at, text: d.slice(0, 4) });
    }
  }
  if (!coarse) {
    const weekday = new Date(`${from}T00:00:00Z`).getUTCDay();
    const step = zoom === "day" ? 1 : 7;
    for (let d = step === 1 ? from : addDays(from, (8 - weekday) % 7); d <= to; d = addDays(d, step)) {
      low.push({ d, text: zoom === "day" ? month(d, { weekday: "narrow", day: "numeric" }) : String(Number(d.slice(8))) });
    }
  }
  return { top, low };
}

export default function Timeline({ groups, season, day, today, frosts, selectedId, selectedIds, brushId, onDay, onSelect, onDates, onShiftMany, onColor, onDragOver, onDrop, onBrush, onAdd, groupBy, onGroupBy }) {
  const scroller = useRef(null);
  const [zoom, setZoom] = useState("month");
  const [closed, setClosed] = useState(() => new Set());
  const [names, setNames] = useState(true);
  const [width, setWidth] = useState(800);
  const [drag, setDrag] = useState(null);

  const [from, to] = useMemo(() => {
    const days = groups.flatMap((g) => [...g.rows, ...(g.ghost ? [g.ghost] : [])]).flatMap((r) => [firstDay(r), r.ends]).filter(Boolean).sort();
    return [[`${season}-01-01`, days[0]].filter(Boolean).sort()[0], [`${season}-12-31`, days[days.length - 1]].filter(Boolean).sort()[1] || `${season}-12-31`];
  }, [groups, season]);

  const left = !names ? 0 : width < 600 ? 170 : 260;
  const total = diffDays(from, to) + 1;
  const px = zoom === "year" ? Math.max(1, (width - left - 2) / total) : ZOOMS.find((z) => z[0] === zoom)[2];
  const x = (d) => diffDays(from, d) * px;
  const { top, low } = useMemo(() => ticksFor(from, to, zoom), [from, to, zoom]);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(scroller.current);
    return () => ro.disconnect();
  }, []);

  const showDay = (d, always) => {
    const el = scroller.current;
    const at = diffDays(from, d) * px;
    const room = el.clientWidth - left;
    if (always || at < el.scrollLeft || at > el.scrollLeft + room) el.scrollLeft = Math.max(0, at - room / 3);
  };
  // Keep the map's date in view when it changes or the zoom does.
  useEffect(() => { showDay(day); }, [day, zoom, from]); // eslint-disable-line react-hooks/exhaustive-deps
  // Bring a planting chosen on the map into view.
  useEffect(() => {
    const el = scroller.current;
    const row = selectedId && el.querySelector(`[data-row="${CSS.escape(selectedId)}"]`);
    if (!row) return;
    // Scrolls only the timeline: scrollIntoView would move the whole page too.
    const box = el.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    if (at.top < box.top + HEAD) el.scrollTop -= box.top + HEAD - at.top;
    else if (at.bottom > box.bottom) el.scrollTop += at.bottom - box.bottom + 8;
    const b = row.querySelector(".tl-bar").getBoundingClientRect();
    const edge = box.left + left;
    if (b.left < edge || b.right > box.right) el.scrollLeft += b.left - edge - 24;
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (e, item, edge) => {
    if (e.button) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ item, edge, x0: e.clientX, y0: e.clientY, scroll0: scroller.current.scrollLeft, x: e.clientX, y: e.clientY, days: 0, moved: false, over: null });
  };
  const step = (e, d) => {
    const moved = d.moved || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > CLICK_PX;
    const over = moved && !d.edge ? onDragOver(e.clientX, e.clientY) : null;
    const days = d.item.ghost || over ? 0 : Math.round((e.clientX - d.x0 + scroller.current.scrollLeft - d.scroll0) / px);
    return { ...d, x: e.clientX, y: e.clientY, moved, over, days };
  };
  const move = (e) => { if (drag) setDrag(step(e, drag)); };
  const end = (e) => {
    if (!drag) return;
    const d = step(e, drag);
    setDrag(null);
    onDragOver(null);
    if (e.type === "pointercancel") return;
    if (!d.moved) return d.item.ghost ? onBrush(d.item.cropId) : onSelect(d.item.id, e.shiftKey);
    if (d.over) return onDrop(d.item, d.over);
    if (d.days && together(d.item, d.edge)) return onShiftMany(d.days);
    if (d.days && !d.item.ghost) onDates(d.item, d.edge ? stretchDates(d.item, d.edge, d.days) : shiftDates(d.item, d.days));
  };
  const live = (item) => (drag?.moved && (drag.item.id === item.id || (together(drag.item, drag.edge) && selectedIds.has(item.id))) && drag.days ? { ...item, ...(drag.edge ? stretchDates(item, drag.edge, drag.days) : shiftDates(item, drag.days)) } : item);
  // Dragging one of several selected bars moves them all.
  const together = (item, edge) => !edge && selectedIds.size > 1 && selectedIds.has(item.id);
  const handlers = (item, edge) => ({ onPointerDown: (e) => start(e, item, edge), onPointerMove: move, onPointerUp: end, onPointerCancel: end });

  const bar = (raw) => {
    const item = live(raw);
    const a = firstDay(item);
    const w = Math.max(6, x(item.ends) - x(a));
    const part = (s, e) => ({ left: `${((x(s) - x(a)) / w) * 100}%`, width: `${((x(e) - x(s)) / w) * 100}%` });
    const harvest = item.harvestStart && item.harvestStart < item.ends ? item.harvestStart : null;
    const text = [item.seedingDate && `Nursery ${formatDay(item.seedingDate)}`, `Planted ${formatDay(item.begins)}`, harvest && `Harvest ${formatDay(harvest)}`, `Done ${formatDay(item.ends)}`].filter(Boolean).join(" · ");
    return (
      <div className={`tl-bar${item.ghost ? " ghost" : ""}${selectedIds.has(item.id) ? " selected" : ""}${drag?.moved && drag.item.id === item.id ? " dragging" : ""}`}
        style={{ left: x(a), width: w, "--bar": item.color }} title={`${item.label}\n${text}`} role="button" tabIndex={0}
        aria-label={`${item.label}. ${text}. ${item.ghost ? "Not placed yet" : item.bedName ? `In ${item.bedName}` : "Unplaced"}`}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); return item.ghost ? onBrush(item.cropId) : onSelect(item.id, e.shiftKey); }
          const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (n && !item.ghost) { e.preventDefault(); const by = n * (e.shiftKey ? 7 : 1); if (together(raw)) onShiftMany(by); else onDates(raw, shiftDates(raw, by)); }
        }}
        {...handlers(raw)}>
        {item.seedingDate && <span className="tl-nursery" style={part(item.seedingDate, item.begins)} />}
        <span className="tl-growing" style={part(item.begins, harvest || item.ends)} />
        {harvest && <span className="tl-harvest" style={part(harvest, item.ends)} />}
        <span className="tl-text">{item.ghost ? "Drag to a bed" : [item.barText || item.label, item.bedName || "Unplaced"].join(" · ")}</span>
        {!item.ghost && <><i className="tl-end start" {...handlers(raw, "start")} /><i className="tl-end end" {...handlers(raw, "end")} /></>}
      </div>
    );
  };

  const toggle = (id) => setClosed((c) => { const n = new Set(c); if (!n.delete(id)) n.add(id); return n; });
  const allClosed = groups.length > 0 && groups.every((g) => closed.has(g.id));

  return (
    <section className="timeline" aria-label="Crop timeline">
      <div className="tl-tools">
        <button className="chip" aria-pressed={names} onClick={() => setNames(!names)}>{names ? "« Hide names" : "» Show names"}</button>
        <button className="chip" onClick={() => setClosed(allClosed ? new Set() : new Set(groups.map((g) => g.id)))}>{allClosed ? "Open all" : "Close all"}</button>
        <label className="small">Group by <select value={groupBy} onChange={(e) => onGroupBy(e.target.value)}><option value="crop">Crop</option><option value="bed">Bed</option></select></label>
        <span className="tl-key small muted"><i className="nursery" /> Nursery <i className="growing" /> Growing <i className="harvest" /> Harvest</span>
        <span className="tl-right">
          <select aria-label="Timeline zoom" value={zoom} onChange={(e) => setZoom(e.target.value)}>{ZOOMS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>
          <button className="chip" onClick={() => { onDay(today); if (today >= from && today <= to) showDay(today, true); }}>Today</button>
        </span>
      </div>
      <div className="tl-scroll" ref={scroller}>
        <div className="tl-body" style={{ width: left + total * px, "--names": `${left}px` }}>
          <div className="tl-head">
            {names && <div className="tl-name tl-corner" style={{ width: left }}>Crop</div>}
            <div className="tl-ticks" onClick={(e) => onDay(addDays(from, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / px)))} title="Click to show this day on the map">
              {top.map((t) => <span key={`t${t.d}`} className="tl-top" style={{ left: x(t.d) }}>{t.text}</span>)}
              {low.map((t) => <span key={`l${t.d}`} className="tl-low" style={{ left: x(t.d) }}>{t.text}</span>)}
            </div>
          </div>
          <div className="tl-lines" style={{ left }} aria-hidden="true">
            {low.map((t) => <i key={t.d} style={{ left: x(t.d) }} />)}
            {frosts.map((f) => f.day >= from && f.day <= to && <b key={f.label} className="tl-frost" style={{ left: x(f.day) }}><span>{f.label}</span></b>)}
            {day >= from && day <= to && <b className="tl-day" style={{ left: x(day) }} />}
          </div>
          {groups.map((g) => (
            <div key={g.id}>
              <div className={`tl-row tl-group${brushId && brushId === g.cropId ? " brushing" : ""}`} data-group={g.id}>
                {names && (
                  <div className="tl-name" style={{ width: left }}>
                    <button className="tl-toggle" aria-expanded={!closed.has(g.id)} aria-label={`${closed.has(g.id) ? "Open" : "Close"} ${g.label}`} onClick={() => toggle(g.id)}>{closed.has(g.id) ? "▸" : "▾"}</button>
                    <span className="tl-label">
                      <strong>{g.color && <ColorPicker label={`Color for ${g.label}`} value={g.color} onSave={(color) => onColor(g.cropId, color)} />} {g.label}</strong>
                      {g.progress && <span className={`tl-progress${g.progress.met ? " met" : ""}`}><span style={{ width: `${Math.min(100, (g.progress.share || 0) * 100)}%` }} /><em>{g.progress.text}</em></span>}
                    </span>
                    {g.cropId && <span className="tl-actions"><button className="suggest" title={`Click beds to fill them with ${g.label}`} onClick={() => onBrush(g.cropId)}>Fill</button><button className="suggest" title={`Add another planting of ${g.label}`} aria-label={`Add a planting of ${g.label}`} onClick={() => onAdd(g.cropId)}>+</button></span>}
                  </div>
                )}
                <div className="tl-track">{g.ghost && bar(g.ghost)}</div>
              </div>
              {!closed.has(g.id) && g.rows.map((r) => (
                <div key={r.id} className="tl-row" data-row={r.id}>
                  {names && <div className="tl-name tl-child" style={{ width: left }}><button className="tl-pick" aria-pressed={selectedIds.has(r.id)} onClick={(e) => onSelect(r.id, e.shiftKey)}>{r.rowText}</button></div>}
                  <div className="tl-track">{bar(r)}</div>
                </div>
              ))}
            </div>
          ))}
          {!groups.length && <p className="empty">Nothing to plan yet. Sync Notion or add a crop to the Master plan.</p>}
        </div>
      </div>
      {drag?.moved && !drag.edge && (drag.over || drag.item.ghost || !drag.days) && <div className="tl-chip" style={{ left: drag.x + 12, top: drag.y + 12 }}>{together(drag.item) ? `${selectedIds.size} plantings` : drag.item.label}</div>}
      {drag?.moved && drag.days !== 0 && <div className="tl-chip" style={{ left: drag.x + 12, top: drag.y + 12 }}>{formatDay(firstDay(live(drag.item)))} – {formatDay(live(drag.item).ends)}</div>}
    </section>
  );
}
