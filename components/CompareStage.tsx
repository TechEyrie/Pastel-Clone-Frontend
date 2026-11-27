"use client";

import { useState } from "react";
import { Eye, X } from "lucide-react";
import { relativeTime } from "@/lib/format";
import type { PageRow } from "@/lib/types";

/**
 * Before/after for a page that has been re-captured: the current shot sits on
 * top, the previous one is revealed left of the handle. Comments are hidden
 * here on purpose — the question this answers is "did the fix land?".
 */
export function CompareStage({ page, onClose }: { page: PageRow; onClose: () => void }) {
  const [pos, setPos] = useState(50);
  const before = page.history?.[0];
  if (!before) return null;

  return (
    <div className="compare">
      <div className="compare-head">
        <Eye size={14} />
        <strong>Before / after</strong>
        <span className="muted tiny">
          previous {relativeTime(before.captured_at)} · now {relativeTime(page.captured_at)}
        </span>
        <div className="grow" />
        <button type="button" className="icon-btn" onClick={onClose} title="Back to the comments">
          <X size={14} />
        </button>
      </div>

      <div className="compare-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="compare-after" src={page.image_url || ""} alt="" draggable={false} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="compare-before"
          src={before.image_url}
          alt=""
          draggable={false}
          style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
        />
        {pos > 6 && <span className="compare-tag" style={{ left: 10 }}>Before</span>}
        {pos < 94 && <span className="compare-tag" style={{ right: 10 }}>After</span>}
        <div className="compare-divider" style={{ left: `${pos}%` }} />
      </div>

      <div className="compare-controls">
        <input
          type="range"
          min={0}
          max={100}
          value={pos}
          onChange={(event) => setPos(Number(event.target.value))}
          aria-label="How much of the previous capture to show"
        />
        <span className="muted tiny">Drag to wipe between the two captures.</span>
      </div>
    </div>
  );
}
