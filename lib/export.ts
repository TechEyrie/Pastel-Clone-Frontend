import { apiUrl } from "./client";
import { hostOf } from "./format";
import type { Anchor, Attachment, CanvasRow, CommentRow, PageRow } from "./types";
import { anchorBox } from "./ui";

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** How a comment's mark would be described to someone who cannot see the page. */
export function anchorLabel(anchor: Anchor): string {
  const box = anchorBox(anchor);
  switch (anchor.kind) {
    case "point":
      return `pin at ${pct(anchor.x)}, ${pct(anchor.y)}`;
    case "region":
      return `box ${pct(anchor.x)}, ${pct(anchor.y)} (${pct(anchor.w)} × ${pct(anchor.h)})`;
    case "ellipse":
      return `circle ${pct(anchor.x)}, ${pct(anchor.y)} (${pct(anchor.w)} × ${pct(anchor.h)})`;
    case "line":
      return `line from ${pct(anchor.x)}, ${pct(anchor.y)} to ${pct(anchor.x2)}, ${pct(anchor.y2)}`;
    case "arrow":
      return `arrow from ${pct(anchor.x)}, ${pct(anchor.y)} to ${pct(anchor.x2)}, ${pct(anchor.y2)}`;
    default:
      return `marker around ${pct(box.x)}, ${pct(box.y)} (${pct(box.w)} × ${pct(box.h)})`;
  }
}

function absolute(url: string, origin: string): string {
  if (!url.startsWith("/")) return url;
  const prefixed = apiUrl(url);
  return prefixed.startsWith("/") ? `${origin}${prefixed}` : prefixed;
}

function attachmentLine(attachment: Attachment, origin: string): string {
  const url = absolute(attachment.url, origin);
  if (attachment.kind === "image") {
    return `![${attachment.name || "screenshot"}](${url})`;
  }
  return `[${attachment.name || "link"}](${url})`;
}

/**
 * The open comments as a Markdown brief: page by page, numbered like the pins on
 * the page, with replies, pictures and a link back to each thread. Pasted into
 * Slack, Linear or an email it still reads without the canvas.
 */
export function feedbackMarkdown({
  canvas,
  pages,
  comments,
  numbers,
  canvasUrl,
}: {
  canvas: CanvasRow;
  pages: PageRow[];
  comments: CommentRow[];
  numbers: Map<string, number>;
  canvasUrl: string;
}): string {
  const open = comments.filter((comment) => !comment.resolved_at);
  const out: string[] = [];
  let origin = "";
  try {
    origin = new URL(canvasUrl).origin;
  } catch {
    origin = "";
  }

  out.push(`# ${canvas.name} — open feedback`, "");
  const who = [canvas.client, canvas.source_url ? hostOf(canvas.source_url) : ""].filter(Boolean).join(" · ");
  out.push(
    `${open.length} open ${open.length === 1 ? "comment" : "comments"}${who ? ` · ${who}` : ""}`,
  );
  out.push(`Exported ${new Date().toLocaleString()}`, "");

  if (!open.length) {
    out.push("_Nothing open — every comment is resolved._", "");
  }

  for (const page of pages) {
    const items = open
      .filter((comment) => comment.page_id === page.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (!items.length) continue;

    const heading = page.title || hostOf(page.url) || "Page";
    out.push(`## ${heading}`);
    if (page.url) out.push(page.url);
    out.push("");

    for (const comment of items) {
      const number = numbers.get(comment.id) ?? 0;
      out.push(
        `### ${number}. ${comment.author_name} — ${anchorLabel(comment.anchor)}`,
        "",
        comment.body || "_(screenshot only)_",
        "",
      );
      if (comment.visibility === "team") out.push("_Team only_", "");
      for (const reply of comment.replies || []) {
        out.push(`> **${reply.author_name}:** ${reply.body.replace(/\n/g, " ")}`, "");
      }
      for (const attachment of comment.attachments || []) {
        out.push(`- ${attachmentLine(attachment, origin)}`);
      }
      if ((comment.attachments || []).length) out.push("");
      out.push(`[Open this thread](${canvasUrl}#c=${comment.id})`, "");
    }
  }

  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}
