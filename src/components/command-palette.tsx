"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export interface PaletteItem { href: string; label: string; hint?: string }

/** Ctrl+K (or Cmd+K) opens a list of pages and actions. Type to filter, arrows to move, Enter to go, Esc to close. */
export function CommandPalette({ items }: { items: PaletteItem[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? items.filter((i) => `${i.label} ${i.hint ?? ""}`.toLowerCase().includes(t)) : items;
  }, [q, items]);

  const open = () => { setQ(""); setAt(0); ref.current?.showModal(); input.current?.focus(); };
  const close = () => ref.current?.close();
  const go = (i?: PaletteItem) => { if (!i) return; close(); router.push(i.href); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (ref.current?.open) close(); else open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button type="button" className="palette-btn" onClick={open} aria-label="Search pages and actions">
        <Search className="icon" aria-hidden="true" />
        <span>Jump to</span>
        <kbd>Ctrl K</kbd>
      </button>
      <dialog ref={ref} className="sheet palette" aria-label="Jump to a page" onClick={(e) => { if (e.target === ref.current) close(); }}>
        <div className="palette-box">
          <input
            ref={input}
            className="input"
            value={q}
            onChange={(e) => { setQ(e.target.value); setAt(0); }}
            placeholder="Type a page or action"
            aria-label="Type a page or action"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setAt((a) => Math.min(shown.length - 1, a + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); go(shown[at]); }
            }}
          />
          <ul id="palette-list" role="listbox" className="palette-list">
            {shown.map((i, n) => (
              <li key={i.href + i.label} role="option" aria-selected={n === at}>
                <button type="button" className={n === at ? "on" : ""} onMouseEnter={() => setAt(n)} onClick={() => go(i)}>
                  <span>{i.label}</span>
                  {i.hint && <small>{i.hint}</small>}
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="palette-none">Nothing matches &quot;{q}&quot;. Try a shorter word.</li>}
          </ul>
        </div>
      </dialog>
    </>
  );
}
