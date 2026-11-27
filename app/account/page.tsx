"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, KeyRound, Laptop, LogOut, ShieldCheck } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { Toaster } from "@/components/Toaster";
import { api, copyToClipboard } from "@/lib/client";
import { relativeTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";

type SessionRow = {
  id: string;
  created_at: string;
  last_seen_at: string;
  user_agent: string | null;
  ip: string | null;
  current: boolean;
};

export default function AccountPage() {
  const router = useRouter();
  const { session, loading, reload } = useSession();
  const [name, setName] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [recovery, setRecovery] = useState("");
  const [minting, setMinting] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteWord, setDeleteWord] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!loading && !session?.user) router.replace("/login?next=/account");
  }, [loading, session, router]);

  useEffect(() => {
    if (session?.user) setName(session.user.name);
  }, [session?.user]);

  const loadSessions = useCallback(async () => {
    try {
      const res = await api<{ sessions: SessionRow[] }>("/api/auth/sessions");
      setSessions(res.sessions);
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    if (session?.user) void loadSessions();
  }, [session?.user, loadSessions]);

  if (loading || !session?.user) {
    return (
      <div className="auth-shell">
        <span className="spinner" />
      </div>
    );
  }

  const user = session.user;

  async function saveName() {
    setSavingName(true);
    try {
      await api("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      await reload();
      toast("Name updated", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save.", "error");
    } finally {
      setSavingName(false);
    }
  }

  async function savePassword() {
    setSavingPassword(true);
    try {
      await api("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ current, next }),
      });
      setCurrent("");
      setNext("");
      await loadSessions();
      toast("Password changed — other devices were signed out", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not change the password.", "error");
    } finally {
      setSavingPassword(false);
    }
  }

  async function mintRecovery() {
    setMinting(true);
    try {
      const res = await api<{ formatted: string }>("/api/auth/recovery-code", { method: "POST" });
      setRecovery(res.formatted);
      await api("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ recoverySaved: false }),
      });
      await reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not create a code.", "error");
    } finally {
      setMinting(false);
    }
  }

  async function revoke(id: string) {
    try {
      await api(`/api/auth/sessions/${id}`, { method: "DELETE" });
      await loadSessions();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not sign that device out.", "error");
    }
  }

  async function signOutEverywhere() {
    try {
      await api("/api/auth/logout-all", { method: "POST" });
    } finally {
      router.replace("/login");
    }
  }

  async function deleteAccount() {
    if (deleteWord !== "DELETE") {
      toast("Type DELETE to confirm.", "error");
      return;
    }
    setDeleting(true);
    try {
      await api("/api/auth/account", {
        method: "DELETE",
        body: JSON.stringify({ password: deletePassword }),
      });
      router.replace("/signup");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete the account.", "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="shell">
      <AppHeader user={user} orgs={session.orgs} activeOrgId={session.activeOrgId} unread={session.unread} />
      <main className="page account-page">
        <div className="page-head">
          <div>
            <h1>Your account</h1>
            <p className="muted">{user.email}</p>
          </div>
        </div>

        <div className="account-grid">
          <section className="card">
            <h2>Profile</h2>
            <p className="muted tiny">This name appears on every comment you leave.</p>
            <div className="field">
              <label htmlFor="account-name">Name</label>
              <input
                id="account-name"
                className="input"
                value={name}
                maxLength={60}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void saveName()}
              disabled={savingName || name.trim().length < 2}
            >
              {savingName ? <span className="spinner" /> : null}
              Save name
            </button>
          </section>

          <section className="card">
            <h2>Password</h2>
            <p className="muted tiny">Changing it signs every other device out.</p>
            <div className="field">
              <label htmlFor="current-password">Current password</label>
              <input
                id="current-password"
                className="input"
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="next-password">New password</label>
              <input
                id="next-password"
                className="input"
                type="password"
                autoComplete="new-password"
                value={next}
                minLength={10}
                onChange={(event) => setNext(event.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void savePassword()}
              disabled={savingPassword || !current || next.length < 10}
            >
              {savingPassword ? <span className="spinner" /> : null}
              Change password
            </button>
          </section>

          <section className="card">
            <h2>
              <ShieldCheck size={16} /> Recovery code
            </h2>
            <p className="muted tiny">
              Without email there is no reset link, so this code is the only way back in. Store it
              outside this browser.
            </p>
            {!session.recoverySaved && !recovery && (
              <div className="banner banner-warn" style={{ margin: "0 0 12px" }}>
                You have not confirmed saving a code yet.
              </div>
            )}
            {recovery ? (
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
            ) : null}
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={() => void mintRecovery()} disabled={minting}>
                {minting ? <span className="spinner" /> : <KeyRound size={13} />}
                {recovery ? "Replace with another" : "Create a recovery code"}
              </button>
              {recovery && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    await api("/api/auth/profile", {
                      method: "PATCH",
                      body: JSON.stringify({ recoverySaved: true }),
                    });
                    await reload();
                    toast("Saved", "success");
                  }}
                >
                  I saved it
                </button>
              )}
            </div>
          </section>

          <section className="card">
            <h2>
              <Laptop size={16} /> Signed-in devices
            </h2>
            <div className="session-list">
              {sessions.map((row) => (
                <div className="session-row" key={row.id}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <strong className="truncate">
                      {row.current ? "This device" : row.user_agent?.includes("Mobile") ? "Phone" : "Computer"}
                    </strong>
                    <span className="tiny muted truncate">
                      {row.user_agent || "Unknown browser"} · {relativeTime(row.last_seen_at)}
                    </span>
                  </div>
                  {!row.current && (
                    <button type="button" className="btn btn-sm" onClick={() => void revoke(row.id)}>
                      Sign out
                    </button>
                  )}
                </div>
              ))}
              {sessions.length === 0 && <p className="muted tiny">No other devices.</p>}
            </div>
            <button type="button" className="btn" onClick={() => void signOutEverywhere()}>
              <LogOut size={13} /> Sign out everywhere
            </button>
          </section>

          <section className="card card-danger">
            <h2>Delete account</h2>
            <p className="muted tiny">
              Your comments stay on the cards with the name “Deleted user”. Cards you own are
              deleted. A workspace with other people must be handed over first.
            </p>
            <div className="field">
              <label htmlFor="delete-password">Password</label>
              <input
                id="delete-password"
                className="input"
                type="password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="delete-word">Type DELETE</label>
              <input
                id="delete-word"
                className="input"
                value={deleteWord}
                onChange={(event) => setDeleteWord(event.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => void deleteAccount()}
              disabled={deleting || !deletePassword || deleteWord !== "DELETE"}
            >
              {deleting ? <span className="spinner" /> : null}
              Delete my account
            </button>
          </section>
        </div>
      </main>
      <Toaster />
    </div>
  );
}
