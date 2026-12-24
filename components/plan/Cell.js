"use client";

// Editable table cell. Saves when you leave it or press Enter; Escape undoes.
import { useEffect, useState } from "react";

export default function Cell({ value, onSave, type = "text", options, label, placeholder, list, min = 0 }) {
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => setDraft(value ?? ""), [value]);

  if (options) {
    return (
      <select className="cell" aria-label={label} value={value ?? ""} onChange={(e) => onSave(e.target.value || null)}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    );
  }

  const finish = (input) => {
    const text = String(draft).trim();
    // A half-typed number or date reads as "", so put the old value back.
    if (input.validity.badInput) { input.value = value ?? ""; return setDraft(value ?? ""); }
    const next = text === "" ? null : type === "number" ? Number(text) : text;
    if (type === "number" && next != null && (!Number.isFinite(next) || next < min)) return setDraft(value ?? "");
    if ((next ?? null) !== (value ?? null) && !(next == null && value === "")) onSave(next);
  };

  return (
    <input
      className={`cell cell-${type}`}
      type={type}
      step={type === "number" ? "any" : undefined}
      min={type === "number" ? min : undefined}
      aria-label={label}
      placeholder={placeholder}
      list={list}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => finish(e.target)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(value ?? "");
      }}
    />
  );
}
