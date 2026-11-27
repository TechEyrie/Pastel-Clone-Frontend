import type { Anchor, CanvasStatus, CommentRow, Severity } from "./types";

export type Tool = "pin" | "region" | "ellipse" | "arrow" | "line" | "marker" | "browse";
export type Filter =
  | "all"
  | "open"
  | "blockers"
  | "recheck"
  | "resolved"
  | "mine"
  | "assigned"
  | "team";
export type Draft = { anchor: Anchor };

export function anchorPoint(anchor: Anchor): { x: number; y: number } {
  return { x: anchor.x, y: anchor.y };
}

export type AnchorBox = { x: number; y: number; w: number; h: number };

/** Bounding box of an anchor, in 0..1 page space. A pin has no area. */
export function anchorBox(anchor: Anchor): AnchorBox {
  switch (anchor.kind) {
    case "line":
    case "arrow":
      return {
        x: Math.min(anchor.x, anchor.x2),
        y: Math.min(anchor.y, anchor.y2),
        w: Math.abs(anchor.x2 - anchor.x),
        h: Math.abs(anchor.y2 - anchor.y),
      };
    case "region":
    case "ellipse":
      return { x: anchor.x, y: anchor.y, w: anchor.w, h: anchor.h };
    case "path": {
      const xs = anchor.points.map(([px]) => px);
      const ys = anchor.points.map(([, py]) => py);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    default:
      return { x: anchor.x, y: anchor.y, w: 0, h: 0 };
  }
}

/** Comments are numbered per page, in the order they were left. */
export function numberComments(comments: CommentRow[]): Map<string, number> {
  const counters = new Map<string, number>();
  const numbers = new Map<string, number>();
  for (const comment of comments) {
    const next = (counters.get(comment.page_id) ?? 0) + 1;
    counters.set(comment.page_id, next);
    numbers.set(comment.id, next);
  }
  return numbers;
}

export function filterComments(
  comments: CommentRow[],
  filter: Filter,
  me: string,
): CommentRow[] {
  switch (filter) {
    case "open":
      return comments.filter((c) => !c.resolved_at);
    case "blockers":
      return comments.filter((c) => !c.resolved_at && (c.severity || "fix") === "blocker");
    case "recheck":
      return comments.filter((c) => !c.resolved_at && Boolean(c.recheck_at));
    case "resolved":
      return comments.filter((c) => Boolean(c.resolved_at));
    case "mine":
      return comments.filter(
        (c) =>
          (Boolean(c.author_user_id) && c.author_user_id === me) ||
          (Boolean(c.author_guest_id) && c.author_guest_id === me) ||
          (!c.author_user_id && !c.author_guest_id && c.author_key === me),
      );
    case "assigned":
      return comments.filter((c) => Boolean(c.assignee_user_id) && c.assignee_user_id === me);
    case "team":
      return comments.filter((c) => c.author_kind === "team" || c.author_kind === "owner");
    default:
      return comments;
  }
}

export const STATUS_LABELS: Record<CanvasStatus, string> = {
  draft: "Draft",
  in_review: "In review",
  waiting: "Waiting on client",
  changes: "Changes requested",
  approved: "Approved",
  archived: "Archived",
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  blocker: "Blocker",
  fix: "Should fix",
  nit: "Nit",
};

export const SEVERITY_ORDER: Record<Severity, number> = { blocker: 0, fix: 1, nit: 2 };

export function severityOf(comment: { severity?: Severity }): Severity {
  return comment.severity === "blocker" || comment.severity === "nit" ? comment.severity : "fix";
}

/** Open blockers first inside a page, then the original order. */
export function sortThreads(comments: CommentRow[]): CommentRow[] {
  return [...comments].sort((a, b) => {
    const aDone = Boolean(a.resolved_at) ? 1 : 0;
    const bDone = Boolean(b.resolved_at) ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return SEVERITY_ORDER[severityOf(a)] - SEVERITY_ORDER[severityOf(b)];
  });
}

export const TOOL_HINTS: Record<Tool, string> = {
  pin: "Comment — click anywhere on the page to drop a pin.",
  region: "Box — drag a rectangle around the area you mean.",
  ellipse: "Circle — drag around the element (hold Shift for a perfect circle).",
  arrow: "Arrow — drag from the problem to what causes it (Shift locks the angle).",
  line: "Line — drag to underline or separate something (Shift locks the angle).",
  marker: "Marker — draw freehand around it.",
  browse: "Browse — the tools are asleep. Pick one to add feedback again.",
};

export const TOOL_SHORTCUTS: Record<Tool, string> = {
  pin: "V",
  region: "R",
  ellipse: "O",
  arrow: "A",
  line: "L",
  marker: "M",
  browse: "H",
};
