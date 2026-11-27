"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Copy, KeyRound } from "lucide-react";
import { api, copyToClipboard } from "@/lib/client";
import { forgetLegacyIdentity, legacyOwnerKey } from "@/lib/identity";
import { loadSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { OrgSummary, PublicUser } from "@/lib/types";

type Mode = "login" | "signup";

function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [next, setNext] = useState("/");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recovery, setRecovery] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(window.location.search).get("next")));
    void loadSession(true).then((session) => {
      if (session.user) {
        router.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
        return;
      }
      setReady(true);
    });
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (mode === "signup") {
        const legacy = legacyOwnerKey();
        const res = await api<{ recoveryCode: string; claimed: number }>("/api/auth/signup", {
          method: "POST",
          body: JSON.stringify({ name, email, password, legacyOwnerKey: legacy || undefined }),
        });
        if (legacy) forgetLegacyIdentity();
        if (res.claimed > 0) toast(`${res.claimed} card(s) moved into your workspace`, "success");
        setRecovery(res.recoveryCode);
        await loadSession(true);
        return;
      }
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      await loadSession(true);
      router.replace(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  if (recovery) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-mark">
            <KeyRound size={18} />
          </div>
          <h1>Save this recovery code</h1>
          <p className="auth-sub">
            It is the only way back into your account without an email. It is shown once — write it
            down now.
          </p>
          <div className="recovery-show">
            <code>{recovery}</code>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void copyToClipboard(recovery);
                toast("Recovery code copied", "success");
              }}
            >
              <Copy size={12} /> Copy
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={async () => {
              try {
                await api("/api/auth/profile", {
                  method: "PATCH",
                  body: JSON.stringify({ recoverySaved: true }),
                });
              } catch {
                /* not worth blocking the account over */
              }
              router.replace(next);
            }}
          >
            I saved it — continue <ArrowRight size={14} />
          </button>
          <p className="auth-foot">
            You can generate a new code any time from your account page.
          </p>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="auth-shell">
        <span className="spinner" />
      </div>
    );
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <Link href="/" className="auth-brand">
          <span className="brand-mark">Eyrie</span>
        </Link>
        <h1>{mode === "login" ? "Sign in" : "Create your account"}</h1>
        <p className="auth-sub">
          {mode === "login"
            ? "Your cards, workspaces and people are on the server — any device works."
            : "One account for your workspace. Clients can still review from a link without one."}
        </p>

        <form onSubmit={submit} className="auth-form">
          {mode === "signup" && (
            <div className="field">
              <label htmlFor="auth-name">Your name</label>
              <input
                id="auth-name"
                className="input"
                value={name}
                autoComplete="name"
                maxLength={60}
                required
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              value={email}
              autoComplete="email"
              required
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              className="input"
              type="password"
              value={password}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "signup" ? 10 : undefined}
              required
              onChange={(event) => setPassword(event.target.value)}
            />
            {mode === "signup" && <span className="hint">At least 10 characters.</span>}
          </div>

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            {mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="auth-foot">
          {mode === "login" ? (
            <>
              No account yet?{" "}
              <Link href={`/signup${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>
                Create one
              </Link>
              {" · "}
              <Link href="/recover">Forgot password</Link>
            </>
          ) : (
            <>
              Already have one?{" "}
              <Link href={`/login${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>
                Sign in
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
