"use client";

import { useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { LOCAL_ENV, RENDER_ENV, VERCEL_ENV } from "@/lib/setup-copy";
import { copyToClipboard } from "@/lib/client";
import { toast } from "@/lib/toast";

export type Health = {
  configured: boolean;
  database: string;
  store: "imagekit" | "none";
  schemaReady: boolean;
  storageReady: boolean;
  schemaError: string | null;
  storageError: string | null;
  missing: string[];
};

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        await copyToClipboard(value);
        setDone(true);
        toast(`${label} copied`, "success");
        window.setTimeout(() => setDone(false), 1600);
      }}
    >
      {done ? <Check size={13} /> : <Copy size={13} />}
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export function SetupPanel({
  health,
  onRecheck,
  checking,
}: {
  health: Health;
  onRecheck: () => void;
  checking?: boolean;
}) {
  const storageKeys = health.missing.filter((key) => key.startsWith("IMAGEKIT"));
  const rows = [
    {
      label: "1 · MongoDB URI in backend/.env",
      ok: health.configured,
      detail: health.configured ? "Found" : "Missing MONGODB_URI",
    },
    {
      label: `2 · Database “${health.database}” reachable`,
      ok: health.schemaReady,
      detail: health.schemaReady
        ? "Ping answered, indexes ready"
        : health.schemaError || "Check the connection string and Atlas network access",
    },
    {
      label: "3 · ImageKit capture storage",
      ok: health.storageReady,
      detail: health.storageReady
        ? "Private key accepted"
        : health.storageError || `Missing ${storageKeys.join(" and ") || "ImageKit keys"}`,
    },
  ];

  return (
    <div className="setup">
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="pill pill-warn">
          <span className="badge-dot" />
          Setup needed
        </span>
      </div>
      <h1>Connect MongoDB &amp; ImageKit</h1>
      <p className="setup-lede">
        Canvases and comments live in your own MongoDB Atlas database; page captures are uploaded to
        ImageKit and served from its CDN. The API (Express, with the Chromium capture engine) runs on
        Render and the Next.js frontend on Vercel. All three have a free tier.
      </p>

      <div style={{ display: "grid", gap: 8, marginBottom: 22 }}>
        {rows.map((row) => (
          <div className="check-row" key={row.label}>
            <span className={`status-dot ${row.ok ? "ok" : "bad"}`} />
            <strong style={{ fontWeight: 600 }}>{row.label}</strong>
            <span className="muted grow truncate">{row.detail}</span>
          </div>
        ))}
        <div>
          <button type="button" className="btn btn-sm" onClick={onRecheck} disabled={checking}>
            {checking ? <span className="spinner" /> : <RefreshCw size={13} />}
            Re-check connection
          </button>
        </div>
      </div>

      <div className="setup-step">
        <span className="step-num">1</span>
        <div className="step-body">
          <h2>
            Add <code className="mono">MONGODB_URI</code> to <code className="mono">backend/.env</code>
          </h2>
          <p>
            In Atlas open your cluster → <strong>Connect</strong> → <strong>Drivers</strong> and copy
            the <code className="mono">mongodb+srv://</code> string, swapping in your database user’s
            password. Put the database name in the path —{" "}
            <code className="mono">/eyrie</code> — and the API connects straight to it. Set{" "}
            <code className="mono">MONGODB_DB</code> only to override that name. Under{" "}
            <strong>Network Access</strong> allow <code className="mono">0.0.0.0/0</code>: Render’s IPs
            are not fixed. Collections and indexes are created on first use.
          </p>
          <div className="code-block">
            <div className="code-head">
              <span>backend/.env</span>
              <CopyButton value={LOCAL_ENV} label="Env values" />
            </div>
            <pre>{LOCAL_ENV}</pre>
          </div>
        </div>
      </div>

      <div className="setup-step">
        <span className="step-num">2</span>
        <div className="step-body">
          <h2>Add your ImageKit keys</h2>
          <p>
            In the ImageKit dashboard open <strong>Developer options → API keys</strong> and copy the
            URL endpoint, the public key and the private key. Captures are uploaded by this API, so the
            private key stays on the server and never reaches the browser.{" "}
            <code className="mono">IMAGEKIT_FOLDER</code> is created on the first upload; every canvas
            screenshot is stored under it, and deleting a canvas deletes its files again.
          </p>
        </div>
      </div>

      <div className="setup-step">
        <span className="step-num">3</span>
        <div className="step-body">
          <h2>Run both processes</h2>
          <p>
            The repo holds two independent packages, each with its own{" "}
            <code className="mono">node_modules</code>. Run{" "}
            <code className="mono">bun install</code> in <code className="mono">frontend/</code> and in{" "}
            <code className="mono">backend/</code> once, then start both from the repo root with{" "}
            <code className="mono">bun scripts/dev-all.ts</code>: Next on{" "}
            <code className="mono">:3000</code>, Express on <code className="mono">:4001</code>, and Next
            proxies <code className="mono">/api/*</code> to it. Prefer two terminals?{" "}
            <code className="mono">cd backend &amp;&amp; bun run dev</code> and{" "}
            <code className="mono">cd frontend &amp;&amp; bun run dev</code>.
          </p>
        </div>
      </div>

      <div className="setup-step">
        <span className="step-num">4</span>
        <div className="step-body">
          <h2>When you deploy</h2>
          <p>
            Express goes to Render as a web service with root directory{" "}
            <code className="mono">backend</code> (build{" "}
            <code className="mono">bun install &amp;&amp; bun x puppeteer browsers install chrome</code>,
            start <code className="mono">bun server/index.ts</code>). Health check path:{" "}
            <code className="mono">/api/health</code>.{" "}
            <code className="mono">PUBLIC_API_ORIGIN</code> is what turns stored capture paths into
            absolute URLs for the Vercel browser; without it images would resolve against Vercel.
          </p>
          <div className="code-block">
            <div className="code-head">
              <span>Render → Environment</span>
              <CopyButton value={RENDER_ENV} label="Render env" />
            </div>
            <pre>{RENDER_ENV}</pre>
          </div>
          <p style={{ marginTop: 12 }}>
            Next goes to Vercel with one server-side variable. The browser never sees it: this app
            proxies <code className="mono">/api/*</code> to Render from its own origin, which is what
            keeps the sign-in cookie first-party. Do not add a{" "}
            <code className="mono">NEXT_PUBLIC_API_URL</code> — that would send the browser straight
            to Render and sign-in would bounce back to the login page.
          </p>
          <div className="code-block">
            <div className="code-head">
              <span>Vercel → Environment</span>
              <CopyButton value={VERCEL_ENV} label="Vercel env" />
            </div>
            <pre>{VERCEL_ENV}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}
