"use client";

import { apiUrl } from "./client";
import type { Anchor, CommentRow, PageRow, Severity } from "./types";
import { anchorBox, severityOf } from "./ui";

/**
 * The review sheet: the page capture with its numbered marks burned in, and the
 * numbered list underneath. Drawn on a canvas from bytes fetched through the
 * same-origin proxy, so it never taints and never depends on CDN CORS.
 */
const SEVERITY_COLOR: Record<Severity, string> = {
  blocker: "#d92d20",
  fix: "#d97706",
  nit: "#5b6472",
};

const MAX_WIDTH = 2000;
const MAX_IMAGE_HEIGHT = 3600;
const LIST_ROW_GAP = 10;
const PAD = 32;

function rawUrl(imageUrl: string): string {
  const match = /\/api\/img\/([A-Za-z0-9_-]{1,64})/.exec(imageUrl || "");
  return apiUrl(match ? `/api/img/${match[1]}?raw=1` : imageUrl);
}

async function loadBitmap(imageUrl: string): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(rawUrl(imageUrl), { credentials: "include" });
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = next;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMarks(
  ctx: CanvasRenderingContext2D,
  comments: CommentRow[],
  numbers: Map<string, number>,
  width: number,
  height: number,
): void {
  const aspect = width / height;
  for (const comment of comments) {
    const anchor = comment.anchor;
    const number = numbers.get(comment.id) || 0;
    const color = comment.resolved_at ? "#9aa1b0" : SEVERITY_COLOR[severityOf(comment)];
    ctx.strokeStyle = color;
    ctx.fillStyle = `${color}22`;
    ctx.lineWidth = 3;

    if (anchor.kind === "region" || anchor.kind === "ellipse") {
      const x = anchor.x * width;
      const y = anchor.y * height;
      const w = anchor.w * width;
      const h = anchor.h * height;
      ctx.beginPath();
      if (anchor.kind === "ellipse") ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      else ctx.rect(x, y, w, h);
      ctx.fill();
      ctx.stroke();
    } else if (anchor.kind === "line" || anchor.kind === "arrow") {
      ctx.beginPath();
      ctx.moveTo(anchor.x * width, anchor.y * height);
      ctx.lineTo(anchor.x2 * width, anchor.y2 * height);
      ctx.stroke();
      if (anchor.kind === "arrow") {
        const dx = (anchor.x2 - anchor.x) * width;
        const dy = (anchor.y2 - anchor.y) * height;
        const angle = Math.atan2(dy, dx);
        const size = 14;
        ctx.beginPath();
        ctx.moveTo(anchor.x2 * width, anchor.y2 * height);
        ctx.lineTo(
          anchor.x2 * width - Math.cos(angle - 0.4) * size,
          anchor.y2 * height - Math.sin(angle - 0.4) * size,
        );
        ctx.lineTo(
          anchor.x2 * width - Math.cos(angle + 0.4) * size,
          anchor.y2 * height - Math.sin(angle + 0.4) * size,
        );
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      }
    } else if (anchor.kind === "path") {
      ctx.beginPath();
      anchor.points.forEach(([px, py], index) => {
        if (index === 0) ctx.moveTo(px * width, py * height);
        else ctx.lineTo(px * width, py * height);
      });
      ctx.stroke();
    }

    const box = anchorBox(anchor);
    const px = Math.min(width - 16, Math.max(16, box.x * width));
    const py = Math.min(height - 16, Math.max(16, box.y * height));
    ctx.beginPath();
    ctx.arc(px, py, 15, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 14px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(number), px, py + 0.5);
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }
  void aspect;
}

export async function buildSheet(options: {
  page: PageRow;
  comments: CommentRow[];
  numbers: Map<string, number>;
  title: string;
  client?: string | null;
}): Promise<Blob | null> {
  const { page, comments, numbers, title, client } = options;
  if (!page.image_url) return null;
  const bitmap = await loadBitmap(page.image_url);
  if (!bitmap) return null;

  const scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_IMAGE_HEIGHT / bitmap.height);
  const imageW = Math.round(bitmap.width * scale);
  const imageH = Math.round(bitmap.height * scale);

  // Measure the list first so the sheet can be one exact canvas.
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) {
    bitmap.close();
    return null;
  }
  const listWidth = imageW - PAD * 2;
  const entries = comments.map((comment) => {
    probe.font = "13px ui-sans-serif, system-ui, sans-serif";
    const bodyLines = wrap(probe, comment.body || "(screenshot only)", listWidth - 42, 6);
    return { comment, bodyLines };
  });

  const headerH = 92;
  const rowHeight = 26;
  const listH =
    entries.reduce((sum, entry) => sum + rowHeight + entry.bodyLines.length * 19 + LIST_ROW_GAP, 0) + 24;
  const width = imageW + PAD * 2;
  const height = headerH + imageH + 34 + listH + PAD;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.min(16000, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return null;
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#14161c";
  ctx.font = "600 24px ui-serif, Georgia, serif";
  ctx.fillText(title.slice(0, 90), PAD, 40);
  ctx.fillStyle = "#747c8e";
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  const meta = [client || "", page.title || page.url || "Page", new Date().toLocaleString()]
    .filter(Boolean)
    .join("  ·  ");
  ctx.fillText(meta.slice(0, 150), PAD, 62);
  ctx.fillText(
    `${comments.filter((comment) => !comment.resolved_at).length} open · ${comments.length} marked`,
    PAD,
    80,
  );

  const imageTop = headerH;
  ctx.drawImage(bitmap, PAD, imageTop, imageW, imageH);
  bitmap.close();
  drawMarks(ctx, comments, numbers, imageW, imageH);
  ctx.save();
  ctx.translate(PAD, imageTop);
  // Marks were drawn in page space; translating here would double it, so undo.
  ctx.restore();

  ctx.strokeStyle = "#e6e6e1";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, imageTop + imageH + 16);
  ctx.lineTo(width - PAD, imageTop + imageH + 16);
  ctx.stroke();

  let y = imageTop + imageH + 44;
  for (const entry of entries) {
    const { comment, bodyLines } = entry;
    const number = numbers.get(comment.id) || 0;
    const color = comment.resolved_at ? "#9aa1b0" : SEVERITY_COLOR[severityOf(comment)];

    ctx.beginPath();
    ctx.arc(PAD + 12, y - 6, 11, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(number), PAD + 12, y - 2);
    ctx.textAlign = "start";

    ctx.fillStyle = "#14161c";
    ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
    const heading = `${comment.author_name} · ${severityOf(comment)}${comment.resolved_at ? " · resolved" : ""}${comment.recheck_at && !comment.resolved_at ? " · ready to check" : ""}`;
    ctx.fillText(heading.slice(0, 110), PAD + 32, y);

    y += 19;
    ctx.fillStyle = "#3a4051";
    ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
    for (const line of bodyLines) {
      ctx.fillText(line, PAD + 32, y);
      y += 19;
    }
    y += LIST_ROW_GAP;
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  canvas.width = 1;
  canvas.height = 1;
  return blob;
}

export async function exportSheets(options: {
  canvasName: string;
  client?: string | null;
  pages: PageRow[];
  comments: CommentRow[];
  numbers: Map<string, number>;
}): Promise<number> {
  let made = 0;
  for (const page of options.pages) {
    const pageComments = options.comments.filter((comment) => comment.page_id === page.id);
    if (!pageComments.length) continue;
    const blob = await buildSheet({
      page,
      comments: pageComments,
      numbers: options.numbers,
      title: `${options.canvasName} — ${page.title || "Page"}`,
      client: options.client,
    });
    if (!blob) continue;
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safe = (page.title || "page").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    link.href = href;
    link.download = `${options.canvasName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "review"}-${safe || made + 1}.png`;
    link.click();
    URL.revokeObjectURL(href);
    made += 1;
  }
  return made;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Print / Save as PDF through the browser's own dialog, no dependency. */
export async function printSheets(options: {
  canvasName: string;
  client?: string | null;
  pages: PageRow[];
  comments: CommentRow[];
  numbers: Map<string, number>;
}): Promise<number> {
  const sheets: string[] = [];
  for (const page of options.pages) {
    const pageComments = options.comments.filter((comment) => comment.page_id === page.id);
    if (!pageComments.length) continue;
    const blob = await buildSheet({
      page,
      comments: pageComments,
      numbers: options.numbers,
      title: `${options.canvasName} — ${page.title || "Page"}`,
      client: options.client,
    });
    if (!blob) continue;
    sheets.push(
      await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.readAsDataURL(blob);
      }),
    );
  }
  if (!sheets.length) return 0;

  const win = window.open("", "_blank", "width=900,height=1100");
  if (!win) return 0;
  win.document.write(
    `<!doctype html><html><head><title>${escapeHtml(options.canvasName)} — review</title>` +
      `<style>@page{margin:14mm}body{margin:0;font-family:ui-sans-serif,system-ui,sans-serif}` +
      `img{width:100%;display:block;page-break-after:always;page-break-inside:avoid}` +
      `h1{font-size:16px;margin:0 0 8px}</style></head><body>` +
      `<h1>${escapeHtml(options.canvasName)}${options.client ? ` · ${escapeHtml(options.client)}` : ""}</h1>` +
      sheets.map((src) => `<img src="${src}" alt="">`).join("") +
      `</body></html>`,
  );
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    try {
      win.print();
    } catch {
      /* the user can print from the opened tab */
    }
  }, 350);
  return sheets.length;
}
