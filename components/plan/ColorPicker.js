"use client";

// A color swatch that opens the color picker. Saves once, when the picker closes,
// instead of on every shade passed along the way.
import { useEffect, useRef } from "react";

export default function ColorPicker({ value, label, onSave }) {
  const input = useRef(null);
  const save = useRef(onSave);
  useEffect(() => { save.current = onSave; });
  useEffect(() => { input.current.value = value || "#6b8e23"; }, [value]);
  useEffect(() => {
    const el = input.current;
    // React's onChange fires while dragging; the browser's own "change" fires at the end.
    const done = () => save.current(el.value);
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, []);
  return <input ref={input} type="color" className="color-dot" aria-label={label} title={label} defaultValue={value || "#6b8e23"} />;
}
