"use client";

import { Fragment, useCallback, useRef, useState, type RefObject } from "react";
import type { Anchor, CommentRow, PageRow } from "@/lib/types";
import type { Tool } from "@/lib/ui";

type Box = { x: number; y: number; w: number; h: number };
type Span = { x: number; y: number; x2: number; y2: number };

/** Arrow head triangle in the 0..100 viewBox, corrected for the page's aspect ratio. */
function arrowHead(span: Span, aspect: number): string {
  const dx = (span.x2 - span.x) * aspect;
  const dy = span.y2 - span.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const size = Math.min(0.02, length * 0.35);
  const baseX = span.x2 - (ux * size) / aspect;
  const baseY = span.y2 - uy * size;
  const wingX = (-uy * size * 0.55) / aspect;
  const wingY = ux * size * 0.55;
  return [
    `${(baseX + wingX) * 100},${(baseY + wingY) * 100}`,
    `${span.x2 * 100},${span.y2 * 100}`,
    `${(baseX - wingX) * 100},${(baseY - wingY) * 100}`,
  ].join(" ");
}

export function SnapshotStage({
  page,
  comments,
  numbers,
  tool,
  draft,
  selectedId,
  onDraft,
  onSelect,
  imageRef,
}: {
  page: PageRow;
  comments: CommentRow[];
  numbers: Map<string, number>;
  tool: Tool;
  draft: Anchor | null;
  selectedId: string | null;
  onDraft: (anchor: Anchor) => void;
  onSelect: (id: string | null) => void;
  imageRef: RefObject<HTMLImageElement | null>;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [span, setSpan] = useState<Span | null>(null);
  const [marking, setMarking] = useState<[number, number][] | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  // Normalised coordinates are square, the page is not — keep shapes honest.
  const aspect = page.width && page.height ? page.width / page.height : 1;
  const isBoxTool = tool === "region" || tool === "ellipse";
  const isSpanTool = tool === "arrow" || tool === "line";

  const point = useCallback(
    (event: { clientX: number; clientY: number }) => {
      const img = imageRef.current;
      if (!img) return { x: 0, y: 0 };
      const rect = img.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      return { x, y };
    },
    [imageRef],
  );

  const down = (event: React.PointerEvent) => {
    if (tool === "browse") return;
    if ((event.target as HTMLElement).closest("[data-mark]")) return;
    event.preventDefault();
    const { x, y } = point(event);

    if (tool === "pin") {
      onSelect(null);
      onDraft({ kind: "point", x, y });
      return;
    }

    startRef.current = { x, y };
    if (isBoxTool) setBox({ x, y, w: 0, h: 0 });
    else if (isSpanTool) setSpan({ x, y, x2: x, y2: y });
    else setMarking([[x, y]]);
    layer.current?.setPointerCapture(event.pointerId);
  };

  const move = (event: React.PointerEvent) => {
    const start = startRef.current;
    if (!start) return;
    const { x, y } = point(event);

    if (isBoxTool) {
      let w = x - start.x;
      let h = y - start.y;
      if (event.shiftKey) {
        const side = Math.max(Math.abs(w) * aspect, Math.abs(h));
        w = (Math.sign(w || 1) * side) / aspect;
        h = Math.sign(h || 1) * side;
      }
      setBox({
        x: Math.min(start.x, start.x + w),
        y: Math.min(start.y, start.y + h),
        w: Math.abs(w),
        h: Math.abs(h),
      });
      return;
    }

    if (isSpanTool) {
      let x2 = x;
      let y2 = y;
      if (event.shiftKey) {
        const dx = (x - start.x) * aspect;
        const dy = y - start.y;
        const step = Math.PI / 4;
        const angle = Math.round(Math.atan2(dy, dx) / step) * step;
        const length = Math.hypot(dx, dy);
        x2 = start.x + (Math.cos(angle) * length) / aspect;
        y2 = start.y + Math.sin(angle) * length;
      }
      setSpan({ x: start.x, y: start.y, x2, y2 });
      return;
    }

    if (tool === "marker") {
      setMarking((prev) => {
        if (!prev) return prev;
        const last = prev[prev.length - 1];
        if (Math.hypot(last[0] - x, last[1] - y) < 0.004) return prev;
        return [...prev, [x, y]];
      });
    }
  };

  const up = () => {
    if (box && box.w > 0.012 && box.h > 0.008) {
      onSelect(null);
      onDraft({ kind: tool === "ellipse" ? "ellipse" : "region", ...box });
    }
    if (span && Math.hypot((span.x2 - span.x) * aspect, span.y2 - span.y) > 0.02) {
      onSelect(null);
      onDraft({ kind: tool === "arrow" ? "arrow" : "line", ...span });
    }
    if (marking && marking.length > 2) {
      onSelect(null);
      onDraft({ kind: "path", x: marking[0][0], y: marking[0][1], points: marking });
    }
    setBox(null);
    setSpan(null);
    setMarking(null);
    startRef.current = null;
  };

  return (
    <div className="shot">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={imageRef} src={page.image_url || ""} alt="" draggable={false} />
      <div
        ref={layer}
        className={`shot-layer is-${tool}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {comments.map((comment) => {
          const number = numbers.get(comment.id) ?? 0;
          const selected = selectedId === comment.id;
          const resolved = Boolean(comment.resolved_at);
          const team = comment.visibility === "team";
          const anchor = comment.anchor;
          const recheck = !resolved && Boolean(comment.recheck_at);
          const sev = comment.severity || "fix";
          const pinClass = `pin${selected ? " is-selected" : ""}${resolved ? " is-resolved" : ""}${team ? " is-team" : ""}${recheck ? " is-recheck" : ""}`;
          const flagClass = `${team ? " is-team" : ""}${resolved ? " is-resolved" : ""}${recheck ? " is-recheck" : ""}`;
          const select = (event: { stopPropagation: () => void }) => {
            event.stopPropagation();
            onSelect(comment.id);
          };

          if (anchor.kind === "region" || anchor.kind === "ellipse") {
            const shape = anchor.kind === "ellipse" ? "ellipse-mark" : "region-mark";
            return (
              <button
                key={comment.id}
                type="button"
                data-mark="1"
                className={`${shape}${selected ? " is-selected" : ""}${flagClass}`}
                style={{
                  left: `${anchor.x * 100}%`,
                  top: `${anchor.y * 100}%`,
                  width: `${anchor.w * 100}%`,
                  height: `${anchor.h * 100}%`,
                }}
                onClick={select}
                aria-label={`Comment ${number}`}
              >
                <span className={pinClass} data-sev={sev} style={{ left: 0, top: 0 }}>
                  {number}
                </span>
              </button>
            );
          }

          if (anchor.kind === "line" || anchor.kind === "arrow") {
            return (
              <Fragment key={comment.id}>
                <svg
                  className={`shape-mark${flagClass}`}
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  data-mark="1"
                  onClick={select}
                  aria-label={`Comment ${number}`}
                >
                  <line
                    x1={anchor.x * 100}
                    y1={anchor.y * 100}
                    x2={anchor.x2 * 100}
                    y2={anchor.y2 * 100}
                    style={{ pointerEvents: "stroke", cursor: "pointer" }}
                  />
                  {anchor.kind === "arrow" && (
                    <polygon className="arrow-head" points={arrowHead(anchor, aspect)} style={{ pointerEvents: "none" }} />
                  )}
                </svg>
                <button
                  type="button"
                  data-mark="1"
                  data-sev={sev}
                  className={pinClass}
                  style={{ left: `${anchor.x * 100}%`, top: `${anchor.y * 100}%` }}
                  onClick={select}
                  aria-label={`Comment ${number}`}
                >
                  {number}
                </button>
              </Fragment>
            );
          }

          if (anchor.kind === "path") {
            const points = anchor.points.map(([px, py]) => `${px * 100},${py * 100}`).join(" ");
            return (
              <Fragment key={comment.id}>
                <svg
                  className={`path-mark${flagClass}`}
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  data-mark="1"
                  onClick={select}
                  aria-label={`Comment ${number}`}
                >
                  <polyline points={points} style={{ pointerEvents: "stroke", cursor: "pointer" }} />
                </svg>
                <button
                  type="button"
                  data-mark="1"
                  data-sev={sev}
                  className={pinClass}
                  style={{ left: `${anchor.x * 100}%`, top: `${anchor.y * 100}%` }}
                  onClick={select}
                  aria-label={`Comment ${number}`}
                >
                  {number}
                </button>
              </Fragment>
            );
          }

          return (
            <button
              key={comment.id}
              type="button"
              data-mark="1"
              data-sev={sev}
              className={pinClass}
              style={{ left: `${anchor.x * 100}%`, top: `${anchor.y * 100}%` }}
              onClick={select}
            >
              {number}
            </button>
          );
        })}

        {draft?.kind === "point" && (
          <span
            className="pin is-draft"
            style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, pointerEvents: "none" }}
          />
        )}
        {draft && (draft.kind === "region" || draft.kind === "ellipse") && (
          <span
            className={`${draft.kind === "ellipse" ? "ellipse-mark" : "region-mark"} is-selected`}
            style={{
              left: `${draft.x * 100}%`,
              top: `${draft.y * 100}%`,
              width: `${draft.w * 100}%`,
              height: `${draft.h * 100}%`,
              pointerEvents: "none",
            }}
          />
        )}
        {draft && (draft.kind === "line" || draft.kind === "arrow") && (
          <svg className="shape-mark" viewBox="0 0 100 100" preserveAspectRatio="none">
            <line x1={draft.x * 100} y1={draft.y * 100} x2={draft.x2 * 100} y2={draft.y2 * 100} />
            {draft.kind === "arrow" && <polygon className="arrow-head" points={arrowHead(draft, aspect)} />}
          </svg>
        )}
        {draft?.kind === "path" && (
          <svg className="path-mark" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline points={draft.points.map(([px, py]) => `${px * 100},${py * 100}`).join(" ")} />
          </svg>
        )}

        {box && (
          <span
            className={`draw-rect${tool === "ellipse" ? " is-ellipse" : ""}`}
            style={{
              left: `${box.x * 100}%`,
              top: `${box.y * 100}%`,
              width: `${box.w * 100}%`,
              height: `${box.h * 100}%`,
            }}
          />
        )}
        {span && (
          <svg className="shape-mark is-draft" viewBox="0 0 100 100" preserveAspectRatio="none">
            <line x1={span.x * 100} y1={span.y * 100} x2={span.x2 * 100} y2={span.y2 * 100} />
            {tool === "arrow" && <polygon className="arrow-head" points={arrowHead(span, aspect)} />}
          </svg>
        )}
        {marking && marking.length > 1 && (
          <svg className="path-mark" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline points={marking.map(([px, py]) => `${px * 100},${py * 100}`).join(" ")} />
          </svg>
        )}
      </div>
    </div>
  );
}
