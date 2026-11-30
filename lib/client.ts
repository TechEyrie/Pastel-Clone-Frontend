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
 * The API lives on Render, but the browser never talks to it directly: every
 * call goes to this app's own origin, where app/api/[...path]/route.ts proxies
 * it. A NEXT_PUBLIC_* base would be baked into the client bundle and turn the
 * session cookie cross-site, which browsers drop — a sign-in then looks
 * successful and immediately bounces back to /login. The API origin is
 * server-side only (API_PROXY_TARGET); see DEPLOYMENT.md.
 */
export function apiUrl(path: string): string {
  return path;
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
