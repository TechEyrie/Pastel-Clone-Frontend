"use client";

import { apiUrl } from "./client";

/**
 * Uploads are raw bytes, not base64 JSON: a 3 MB screenshot is 4 MB of base64,
 * and Vercel's proxy accepts 4.5 MB per request. Shrinking first keeps normal
 * captures far below that, and the guard gives a clear message instead of a 413.
 */
const MAX_EDGE = 2600;
const MAX_BYTES = 4 * 1024 * 1024;
const SKIP_BELOW = 1.5 * 1024 * 1024;

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  if (file.size <= SKIP_BELOW) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.85, 0.72, 0.6]) {
    const blob = await toBlob(canvas, quality);
    if (blob && blob.size <= MAX_BYTES) {
      return new File([blob], "capture.jpg", { type: "image/jpeg" });
    }
  }
  return file;
}

export async function uploadCapture(
  file: File,
  options: { canvasId?: string; token?: string } = {},
): Promise<{ imageUrl: string }> {
  const shrunk = await shrinkImage(file);
  if (shrunk.size > MAX_BYTES) {
    throw new Error(
      "That image is still larger than 4 MB. Crop it, or paste a page link and let us capture it.",
    );
  }

  const params = new URLSearchParams();
  if (options.canvasId) params.set("canvasId", options.canvasId);
  if (options.token) params.set("token", options.token);
  const query = params.toString();

  const res = await fetch(apiUrl(`/api/capture${query ? `?${query}` : ""}`), {
    method: "POST",
    credentials: "include",
    headers: { "content-type": shrunk.type || "image/jpeg" },
    body: shrunk,
  });

  const text = await res.text();
  let json: { imageUrl?: string; error?: string } | null = null;
  try {
    json = text ? (JSON.parse(text) as { imageUrl?: string; error?: string }) : null;
  } catch {
    json = null;
  }
  if (!res.ok || !json?.imageUrl) {
    throw new Error(json?.error || `The image could not be uploaded (${res.status}).`);
  }
  return { imageUrl: json.imageUrl };
}
