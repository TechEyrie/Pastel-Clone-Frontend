"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, Users } from "lucide-react";
import { api } from "@/lib/client";
import { loadSession, useSession } from "@/lib/session";
import { toast } from "@/lib/toast";

type Preview = {
  valid: boolean;
  reason?: string;
  kind?: "org" | "canvas";
  role?: string;
  org_name?: string;
  canvas_name?: string | null;
  invited_by?: string;
  expires_at?: string;
  email_locked?: boolean;
};

const ROLE_WORDS: Record<string, string> = {
  admin: "an admin",
  member: "a member",
  viewer: "a viewer",
  editor: "an editor",
  commenter: "a commenter",
};

export default function JoinPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { session, loading } = useSession();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPreview(await api<Preview>(`/api/invites/${encodeURIComponent(params.token)}`));
    } catch (error) {
      setPreview({ valid: false, reason: error instanceof Error ? error.message : "Unknown invite." });
    }
  }, [params.token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function accept() {
    setBusy(true);
    try {
      const res = await api<{ canvasId: string | null }>(
        `/api/invites/${encodeURIComponent(params.token)}/accept`,
        { method: "POST" },
      );
      // The session is cached for the page load, and a client-side navigation
      // keeps it: refresh it so the new workspace is in the switcher at once.
      await loadSession(true);
      toast("Invitation accepted", "success");
      router.replace(res.canvasId ? `/c/${res.canvasId}` : "/");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not accept.", "error");
      setBusy(false);
    }
  }

  if (!preview || loading) {
    return (
      <div className="auth-shell">
        <span className="spinner" />
      </div>
    );
  }

  if (!preview.valid) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-mark">
            <Users size={18} />
          </div>
          <h1>This invitation is not usable</h1>
          <p className="auth-sub">{preview.reason || "Ask for a fresh link."}</p>
          <Link href="/" className="btn btn-block">
            Go to Eyrie
          </Link>
        </div>
      </div>
    );
  }

  const next = `/join/${params.token}`;
  const target = preview.kind === "canvas" ? preview.canvas_name : preview.org_name;

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-mark">
          <Users size={18} />
        </div>
        <h1>Join {target}</h1>
        <p className="auth-sub">
          <strong>{preview.invited_by}</strong> invited you to {preview.kind === "canvas" ? "this card" : "the workspace"}{" "}
          as {ROLE_WORDS[preview.role || ""] || preview.role}.
          {preview.kind === "canvas" && preview.org_name ? ` It lives in ${preview.org_name}.` : ""}
        </p>
        {preview.email_locked && (
          <p className="hint">This link only works for the email address it was sent to.</p>
        )}

        {session?.user ? (
          <>
            <p className="join-who">
              Signed in as <strong>{session.user.email}</strong>
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={() => void accept()} disabled={busy}>
              {busy ? <span className="spinner" /> : <ArrowRight size={14} />}
              Accept invitation
            </button>
          </>
        ) : (
          <div className="join-actions">
            <Link href={`/login?next=${encodeURIComponent(next)}`} className="btn btn-primary btn-block">
              Sign in to accept
            </Link>
            <Link href={`/signup?next=${encodeURIComponent(next)}`} className="btn btn-block">
              Create an account
            </Link>
          </div>
        )}

        <p className="auth-foot">You can leave at any time from the workspace settings.</p>
      </div>
    </div>
  );
}
