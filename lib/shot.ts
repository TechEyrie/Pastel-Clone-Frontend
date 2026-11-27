import { apiUrl } from "./client";
import type { Anchor } from "./types";
import { anchorBox } from "./ui";

const MAX_WIDTH = 1200;

/**
 * Captures are served through `/api/img/<fileId>`, which redirects to the CDN.
 * A redirect target cannot be drawn onto a canvas (the CDN's CORS headers are
 * not ours to set), so the same endpoint can stream the bytes instead: that is
 * same-origin in development and allowlisted in production, so the crop never
 * taints the canvas.
 */
export function captureRawUrl(url: string): string | null {
  const match = /\/api\/img\/([A-Za-z0-9_-]{1,64})/.exec(url || "");
  if (!match) return null;
  return apiUrl(`/api/img/${match[1]}?raw=1`);
}

/**
 * The part of the captured page a comment is about, as a JPEG ready to upload.
 * Boxes, circles, arrows and markers are cropped with a little breathing room;
 * a dropped pin gets a fixed window around it. Returns null when the capture
 * cannot be read, in which case the comment still posts without the picture.
 */
export async function regionShot(imageUrl: string, anchor: Anchor): Promise<File | null> {
  if (typeof document === "undefined") return null;
  const source = captureRawUrl(imageUrl) || imageUrl;

  let bitmap: ImageBitmap;
  try {
    const res = await fetch(source, { mode: "cors" });
    if (!res.ok) return null;
    bitmap = await createImageBitmap(await res.blob());
  } catch {
    return null;
  }

  const pageW = bitmap.width;
  const pageH = bitmap.height;
  if (!pageW || !pageH) {
    bitmap.close();
    return null;
  }

  const box = anchorBox(anchor);
  const isPin = box.w * pageW < 12 && box.h * pageH < 12;
  const padX = isPin ? 210 : Math.max(12, box.w * pageW * 0.09);
  const padY = isPin ? 150 : Math.max(12, box.h * pageH * 0.09);

  const sx = Math.max(0, box.x * pageW - padX);
  const sy = Math.max(0, box.y * pageH - padY);
  const sw = Math.min(pageW - sx, box.w * pageW + padX * 2);
  const sh = Math.min(pageH - sy, box.h * pageH + padY * 2);
  if (sw < 8 || sh < 8) {
    bitmap.close();
    return null;
  }

  const scale = Math.min(1, MAX_WIDTH / sw);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return null;
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!blob) return null;
  return new File([blob], "region.jpg", { type: "image/jpeg" });
}
