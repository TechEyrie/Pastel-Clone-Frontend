"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  Copy,
  ExternalLink,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { NewCanvasDialog } from "@/components/NewCanvasDialog";
import { SetupPanel, type Health } from "@/components/SetupPanel";
import { Toaster } from "@/components/Toaster";
import { WakingHint } from "@/components/WakingHint";
import { api, copyToClipboard } from "@/lib/client";
import { deadlineState, engineLabel, hostOf, relativeTime } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/ui";
import { forgetLegacyIdentity, legacyOwnerKey } from "@/lib/identity";
import { loadSession, useSession, updateSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { CardSummary, CanvasRole, OrgRole } from "@/lib/types";

type Tab = "workspace" | "mine" | "shared";
type Filter = "all" | "review" | "approved" | "archived";

export function Dashboard() {
  const router = useRouter();
  const { session, loading, reload } = useSession();
  const [health, setHealth] = useState<Health | null>(null);
  const [checking, setChecking] = useState(false);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [items, setItems] = useState<CardSummary[] | null>(null);
  const [shared, setShared] = useState<CardSummary[]>([]);
  const [orgRole, setOrgRole] = useState<OrgRole | null>(null);
  const [tab, setTab] = useState<Tab>("workspace");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [claimable, setClaimable] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [newOrgOpen, setNewOrgOpen] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");

  useEffect(() => {
    if (!loading && !session?.user) router.replace("/login?next=/");
  }, [loading, session, router]);

  useEffect(() => {
    setClaimable(Boolean(legacyOwnerKey()));
  }, []);

  useEffect(() => {
    if (session?.activeOrgId) setOrgId(session.activeOrgId);
  }, [session?.activeOrgId]);

  const loadHealth = useCallback(async () => {
    setChecking(true);
    try {
      setHealth(await api<Health>("/api/health"));
    } catch {
      setHealth({
        configured: false,
        database: "eyrie",
        store: "none",
        schemaReady: false,
        storageReady: false,
        schemaError: null,
        storageError: null,
        missing: ["MONGODB_URI"],
      });
    } finally {
      setChecking(false);
    }
  }, []);

  const loadItems = useCallback(async (target: string, archived = false) => {
    try {
      const res = await api<{ canvases: CardSummary[]; shared: CardSummary[]; orgRole: OrgRole }>(
        `/api/canvases?org=${encodeURIComponent(target)}${archived ? "&archived=1" : ""}`,
      );
      setItems(res.canvases);
      setShared(res.shared);
      setOrgRole(res.orgRole);
    } catch (error) {
      setItems([]);
      setShared([]);
      setOrgRole(null);
      toast(error instanceof Error ? error.message : "Could not load this workspace.", "error");
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const ready = Boolean(health?.configured && health.schemaReady && health.storageReady);

  useEffect(() => {
    if (ready && orgId && session?.user) void loadItems(orgId, filter === "archived");
  }, [ready, orgId, session?.user, filter, loadItems]);

  async function switchOrg(next: string) {
    setOrgId(next);
    setItems(null);
    try {
      await api("/api/auth/active-org", {
        method: "POST",
        body: JSON.stringify({ orgId: next }),
      });
      updateSession({ activeOrgId: next });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not switch workspace.", "error");
    }
  }

  const activeOrg = session?.orgs.find((org) => org.id === orgId) || null;
  const canCreate = orgRole === "owner" || orgRole === "admin" || orgRole === "member";

  const pool = tab === "shared" ? shared : items || [];
  const filtered = useMemo(() => {
    const list = tab === "mine" ? pool.filter((item) => item.created_by === session?.user?.id) : pool;
    const needle = query.trim().toLowerCase();
    return list.filter((item) => {
      if (filter === "review" && item.open === 0) return false;
      if (filter === "approved" && item.approval !== "approved") return false;
      // "archived" is a server-side scope; the pool is already only archived.
      if (!needle) return true;
      return [item.name, item.client, item.source_url, item.org_name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [pool, tab, query, filter, session?.user?.id]);

  const openCount = pool.reduce((sum, item) => sum + item.open, 0);

  async function copyClientLink(canvas: CardSummary) {
    const url = `${window.location.origin}/r/${canvas.share_token}`;
    await copyToClipboard(url);
    toast("Client link copied", "success");
  }

  async function duplicate(canvas: CardSummary) {
    const page = canvas.pages[0];
    if (!page || !orgId) {
      toast("This card has no page to copy.", "error");
      return;
    }
    setBusyId(canvas.id);
    try {
      await api("/api/canvases", {
        method: "POST",
        body: JSON.stringify({
          orgId,
          name: `${canvas.name} (copy)`,
          client: canvas.client || "",
          page: {
            url: page.url,
            title: page.title,
            width: page.width,
            height: page.height,
            imageUrl: page.image_url,
            mode: page.mode,
            engine: page.capture_engine,
            ms: page.capture_ms,
          },
        }),
      });
      await loadItems(orgId, filter === "archived");
      toast("Card duplicated", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not duplicate.", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function setArchived(canvas: CardSummary, next: boolean) {
    setBusyId(canvas.id);
    try {
      await api(`/api/canvases/${canvas.id}`, {
        method: "PATCH",
        body: JSON.stringify({ archived: next }),
      });
      setItems((prev) => (prev || []).filter((item) => item.id !== canvas.id));
      setShared((prev) => prev.filter((item) => item.id !== canvas.id));
      toast(next ? "Card archived — its link still works" : "Card restored", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not archive that card.", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(canvas: CardSummary) {
    if (!window.confirm(`Delete “${canvas.name}” and all of its comments?`)) return;
    setBusyId(canvas.id);
    try {
      await api(`/api/canvases/${canvas.id}`, { method: "DELETE" });
      setItems((prev) => (prev || []).filter((item) => item.id !== canvas.id));
      setShared((prev) => prev.filter((item) => item.id !== canvas.id));
      toast("Card deleted");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete.", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function claimLegacy() {
    setClaiming(true);
    try {
      const res = await api<{ claimed: number }>("/api/auth/claim-legacy", {
        method: "POST",
        body: JSON.stringify({ ownerKey: legacyOwnerKey() }),
      });
      forgetLegacyIdentity();
      setClaimable(false);
      await reload();
      if (orgId) await loadItems(orgId);
      toast(
        res.claimed
          ? `${res.claimed} card(s) moved into ${activeOrg?.name || "your workspace"}`
          : "That browser had no cards left to move.",
        res.claimed ? "success" : "info",
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not move those cards.", "error");
    } finally {
      setClaiming(false);
    }
  }

  async function createOrg() {
    if (newOrgName.trim().length < 2) return;
    try {
      const res = await api<{ org: { id: string } }>("/api/orgs", {
        method: "POST",
        body: JSON.stringify({ name: newOrgName.trim() }),
      });
      setNewOrgOpen(false);
      setNewOrgName("");
      await loadSession(true);
      await reload();
      setOrgId(res.org.id);
      toast("Workspace created", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not create it.", "error");
    }
  }

  if (loading || !session?.user) {
    return (
      <div className="auth-shell">
        <span className="spinner" />
      </div>
    );
  }

  return (
    <div className="shell">
      <AppHeader
        user={session.user}
        orgs={session.orgs}
        activeOrgId={orgId}
        onOrgChange={(next) => void switchOrg(next)}
        unread={session.unread}
      >
        <button
          type="button"
          className="icon-btn"
          title="New workspace"
          onClick={() => setNewOrgOpen(true)}
        >
          <Users size={16} />
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setDialogOpen(true)}
          disabled={!ready || !canCreate}
          title={canCreate ? "New card" : "Your role cannot create cards"}
        >
          <Plus size={14} />
          New
        </button>
      </AppHeader>

      {claimable && (
        <div className="banner banner-warn claim-banner">
          <span className="grow">
            This browser still has cards from before accounts existed. Move them into this workspace
            — nothing is deleted.
          </span>
          <button type="button" className="btn btn-sm" onClick={() => void claimLegacy()} disabled={claiming}>
            {claiming ? <span className="spinner" /> : null}
            Move them
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Dismiss"
            onClick={() => setClaimable(false)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {!health ? (
        <div className="dash">
          <div className="row centered-col">
            <span className="spinner" />
            <WakingHint />
          </div>
        </div>
      ) : !ready ? (
        <SetupPanel health={health} onRecheck={() => void loadHealth()} checking={checking} />
      ) : (
        <main className="dash">
          <div className="dash-head">
            <div className="grow">
              <h1 className="dash-title">{activeOrg?.name || "Workspace"}</h1>
              <p className="dash-sub">
                Capture any page, send one link. Your client clicks the section that is wrong and
                types what they want — no account, no install.
              </p>
            </div>
            <div className="row">
              <span className="pill">
                <span className="badge-dot" />
                {pool.length} cards
              </span>
              <span className="pill pill-accent">{openCount} open</span>
            </div>
          </div>

          <div className="dash-tools">
            <div className="filters">
              <button
                type="button"
                className={tab === "workspace" ? "is-active" : ""}
                onClick={() => setTab("workspace")}
              >
                All
              </button>
              <button
                type="button"
                className={tab === "mine" ? "is-active" : ""}
                onClick={() => setTab("mine")}
              >
                Mine
              </button>
              <button
                type="button"
                className={tab === "shared" ? "is-active" : ""}
                onClick={() => setTab("shared")}
              >
                Shared with me{shared.length ? ` (${shared.length})` : ""}
              </button>
            </div>
            <div className="search">
              <Search size={14} />
              <input
                className="input"
                placeholder="Search cards"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="filters">
              <button
                type="button"
                className={filter === "all" ? "is-active" : ""}
                onClick={() => setFilter("all")}
              >
                Everything
              </button>
              <button
                type="button"
                className={filter === "review" ? "is-active" : ""}
                onClick={() => setFilter("review")}
              >
                Open feedback
              </button>
              <button
                type="button"
                className={filter === "approved" ? "is-active" : ""}
                onClick={() => setFilter("approved")}
              >
                Approved
              </button>
              <button
                type="button"
                className={filter === "archived" ? "is-active" : ""}
                onClick={() => setFilter("archived")}
                title="Archived cards keep their link and their data"
              >
                Archived
              </button>
            </div>
          </div>

          {items === null ? (
            <div className="row" style={{ padding: 40, justifyContent: "center" }}>
              <span className="spinner" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty">
              <span className="empty-icon">
                <Layers size={20} />
              </span>
              <h3>
                {pool.length
                  ? "Nothing matches that"
                  : tab === "shared"
                    ? "Nothing shared with you yet"
                    : "No cards yet"}
              </h3>
              <p>
                {pool.length
                  ? "Try another search, or clear the filter."
                  : tab === "shared"
                    ? "When someone invites you to a single card, it appears here."
                    : "Paste a client page, pick who captures it, and your first review link is seconds away."}
              </p>
              {!pool.length && tab !== "shared" && canCreate && (
                <button type="button" className="btn btn-primary" onClick={() => setDialogOpen(true)}>
                  <Plus size={15} /> New card
                </button>
              )}
            </div>
          ) : (
            <div className="grid">
              {filtered.map((canvas) => {
                const page = canvas.pages[0];
                const role: CanvasRole | null = canvas.role;
                return (
                  <article
                    key={canvas.id}
                    className="card"
                    role="button"
                    tabIndex={0}
                    onClick={() => router.push(`/c/${canvas.id}`)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") router.push(`/c/${canvas.id}`);
                    }}
                  >
                    <div className="card-thumb">
                      {page?.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={page.image_url || ""} alt="" loading="lazy" />
                      ) : (
                        <div className="card-thumb-empty">No capture</div>
                      )}
                      <span className="card-engine">
                        {canvas.shared ? canvas.org_name || "Shared" : engineLabel(page?.capture_engine)}
                      </span>
                      <div className="card-actions" onClick={(event) => event.stopPropagation()}>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Open"
                          onClick={() => router.push(`/c/${canvas.id}`)}
                        >
                          <ExternalLink size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Copy client link"
                          onClick={() => void copyClientLink(canvas)}
                        >
                          <Copy size={14} />
                        </button>
                        {(role === "manager" || role === "editor") && !canvas.shared && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Duplicate"
                            disabled={busyId === canvas.id}
                            onClick={() => void duplicate(canvas)}
                          >
                            <Layers size={14} />
                          </button>
                        )}
                        {role === "manager" && !canvas.shared && (
                          <button
                            type="button"
                            className="icon-btn"
                            title={canvas.archived_at ? "Restore from archive" : "Archive (keeps the link)"}
                            disabled={busyId === canvas.id}
                            onClick={() => void setArchived(canvas, !canvas.archived_at)}
                          >
                            {canvas.archived_at ? <RotateCcw size={14} /> : <Archive size={14} />}
                          </button>
                        )}
                        {role === "manager" && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Delete"
                            disabled={busyId === canvas.id}
                            onClick={() => void remove(canvas)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="card-name truncate">{canvas.name}</div>
                      <div className="card-host truncate">
                        {canvas.client || hostOf(canvas.source_url) || "No client"}
                        {canvas.pages.length > 1 ? ` · ${canvas.pages.length} pages` : ""}
                      </div>
                      <div className="card-meta">
                        {canvas.status && (
                          <span className={`status-pill is-${canvas.status}`}>
                            {STATUS_LABELS[canvas.status]}
                          </span>
                        )}
                        {canvas.deadline &&
                          (() => {
                            const due = deadlineState(canvas.deadline);
                            return due.state === "none" ? null : (
                              <span className={`pill deadline is-${due.state}`}>{due.label}</span>
                            );
                          })()}
                        {canvas.open > 0 ? (
                          <span className="pill pill-accent">{canvas.open} open</span>
                        ) : (
                          <span className="pill pill-ok">
                            <span className="badge-dot" /> Clear
                          </span>
                        )}
                        {canvas.resolved > 0 && <span className="pill">{canvas.resolved} resolved</span>}
                        {canvas.approval === "approved" && <span className="pill pill-ok">Approved</span>}
                        {canvas.approval === "changes" && <span className="pill pill-warn">Changes</span>}
                        {canvas.client_seen_at ? (
                          Date.now() - new Date(canvas.client_seen_at).getTime() > 48 * 60 * 60 * 1000 &&
                          canvas.open > 0 && (
                            <span
                              className="pill pill-warn"
                              title={`Client last opened ${relativeTime(canvas.client_seen_at)}`}
                            >
                              Client away
                            </span>
                          )
                        ) : canvas.open > 0 && canvas.deadline ? (
                          <span className="pill pill-warn" title="The client link has not been opened yet">
                            Not opened
                          </span>
                        ) : null}
                        <span className="muted tiny" style={{ marginLeft: "auto" }}>
                          {relativeTime(canvas.updated_at)}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      )}

      {orgId && (
        <NewCanvasDialog
          open={dialogOpen}
          orgId={orgId}
          onClose={() => setDialogOpen(false)}
          onCreated={(id) => {
            setDialogOpen(false);
            router.push(`/c/${id}`);
          }}
        />
      )}

      {newOrgOpen && (
        <div className="overlay" onMouseDown={() => setNewOrgOpen(false)}>
          <div className="modal" style={{ width: 440 }} onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <div className="grow">
                <h2>New workspace</h2>
                <p>A separate set of cards and people, like a studio or one big client.</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setNewOrgOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="field">
                <label htmlFor="new-org-name">Name</label>
                <input
                  id="new-org-name"
                  className="input"
                  autoFocus
                  value={newOrgName}
                  maxLength={80}
                  placeholder="Eyrie Studio"
                  onChange={(event) => setNewOrgName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void createOrg();
                  }}
                />
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setNewOrgOpen(false)}>
                Cancel
              </button>
              <div className="grow" />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void createOrg()}
                disabled={newOrgName.trim().length < 2}
              >
                Create workspace
              </button>
            </div>
          </div>
        </div>
      )}

      <Toaster />
    </div>
  );
}
