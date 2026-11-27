import { browserName } from "./format";

export type ApiFailure = { engine: string; message: string };

export class ApiError extends Error {
  status: number;
  code?: string;
  failures?: ApiFailure[];
  constructor(message: string, status: number, code?: string, failures?: ApiFailure[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.failures = failures;
  }
}

/**
 * The UI is deployed on Vercel and the API on Render, so every request is
 * prefixed with NEXT_PUBLIC_API_URL. Left empty in development, where Next
 * rewrites /api/* to the local Express process.
 */
const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");

export function apiUrl(path: string): string {
  if (!API_BASE || !path.startsWith("/")) return path;
  return `${API_BASE}${path}`;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    ...init,
    // The session is an httpOnly cookie: every call carries it, and the API is
    // reached through this site's own /api so it stays first-party.
    credentials: "include",
    cache: "no-store",
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
  });

  const raw = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    throw new ApiError(
      (json?.error as string) || `Request failed (${res.status})`,
      res.status,
      json?.code as string | undefined,
      json?.failures as ApiFailure[] | undefined,
    );
  }
  return json as T;
}

export function viewerMeta() {
  if (typeof window === "undefined") {
    return { viewport: "", browser: "", url: "" };
  }
  return {
    viewport: `${window.innerWidth}×${window.innerHeight}`,
    browser: browserName(navigator.userAgent),
    url: window.location.href,
  };
}

export function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
      resolve();
    } catch (error) {
      reject(error);
    }
  });
}
