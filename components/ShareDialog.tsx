"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Link2, Lock, Trash2, UserPlus, X } from "lucide-react";
import { api, copyToClipboard } from "@/lib/client";
import { toast } from "@/lib/toast";
import type {
  CanvasRole,
  CanvasRow,
  CanvasVisibility,
  InviteSummary,
  MembersResponse,
  Viewer,
} from "@/lib/types";

function toLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const CARD_ROLES: CanvasRole[] = ["editor", "commenter", "viewer"];

const VISIBILITY: Array<{ id: CanvasVisibility; label: string; hint: string }> = [
  { id: "link", label: "Anyone with the link", hint: "The client link works for everyone who has it." },
  { id: "workspace", label: "Workspace only", hint: "Only people in the workspace — the link stops working." },
  { id: "invite", label: "Invited people only", hint: "Only people explicitly invited to this card." },
];

export function ShareDialog({
  canvas,
  viewer,
  token,
  onClose,
  onUpdated,
}: {
  canvas: CanvasRow;
  viewer: Viewer;
  token?: string;
  onClose: () => void;
  onUpdated: (patch: Partial<CanvasRow>) => void;
}) {
  const [tab, setTab] = useState<"link" | "people" | "invite">("link");
  const [paused, setPaused] = useState(canvas.comments_paused);
  const [deadline, setDeadline] = useState(toLocalInput(canvas.deadline));
  const [visibility, setVisibility] = useState<CanvasVisibility>(canvas.visibility || "link");
  const [saving, setSaving] = useState(false);

  const [members, setMembers] = useState<MembersResponse["members"]>([]);
  const [addEmail, setAddEmail] = useState("");
  const [addRole, setAddRole] = useState<CanvasRole>("commenter");

  const [inviteRole, setInviteRole] = useState<CanvasRole>("commenter");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteDays, setInviteDays] = useState(7);
  const [inviteUses, setInviteUses] = useState("1");
  const [invites, setInvites] = useState<InviteSummary[]>([]);
  const [inviteUrl, setInviteUrl] = useState("");

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const clientUrl = `${origin}/r/${canvas.share_token}`;
  const canManage = viewer.canManage;

  const loadPeople = useCallback(async () => {
    try {
      const query = token ? `?t=${encodeURIComponent(token)}` : "";
      const res = await api<MembersResponse>(`/api/canvases/${canvas.id}/members${query}`);
      setMembers(res.members);
    } catch {
      setMembers([]);
    }
    if (!canManage) return;
    try {
      const query = token ? `?t=${encodeURIComponent(token)}` : "";
      const res = await api<{ invites: InviteSummary[] }>(`/api/canvases/${canvas.id}/invites${query}`);
      setInvites(res.invites);
    } catch {
      setInvites([]);
    }
  }, [canvas.id, token, canManage]);

  useEffect(() => {
    if (tab === "people" || tab === "invite") void loadPeople();
  }, [tab, loadPeople]);

  async function copy(url: string, label: string) {
    await copyToClipboard(url);
    toast(`${label} copied`, "success");
  }

  async function save(patch: Record<string, unknown>) {
    setSaving(true);
    try {
      await api(`/api/canvases/${canvas.id}`, {
        method: "PATCH",
        body: JSON.stringify({ token, ...patch }),
      });
      onUpdated(patch as Partial<CanvasRow>);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function addPerson() {
    try {
      await api(`/api/canvases/${canvas.id}/members`, {
        method: "POST",
        body: JSON.stringify({ email: addEmail, role: addRole }),
      });
      setAddEmail("");
      await loadPeople();
      toast("Added to this card", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add them.", "error");
    }
  }

  async function changeRole(userId: string, role: CanvasRole) {
    try {
      await api(`/api/canvases/${canvas.id}/members/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      await loadPeople();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not change the role.", "error");
    }
  }

  async function removePerson(userId: string, name: string) {
    if (!window.confirm(`Remove ${name} from this card?`)) return;
    try {
      await api(`/api/canvases/${canvas.id}/members/${userId}`, { method: "DELETE" });
      await loadPeople();
      toast("Removed", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not remove them.", "error");
    }
  }

  async function createInvite() {
    try {
      const res = await api<{ url: string }>(`/api/canvases/${canvas.id}/invites`, {
        method: "POST",
        body: JSON.stringify({
          token,
          role: inviteRole,
          email: inviteEmail || undefined,
          expiresInDays: inviteDays,
          maxUses: inviteUses === "open" ? null : Number(inviteUses),
        }),
      });
      setInviteUrl(`${window.location.origin}${res.url}`);
      setInviteEmail("");
      await loadPeople();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not create the invite.", "error");
    }
  }

  async function revoke(id: string) {
    try {
      await api(`/api/invites/${id}`, { method: "DELETE" });
      await loadPeople();
      toast("Invitation cancelled");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not cancel it.", "error");
    }
  }

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal modal-wide" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2>Share this review</h2>
            <p>
              One link, no account needed. Or put specific people on this card with their own role.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-tabs">
          <button type="button" className={tab === "link" ? "is-active" : ""} onClick={() => setTab("link")}>
            Link
          </button>
          <button type="button" className={tab === "people" ? "is-active" : ""} onClick={() => setTab("people")}>
            People{members.length ? ` (${members.length})` : ""}
          </button>
          {canManage && (
            <button type="button" className={tab === "invite" ? "is-active" : ""} onClick={() => setTab("invite")}>
              Invite
            </button>
          )}
        </div>

        <div className="modal-body">
          {tab === "link" && (
            <div className="share-list">
              <div className="share-block">
                <div className="share-block-head">
                  <strong>Client link</strong>
                  <span>No account, comments enabled</span>
                </div>
                <div className="share-link">
                  <Link2 size={13} style={{ color: "var(--muted)", flex: "0 0 auto" }} />
                  <code className="grow">{clientUrl}</code>
                  <button type="button" className="btn btn-sm" onClick={() => void copy(clientUrl, "Client link")}>
                    Copy
                  </button>
                </div>
              </div>

              {canManage && (
                <>
                  <div className="field">
                    <label htmlFor="visibility">Who can open this card</label>
                    <select
                      id="visibility"
                      className="input"
                      value={visibility}
                      disabled={saving}
                      onChange={(event) => {
                        const next = event.target.value as CanvasVisibility;
                        setVisibility(next);
                        void save({ visibility: next });
                      }}
                    >
                      {VISIBILITY.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <span className="hint">
                      {VISIBILITY.find((option) => option.id === visibility)?.hint}
                    </span>
                  </div>

                  <hr className="divider" />

                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={paused}
                      disabled={saving}
                      onChange={(event) => {
                        const next = event.target.checked;
                        setPaused(next);
                        void save({ commentsPaused: next });
                      }}
                    />
                    <span className="track" />
                    Pause comments
                  </label>
                  <p className="hint" style={{ margin: "-8px 0 0" }}>
                    New comments and replies are refused by the server, not just hidden in the UI.
                    Approvals still work while paused.
                  </p>

                  <div className="field">
                    <label htmlFor="deadline">Feedback deadline (optional)</label>
                    <input
                      id="deadline"
                      type="datetime-local"
                      className="input"
                      value={deadline}
                      onChange={(event) => setDeadline(event.target.value)}
                      onBlur={() => {
                        const value = deadline ? new Date(deadline).toISOString() : null;
                        void save({ deadline: value });
                      }}
                    />
                  </div>
                </>
              )}

              {!canManage && (
                <p className="hint">
                  <Lock size={12} /> Only a manager can change these settings.
                </p>
              )}
            </div>
          )}

          {tab === "people" && (
            <div className="share-list">
              <div className="member-list">
                {members.map((member) => (
                  <div className="member-row" key={member.user_id}>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <strong className="truncate">{member.name}</strong>
                      <span className="tiny muted truncate">{member.email}</span>
                    </div>
                    {canManage && member.role !== "manager" ? (
                      <>
                        <select
                          className="select select-sm"
                          value={member.role}
                          onChange={(event) => void changeRole(member.user_id, event.target.value as CanvasRole)}
                        >
                          {CARD_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Remove from card"
                          onClick={() => void removePerson(member.user_id, member.name)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    ) : (
                      <span className="pill">{member.role}</span>
                    )}
                  </div>
                ))}
                {members.length === 0 && (
                  <p className="muted tiny">
                    Nobody is individually on this card yet — the workspace and the link decide access.
                  </p>
                )}
              </div>

              {canManage && (
                <div className="add-person">
                  <div className="field grow">
                    <label htmlFor="add-email">Add someone who already has an account</label>
                    <input
                      id="add-email"
                      className="input"
                      type="email"
                      placeholder="name@studio.com"
                      value={addEmail}
                      onChange={(event) => setAddEmail(event.target.value)}
                    />
                  </div>
                  <div className="field" style={{ width: 130 }}>
                    <label htmlFor="add-role">Role</label>
                    <select
                      id="add-role"
                      className="input"
                      value={addRole}
                      onChange={(event) => setAddRole(event.target.value as CanvasRole)}
                    >
                      {CARD_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void addPerson()}
                    disabled={!addEmail.trim()}
                  >
                    <UserPlus size={13} /> Add
                  </button>
                </div>
              )}
              <p className="hint">
                Roles on a card: <strong>editor</strong> can recapture and resolve ·{" "}
                <strong>commenter</strong> can comment and approve · <strong>viewer</strong> can only read.
              </p>
            </div>
          )}

          {tab === "invite" && canManage && (
            <div className="share-list">
              <p className="muted tiny">
                A link for people outside the workspace. Nothing is emailed — copy it and send it.
              </p>
              <div className="invite-form">
                <div className="field">
                  <label htmlFor="card-invite-role">Role</label>
                  <select
                    id="card-invite-role"
                    className="input"
                    value={inviteRole}
                    onChange={(event) => setInviteRole(event.target.value as CanvasRole)}
                  >
                    {CARD_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="card-invite-email">Email (optional)</label>
                  <input
                    id="card-invite-email"
                    className="input"
                    value={inviteEmail}
                    placeholder="only this account can use it"
                    onChange={(event) => setInviteEmail(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="card-invite-days">Expires</label>
                  <select
                    id="card-invite-days"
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
                  <label htmlFor="card-invite-uses">Uses</label>
                  <select
                    id="card-invite-uses"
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
              <button type="button" className="btn btn-primary" onClick={() => void createInvite()}>
                Create invite link
              </button>

              {inviteUrl && (
                <div className="share-link" style={{ marginTop: 12 }}>
                  <code className="grow">{inviteUrl}</code>
                  <button type="button" className="btn btn-sm" onClick={() => void copy(inviteUrl, "Invite link")}>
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
                          {invite.max_uses === null ? "" : `/${invite.max_uses}`} used
                        </span>
                      </div>
                      <button type="button" className="btn btn-sm" onClick={() => void revoke(invite.id)}>
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button type="button" className="btn" onClick={() => window.open(clientUrl, "_blank", "noreferrer")}>
            <ExternalLink size={14} />
            View as client
          </button>
          <div className="grow" />
          {saving && <span className="spinner" />}
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
