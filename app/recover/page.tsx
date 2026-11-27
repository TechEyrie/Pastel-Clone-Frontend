"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, KeyRound } from "lucide-react";
import { api, copyToClipboard } from "@/lib/client";
import { toast } from "@/lib/toast";

export default function RecoverPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ recoveryCode: string }>("/api/auth/recover", {
        method: "POST",
        body: JSON.stringify({ code, password }),
      });
      setFresh(res.recoveryCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code did not work.");
    } finally {
      setBusy(false);
    }
  }

  if (fresh) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-mark">
            <KeyRound size={18} />
          </div>
          <h1>Password changed</h1>
          <p className="auth-sub">
            Every other device was signed out. Here is a fresh recovery code — the old one no longer
            works.
          </p>
          <div className="recovery-show">
            <code>{fresh}</code>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void copyToClipboard(fresh);
                toast("Recovery code copied", "success");
              }}
            >
              <Copy size={12} /> Copy
            </button>
          </div>
          <button type="button" className="btn btn-primary btn-block" onClick={() => router.replace("/login")}>
            Go to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <Link href="/" className="auth-brand">
          <span className="brand-mark">Eyrie</span>
        </Link>
        <h1>Reset your password</h1>
        <p className="auth-sub">
          There is no email service here — your recovery code is the key. It was shown once when you
          signed up.
        </p>
        <form onSubmit={submit} className="auth-form">
          <div className="field">
            <label htmlFor="recovery-code">Recovery code</label>
            <input
              id="recovery-code"
              className="input"
              value={code}
              placeholder="ABCDE-FGHJK-MNPQR-STUVW-XYZ23"
              spellCheck={false}
              autoComplete="off"
              required
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="new-password">New password</label>
            <input
              id="new-password"
              className="input"
              type="password"
              value={password}
              minLength={10}
              autoComplete="new-password"
              required
              onChange={(event) => setPassword(event.target.value)}
            />
            <span className="hint">At least 10 characters.</span>
          </div>
          {error && <div className="auth-error">{error}</div>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            Set new password
          </button>
        </form>
        <p className="auth-foot">
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
