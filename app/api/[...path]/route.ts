import type { NextRequest } from "next/server";

/**
 * The browser only ever talks to this Next app: `/api/*` is proxied to the
 * Express API on Render. That keeps the httpOnly session cookie first-party
 * (Safari and Firefox block, Chrome partitions, cross-site cookies) and removes
 * CORS and image-tainting from the browser path entirely.
 *
 * The one thing that cannot live here is the live stream: a serverless function
 * has a maximum duration. It connects to the API directly with a 60-second
 * single-use ticket, issued by `POST /api/canvas/:id/stream-ticket`.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Accepts `host:port` as well as a full origin, so either env form works. */
function targetBase(raw: string): string {
  const value = raw.trim().replace(/\/+$/, "");
  if (!value) return "http://127.0.0.1:4001";
  return /^https?:\/\//i.test(value) ? value : `http://${value}`;
}

const TARGET = targetBase(
  process.env.API_PROXY_TARGET || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4001",
);

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-length",
  "content-encoding",
  "host",
]);

const FORWARD = [
  "content-type",
  "accept",
  "authorization",
  "cookie",
  "user-agent",
  "last-event-id",
  "range",
  "if-none-match",
];

export async function GET(req: NextRequest, ctx: RouteContext): Promise<Response> {
  return proxy(req, ctx);
}
export async function HEAD(req: NextRequest, ctx: RouteContext): Promise<Response> {
  return proxy(req, ctx);
}
export async function POST(req: NextRequest, ctx: RouteContext): Promise<Response> {
  return proxy(req, ctx);
}
export async function PUT(req: NextRequest, ctx: RouteContext): Promise<Response> {
  return proxy(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: RouteContext): Promise<Response> {
  return proxy(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: RouteContext): Promise<Response> {
  return proxy(req, ctx);
}
export async function OPTIONS(req: NextRequest, ctx: RouteContext): Promise<Response> {
  return proxy(req, ctx);
}

type RouteContext = { params: Promise<{ path: string[] }> };

async function proxy(req: NextRequest, ctx: RouteContext): Promise<Response> {
  const { path } = await ctx.params;
  const target = new URL(`${TARGET}/api/${(path || []).map(encodeURIComponent).join("/")}`);
  req.nextUrl.searchParams.forEach((value, key) => target.searchParams.set(key, value));

  const headers = new Headers();
  for (const name of FORWARD) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("x-forwarded-host", req.headers.get("host") || "");
  headers.set("x-forwarded-proto", req.nextUrl.protocol.replace(":", ""));

  const init: RequestInit & { duplex?: "half" } = {
    method: req.method,
    headers,
    redirect: "manual",
    cache: "no-store",
  };
  if (req.method !== "GET" && req.method !== "HEAD" && req.body) {
    // Stream the upload; never buffer a capture in the function's memory.
    init.body = req.body;
    init.duplex = "half";
  }

  let upstream: globalThis.Response;
  try {
    upstream = await fetch(target, init);
  } catch {
    return Response.json(
      {
        error: "The review server could not be reached. It may be waking up — try again in a moment.",
        code: "proxy_failed",
      },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }

  const out = new Headers();
  upstream.headers.forEach((value, key) => {
    if (HOP_BY_HOP.has(key) || key === "set-cookie") return;
    out.append(key, value);
  });

  const secure = req.nextUrl.protocol === "https:";
  for (const cookie of readSetCookies(upstream.headers)) {
    out.append("set-cookie", normalizeCookie(cookie, secure));
  }
  out.set("cache-control", upstream.headers.get("cache-control") || "no-store");

  return new Response(upstream.body, { status: upstream.status, headers: out });
}

function readSetCookies(headers: Headers): string[] {
  const withHelper = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withHelper.getSetCookie === "function") return withHelper.getSetCookie();
  const raw = headers.get("set-cookie");
  return raw ? [raw] : [];
}

/**
 * The API sets a host-only cookie for its own domain. Relayed verbatim it would
 * be scoped to onrender.com, so the domain is dropped and Path/Secure are made
 * explicit for the Vercel origin.
 */
function normalizeCookie(cookie: string, secure: boolean): string {
  const parts = cookie
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/^domain=/i.test(part));
  if (!parts.some((part) => /^path=/i.test(part))) parts.push("Path=/");
  if (secure && !parts.some((part) => /^secure$/i.test(part))) parts.push("Secure");
  return parts.join("; ");
}
