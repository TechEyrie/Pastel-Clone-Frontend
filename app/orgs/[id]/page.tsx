"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Copy, Link2, Trash2, UserPlus } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { Toaster } from "@/components/Toaster";
import { api, copyToClipboard } from "@/lib/client";
import { initials, relativeTime, tintFor } from "@/lib/format";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { InviteSummary, OrgRole } from "@/lib/types";

type Member = {
  user_id: string;
  name: string;
  email: string;
  role: OrgRole;
  created_at: string;
};

const ASSIGNABLE: OrgRole[] = ["admin", "member", "viewer"];

export default function OrgSettingsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { session, loading, reload } = useSession();
  const [name, setName] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<InviteSummary[]>([]);
  const [inviteRole, setInviteRole] = useState<OrgRole>("member");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteDays, setInviteDays] = useState(7);
  const [inviteUses, setInviteUses] = useState("1");
  const [inviteUrl, setInviteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);

  const org = session?.orgs.find((item) => item.id === params.id) || null;
  const canAdmin = org?.role === "admin" || org?.role === "owner";

  useEffect(() => {
    if (!loading && !session?.user) router.replace(`/login?next=/orgs/${params.id}`);
  }, [loading, session, router, params.id]);

  useEffect(() => {
    if (org) setName(org.name);
  }, [org]);

  const load = useCallback(async () => {
    try {
      const res = await api<{ members: Member[] }>(`/api/orgs/${params.id}/members`);
      setMembers(res.members);
    } catch (error) {
      if (error && (error as { status?: number }).status === 404) setDenied(true);
      setMembers([]);
    }
    try {
      const res = await api<{ invites: InviteSummary[] }>(`/api/orgs/${params.id}/invites`);
      setInvites(res.invites);
    } catch {
      setInvites([]);
    }
  }, [params.id]);

  useEffect(() => {
    if (session?.user) void load();
  }, [session?.user, load]);

  if (loading || !session?.user) {
    return (
      <div className="auth-shell">
        <span className="spinner" />
      </div>
    );
  }

  if (denied || !org) {
    return (
      <div className="shell">
        <AppHeader user={session.user} orgs={session.orgs} activeOrgId={session.activeOrgId} />
        <main className="page">
          <div className="empty">
            <h3>Workspace not available</h3>
            <p>It may have been deleted, or you are not a member.</p>
          </div>
        </main>
      </div>
    );
  }

  async function rename() {
    setBusy(true);
    try {
      await api(`/api/orgs/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      await reload();
      toast("Workspace renamed", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not rename.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(userId: string, role: OrgRole) {
    try {
      await api(`/api/orgs/${params.id}/members/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      await load();
      await reload();
      toast("Role updated", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not change the role.", "error");
    }
  }

  async function removeMember(userId: string, label: string) {
    if (!window.confirm(`Remove ${label} from this workspace?`)) return;
    try {
      await api(`/api/orgs/${params.id}/members/${userId}`, { method: "DELETE" });
      await load();
      toast("Removed", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not remove them.", "error");
    }
  }

  async function createInvite() {
    setBusy(true);
    setInviteUrl("");
    try {
      const res = await api<{ url: string }>(`/api/orgs/${params.id}/invites`, {
        method: "POST",
        body: JSON.stringify({
          role: inviteRole,
          email: inviteEmail || undefined,
          expiresInDays: inviteDays,
          maxUses: inviteUses === "open" ? null : Number(inviteUses),
        }),
      });
      setInviteUrl(`${window.location.origin}${res.url}`);
      setInviteEmail("");
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not create the invite.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    try {
      await api(`/api/invites/${id}`, { method: "DELETE" });
      await load();
      toast("Invitation cancelled");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not cancel it.", "error");
    }
  }

  async function deleteWorkspace() {
    const label = org?.name || "this workspace";
    if (!window.confirm(`Delete “${label}” and every card in it? This cannot be undone.`)) return;
    try {
      await api(`/api/orgs/${params.id}`, { method: "DELETE" });
      await reload();
      router.replace("/");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete it.", "error");
    }
  }

  return (
    <div className="shell">
      <AppHeader user={session.user} orgs={session.orgs} activeOrgId={session.activeOrgId} unread={session.unread} />
      <main className="page account-page">
        <div className="page-head">
          <div>
            <h1>{org.name}</h1>
            <p className="muted">
              {org.personal ? "Personal workspace" : `${members.length} member${members.length === 1 ? "" : "s"}`} · you are {org.role}
            </p>
          </div>
        </div>

        <div className="account-grid">
          {canAdmin && (
            <section className="card">
              <h2>Name</h2>
              <div className="field">
                <label htmlFor="org-name">Workspace name</label>
                <input
                  id="org-name"
                  className="input"
                  value={name}
                  maxLength={80}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => void rename()}
                disabled={busy || name.trim().length < 2}
              >
                Save name
              </button>
            </section>
          )}

          <section className="card account-wide">
            <h2>People</h2>
            <div className="member-list">
              {members.map((member) => (
                <div className="member-row" key={member.user_id}>
                  <span className="avatar" style={{ background: tintFor(member.name) }}>
                    {initials(member.name)}
                  </span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <strong className="truncate">{member.name}</strong>
                    <span className="tiny muted truncate">{member.email}</span>
                  </div>
                  {canAdmin && member.role !== "owner" ? (
                    <>
                      <select
                        className="select select-sm"
                        value={member.role}
                        onChange={(event) => void changeRole(member.user_id, event.target.value as OrgRole)}
                      >
                        {ASSIGNABLE.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                      {org.role === "owner" && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            if (window.confirm(`Make ${member.name} the owner? You become an admin.`)) {
                              void changeRole(member.user_id, "owner");
                            }
                          }}
                        >
                          Make owner
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        title="Remove from workspace"
                        onClick={() => void removeMember(member.user_id, member.name)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  ) : (
                    <span className="pill">{member.role}</span>
                  )}
                </div>
              ))}
            </div>
            <p className="hint">
              Roles: <strong>admin</strong> manages people and every card · <strong>member</strong> creates and works on cards ·{" "}
              <strong>viewer</strong> reads and comments only.
            </p>
          </section>

          {canAdmin && (
            <section className="card account-wide">
              <h2>
                <UserPlus size={16} /> Invite people
              </h2>
              <p className="muted tiny">
                This makes a link. Nothing is emailed — copy it and send it however you like.
              </p>
              <div className="invite-form">
                <div className="field">
                  <label htmlFor="invite-role">Role</label>
                  <select
                    id="invite-role"
                    className="input"
                    value={inviteRole}
                    onChange={(event) => setInviteRole(event.target.value as OrgRole)}
                  >
                    {ASSIGNABLE.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="invite-email">Email (optional)</label>
                  <input
                    id="invite-email"
                    className="input"
                    value={inviteEmail}
                    placeholder="only this account can use it"
                    onChange={(event) => setInviteEmail(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="invite-days">Expires after</label>
                  <select
                    id="invite-days"
                    className="input"
                    value={inviteDays}
                    onChange={(event) => setInviteDays(Number(event.target.value))}
                  >
                    <option value={1}>1 day</option>
                    <option value={7}>7 days</option>
                    <option value={14}>14 days</option>
                    <option value={30}>30 days</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="invite-uses">Uses</label>
                  <select
                    id="invite-uses"
                    className="input"
                    value={inviteUses}
                    onChange={(event) => setInviteUses(event.target.value)}
                  >
                    <option value="1">Single use</option>
                    <option value="5">5 uses</option>
                    <option value="open">Open link</option>
                  </select>
                </div>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => void createInvite()} disabled={busy}>
                {busy ? <span className="spinner" /> : <Link2 size={13} />}
                Create invite link
              </button>

              {inviteUrl && (
                <div className="share-link" style={{ marginTop: 12 }}>
                  <code className="grow">{inviteUrl}</code>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      void copyToClipboard(inviteUrl);
                      toast("Invite link copied", "success");
                    }}
                  >
                    <Copy size={12} /> Copy
                  </button>
                </div>
              )}

              {invites.length > 0 && (
                <div className="invite-list">
                  {invites.map((invite) => (
                    <div className="invite-row" key={invite.id}>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <strong>
                          {invite.role}
                          {invite.email ? ` · ${invite.email}` : ""}
                        </strong>
                        <span className="tiny muted">
                          {invite.uses}
                          {invite.max_uses === null ? "" : `/${invite.max_uses}`} used · needs a new link to share again
                        </span>
                      </div>
                      <span className="tiny muted">{relativeTime(invite.expires_at)}</span>
                      <button type="button" className="btn btn-sm" onClick={() => void revoke(invite.id)}>
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {org.role === "owner" && !org.personal && (
            <section className="card card-danger account-wide">
              <h2>Delete workspace</h2>
              <p className="muted tiny">Every card, comment and invite inside it is deleted too.</p>
              <button type="button" className="btn btn-danger" onClick={() => void deleteWorkspace()}>
                <Trash2 size={13} /> Delete “{org.name}”
              </button>
            </section>
          )}
        </div>
      </main>
      <Toaster />
    </div>
  );
}
