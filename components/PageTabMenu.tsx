"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Pencil, RefreshCw, Trash2 } from "lucide-react";

/**
 * The "…" on a page tab. Every action is reachable with the keyboard, so
 * dragging is never the only way to reorder or rename a page.
 */
export function PageTabMenu({
  title,
  index,
  count,
  canEdit,
  canRecapture,
  onRename,
  onDelete,
  onMove,
  onRecapture,
}: {
  title: string;
  index: number;
  count: number;
  canEdit: boolean;
  canRecapture: boolean;
  onRename: () => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
  onRecapture: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!canEdit) return null;

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <div className="tab-menu" ref={ref}>
      <button
        type="button"
        className="page-tab-more"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Page options for ${title}`}
        title="Page options"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        ⋯
      </button>
      {open && (
        <div className="tab-menu-pop" role="menu" aria-label={`Page options for ${title}`}>
          <button role="menuitem" type="button" onClick={() => run(onRename)}>
            <Pencil size={13} /> Rename page
          </button>
          {canRecapture && (
            <button role="menuitem" type="button" onClick={() => run(onRecapture)}>
              <RefreshCw size={13} /> Re-capture
            </button>
          )}
          <button
            role="menuitem"
            type="button"
            disabled={index === 0}
            onClick={() => run(() => onMove(-1))}
          >
            <ArrowLeft size={13} /> Move left
          </button>
          <button
            role="menuitem"
            type="button"
            disabled={index === count - 1}
            onClick={() => run(() => onMove(1))}
          >
            <ArrowRight size={13} /> Move right
          </button>
          <div className="tab-menu-sep" />
          <button
            role="menuitem"
            type="button"
            className="is-danger"
            disabled={count <= 1}
            onClick={() => run(onDelete)}
          >
            <Trash2 size={13} /> Delete page
          </button>
          {count <= 1 && <span className="tab-menu-hint">A card needs one page.</span>}
        </div>
      )}
    </div>
  );
}
