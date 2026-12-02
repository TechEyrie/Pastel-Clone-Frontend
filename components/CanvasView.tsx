"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Circle,
  Columns2,
  Eye,
  EyeOff,
  Hand,
  MessageSquare,
  Minus,
  Pencil,
  Pin,
  Plus,
  Square,
  X,
} from "lucide-react";
import { api, copyToClipboard, viewerMeta } from "@/lib/client";
import { feedbackMarkdown } from "@/lib/export";
import { deadlineState, hostOf, initials, tintFor } from "@/lib/format";
import { regionShot } from "@/lib/shot";
import { exportSheets, printSheets } from "@/lib/annotate";
import { useCanvasStream } from "@/lib/live";
import { uploadCapture } from "@/lib/upload";
import { identityKey, setIdentity } from "@/lib/identity";
import { toast } from "@/lib/toast";
import type {
  Anchor,
  Attachment,
  CanvasPayload,
  CanvasStatus,
  CommentRow,
  EngineId,
  EventRow,
  PageRow,
  PresenceUser,
  ReplyRow,
  Severity,
  Visibility,
} from "@/lib/types";
import {
  filterComments,
  numberComments,
  STATUS_LABELS,
  TOOL_HINTS,
  TOOL_SHORTCUTS,
  type Draft,
  type Filter,
  type Tool,
} from "@/lib/ui";
import { AddPageDialog } from "./AddPageDialog";
import { AnchorPopover } from "./AnchorPopover";
import { ApprovalDialog } from "./ApprovalDialog";
import { Composer, ThreadPanel } from "./CommentUI";
import { CompareStage } from "./CompareStage";
import { LiveStage } from "./LiveStage";
import { NameDialog } from "./NameDialog";
import { PageTabMenu } from "./PageTabMenu";
import { ShareDialog } from "./ShareDialog";
import { SnapshotStage } from "./SnapshotStage";
import { ThreadSidebar, type BulkAction } from "./ThreadSidebar";
import { Toaster } from "./Toaster";

const TOOL_BUTTONS = [
  // Browsing is the resting state: looking at the page should never leave a mark.
  { id: "browse", label: "Browse", hint: "just look around", icon: <Hand size={14} /> },
  { id: "pin", label: "Comment", hint: "drop a pin", icon: <Pin size={14} /> },
  { id: "region", label: "Box", hint: "drag a rectangle", icon: <Square size={14} /> },
  { id: "ellipse", label: "Circle", hint: "drag an ellipse", icon: <Circle size={14} /> },
  { id: "arrow", label: "Arrow", hint: "point at something", icon: <ArrowUpRight size={14} /> },
  { id: "line", label: "Line", hint: "underline something", icon: <Minus size={14} /> },
  { id: "marker", label: "Marker", hint: "draw freehand", icon: <Pencil size={14} /> },
] as const;

/**
 * `referenced_by` is derived data. The server computes it on a full load, but a
 * merge or an edit only carries what changed, so the UI recomputes it once for
 * the list it renders (see `visibleComments`) — otherwise a fresh `#1` reference
 * never shows up on the thread it points at until a full reload.
 */
function attachBacklinks(comments: CommentRow[]): CommentRow[] {
  const map = new Map<string, string[]>();
  for (const comment of comments) {
    for (const ref of comment.refs || []) {
      const list = map.get(ref) || [];
      if (!list.includes(comment.id)) list.push(comment.id);
      map.set(ref, list);
    }
  }
  return comments.map((comment) => {
    const referenced = map.get(comment.id) || [];
    const current = comment.referenced_by || [];
    const same = current.length === referenced.length && current.every((id, i) => id === referenced[i]);
    return same ? comment : { ...comment, referenced_by: referenced };
  });
}

const STATUS_CHOICES: Array<{ id: CanvasStatus | ""; label: string }> = [
  { id: "", label: "Automatic" },
  { id: "draft", label: "Draft" },
  { id: "in_review", label: "In review" },
  { id: "waiting", label: "Waiting on client" },
  { id: "changes", label: "Changes requested" },
  { id: "approved", label: "Approved" },
];

export function CanvasView({ canvasId, token }: { canvasId: string; token?: string }) {
  const router = useRouter();
  const [payload, setPayload] = useState<CanvasPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageId, setPageId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("browse");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The floating card can be folded down so it stops covering the page.
  const [collapsedId, setCollapsedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [name, setName] = useState("");
  const [nameOpen, setNameOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [recapturing, setRecapturing] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [tab, setTab] = useState<"feedback" | "history">("feedback");
  const [events, setEvents] = useState<EventRow[]>([]);
  const [eventsDone, setEventsDone] = useState(false);
  const [eventsBusy, setEventsBusy] = useState(false);
  const [previousVisit, setPreviousVisit] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [marksHidden, setMarksHidden] = useState(false);
  const [undoPageId, setUndoPageId] = useState<string | null>(null);
  const [pageRename, setPageRename] = useState<{ id: string; title: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  // The picture of the marked area, rendered while the comment is being typed.
  const [shot, setShot] = useState<{
    key: string;
    attachment: Attachment | null;
    busy: boolean;
  } | null>(null);
  const [compare, setCompare] = useState(false);

  const imageRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const prompted = useRef(false);
  const appliedHash = useRef<string | null>(null);
  const sinceRef = useRef<string>(new Date(Date.now() - 1000).toISOString());
  const changeTimer = useRef<number | null>(null);
  const seenRef = useRef<{ sent: Set<string>; at: number }>({ sent: new Set(), at: 0 });
  const draftHistory = useRef<Anchor[]>([]);
  const lastPicked = useRef<string | null>(null);

  const load = useCallback(
    async (quiet = false) => {
      try {
        const params = new URLSearchParams();
        if (token) params.set("t", token);
        const data = await api<CanvasPayload>(`/api/canvas/${canvasId}?${params.toString()}`);
        setPayload(data);
        // The server decides who this is; the browser only mirrors it for the UI.
        setIdentity({ user: data.viewer.user, guest: data.viewer.guest });
        setName((prev) => prev || data.viewer.user?.name || data.viewer.guest?.name || "");
        setPageId((prev) =>
          prev && data.pages.some((page) => page.id === prev) ? prev : data.pages[0]?.id ?? null,
        );
        setPreviousVisit((prev) => prev || data.previousVisit || null);
        sinceRef.current = new Date(Date.now() - 500).toISOString();
        setError(null);
      } catch (err) {
        if (!quiet) setError(err instanceof Error ? err.message : "Could not open this canvas.");
      } finally {
        setLoading(false);
      }
    },
    [canvasId, token],
  );

  /** Merge only what changed, so a busy card never re-downloads itself. */
  const pullChanges = useCallback(async () => {
    try {
      const params = new URLSearchParams({ since: sinceRef.current });
      if (token) params.set("t", token);
      const res = await api<{
        since: string;
        comments: CommentRow[];
        removed: string[];
        presence: PresenceUser[];
      }>(`/api/canvas/${canvasId}/changes?${params.toString()}`);
      sinceRef.current = res.since;
      setPayload((prev) => {
        if (!prev) return prev;
        const byId = new Map(prev.comments.map((comment) => [comment.id, comment]));
        for (const comment of res.comments) {
          const existing = byId.get(comment.id);
          byId.set(comment.id, { ...existing, ...comment });
        }
        for (const id of res.removed) byId.delete(id);
        return {
          ...prev,
          comments: [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)),
          presence: res.presence,
        };
      });
    } catch {
      /* the slow poll below is the safety net */
    }
  }, [canvasId, token, load]);

  useEffect(() => {
    void load();
  }, [load]);

  // Safety net only: the live stream carries the fast path.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [load]);

  useCanvasStream({
    canvasId,
    token,
    enabled: Boolean(payload),
    onEvent: (event) => {
      const commentish = event.kind.startsWith("comment.") || event.kind === "reply.created";
      if (commentish) {
        if (changeTimer.current) window.clearTimeout(changeTimer.current);
        changeTimer.current = window.setTimeout(() => void pullChanges(), 350);
      } else {
        void load(true);
      }
      if (tab === "history") void loadEvents();
    },
  });

  // Presence: one heartbeat when the card opens, then every 20 seconds.
  useEffect(() => {
    if (!payload) return;
    let alive = true;
    const beat = () => {
      if (document.visibilityState !== "visible") return;
      void api<{ presence: PresenceUser[] }>(`/api/canvas/${canvasId}/presence`, {
        method: "POST",
        body: JSON.stringify({ token }),
      })
        .then((res) => {
          if (alive) setPayload((prev) => (prev ? { ...prev, presence: res.presence } : prev));
        })
        .catch(() => undefined);
    };
    beat();
    const timer = window.setInterval(beat, 20_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [canvasId, token, Boolean(payload)]);

  // Receipts: tell the server which threads this viewer has actually opened.
  useEffect(() => {
    if (!payload) return;
    const me = identityKey();
    const ids: string[] = [];
    for (const comment of payload.comments) {
      if (seenRef.current.sent.has(comment.id)) continue;
      const mine =
        (Boolean(comment.author_user_id) && comment.author_user_id === me) ||
        (Boolean(comment.author_guest_id) && comment.author_guest_id === me) ||
        (!comment.author_user_id && !comment.author_guest_id && comment.author_key === me);
      if (!mine) ids.push(comment.id);
    }
    if (!ids.length) return;
    if (Date.now() - seenRef.current.at < 30_000) return;

    const timer = window.setTimeout(() => {
      for (const id of ids) seenRef.current.sent.add(id);
      seenRef.current.at = Date.now();
      void api(`/api/canvas/${canvasId}/seen`, {
        method: "POST",
        body: JSON.stringify({ token, commentIds: ids }),
      }).catch(() => undefined);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [payload, canvasId, token]);

  useEffect(() => {
    if (prompted.current || !payload) return;
    if (!payload.viewer.user && !payload.viewer.guest?.name) {
      prompted.current = true;
      setNameOpen(true);
    }
  }, [payload]);

  useEffect(() => {
    if (!undoPageId) return;
    const timer = window.setTimeout(() => setUndoPageId(null), 15_000);
    return () => window.clearTimeout(timer);
  }, [undoPageId]);

  // A removed comment cannot stay selected.
  useEffect(() => {
    if (!payload) return;
    setSelected((prev) => {
      const live = new Set(payload.comments.map((comment) => comment.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (live.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [payload]);

  const pages = payload?.pages ?? [];
  const activePage = pages.find((page) => page.id === pageId) ?? null;
  const mode = activePage?.mode ?? "snapshot";
  const openBlockers = useMemo(
    () => (payload?.comments ?? []).filter((c) => !c.resolved_at && (c.severity || "fix") === "blocker"),
    [payload],
  );

  function cancelDraft() {
    setDraft((prev) => {
      if (prev) draftHistory.current.push(prev.anchor);
      return null;
    });
  }

  // Single-key tool switching, ignored while typing in the composer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName));
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !typing) {
        const last = draftHistory.current.pop();
        if (last) {
          event.preventDefault();
          setDraft({ anchor: last });
        }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (typing) return;
      const hit = (Object.keys(TOOL_SHORTCUTS) as Tool[]).find(
        (id) => TOOL_SHORTCUTS[id].toLowerCase() === event.key.toLowerCase(),
      );
      if (!hit) return;
      event.preventDefault();
      setTool(hit);
      cancelDraft();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Derived once here rather than patched into every edit above.
  const visibleComments = useMemo(() => attachBacklinks(payload?.comments ?? []), [payload]);
  const numbers = useMemo(() => numberComments(visibleComments), [visibleComments]);
  const numberToId = useMemo(() => {
    const map = new Map<number, string>();
    for (const [id, number] of numbers) map.set(number, id);
    return map;
  }, [numbers]);
  const filtered = useMemo(
    () => filterComments(visibleComments, filter, identityKey()),
    [visibleComments, filter],
  );
  const activeComments = useMemo(
    () => filtered.filter((comment) => comment.page_id === pageId),
    [filtered, pageId],
  );
  const selectedComment = visibleComments.find((comment) => comment.id === selectedId) ?? null;
  const latestApproval = payload?.approvals[0] ?? null;
  const openCount = visibleComments.filter((comment) => !comment.resolved_at).length;
  const clientVisit = payload?.visits?.find((visit) => visit.kind === "client") ?? null;
  const due = deadlineState(payload?.canvas.deadline);

  const draftKey = draft ? JSON.stringify(draft.anchor) : "";
  const extraAttachments = useMemo(
    () => (shot && shot.key === draftKey && shot.attachment ? [shot.attachment] : []),
    [shot, draftKey],
  );
  const shotPending = Boolean(shot && shot.key === draftKey && shot.busy);

  // Closing the draft (posting, cancelling, switching tool) throws the crop away.
  useEffect(() => {
    if (!draft) setShot(null);
  }, [draft]);

  // Comparing is about one page's two shots; switching pages leaves it.
  useEffect(() => {
    setCompare(false);
  }, [pageId]);

  // Keep the matching card in the sidebar list in view without ever moving the
  // page itself: on a tablet the sidebar sits below the stage, so a plain
  // scrollIntoView drags the whole document to the bottom while the user is
  // still looking at the mark they just picked.
  useEffect(() => {
    if (!selectedId) return;
    const node = document.querySelector<HTMLElement>(`[data-thread="${selectedId}"]`);
    const list = node?.closest<HTMLElement>(".side-list");
    if (!node || !list) return;
    const nodeRect = node.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    if (nodeRect.top < listRect.top) list.scrollTop -= listRect.top - nodeRect.top;
    else if (nodeRect.bottom > listRect.bottom) list.scrollTop += nodeRect.bottom - listRect.bottom;
  }, [selectedId]);

  useEffect(() => {
    if (!payload) return;
    // Apply each new target; the guard only stops a payload refresh from pulling
    // the reader back to an already-opened thread.
    const openFromHash = () => {
      const id = /c=([\w-]+)/.exec(window.location.hash)?.[1];
      if (!id || id === appliedHash.current) return;
      const comment = payload.comments.find((item) => item.id === id);
      if (!comment) return;
      appliedHash.current = id;
      setSelectedId(comment.id);
      setPageId(comment.page_id);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [payload]);

  const loadEvents = useCallback(
    async (before?: string | null) => {
      setEventsBusy(true);
      try {
        const params = new URLSearchParams();
        if (token) params.set("t", token);
        if (before) params.set("before", before);
        const res = await api<{ events: EventRow[]; next: string | null }>(
          `/api/canvas/${canvasId}/events?${params.toString()}`,
        );
        setEvents((prev) => (before ? [...prev, ...res.events] : res.events));
        setEventsDone(!res.next);
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not load the history.", "error");
      } finally {
        setEventsBusy(false);
      }
    },
    [canvasId, token],
  );

  useEffect(() => {
    if (tab === "history") void loadEvents();
  }, [tab, loadEvents]);

  function jumpTo(comment: CommentRow) {
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!stage || !image) return;
    const stageRect = stage.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    const delta =
      imageRect.top - stageRect.top + comment.anchor.y * imageRect.height - stage.clientHeight / 2;
    stage.scrollTo({ top: Math.max(0, stage.scrollTop + delta), behavior: "smooth" });
  }

  function selectComment(comment: CommentRow) {
    setSelectedId(comment.id);
    // Picking a thread always opens it: a fold is a per-visit convenience.
    setCollapsedId(null);
    setDraft(null);
    setTab("feedback");
    if (comment.page_id !== pageId) {
      setPageId(comment.page_id);
      window.setTimeout(() => jumpTo(comment), 160);
      return;
    }
    jumpTo(comment);
  }

  function jumpToId(id: string) {
    const comment = visibleComments.find((item) => item.id === id);
    if (comment) selectComment(comment);
  }

  /** Dismiss the open card; the page is left clear and the pin stays put. */
  function closeComment() {
    setSelectedId(null);
    setCollapsedId(null);
  }

  async function postComment(
    body: string,
    visibility: Visibility,
    attachments: Attachment[],
    severity: Severity,
  ) {
    if (!pageId || !draft) return;
    if (!name.trim()) {
      setNameOpen(true);
      throw new Error("Add your name first");
    }
    setPosting(true);
    try {
      const res = await api<{ comment: CommentRow }>("/api/comments", {
        method: "POST",
        body: JSON.stringify({
          canvasId,
          token,
          pageId,
          anchor: draft.anchor,
          body,
          visibility,
          severity,
          attachments,
          author: { name },
          meta: viewerMeta(),
        }),
      });
      setPayload((prev) =>
        prev
          ? { ...prev, comments: [...prev.comments, { ...res.comment, replies: [] }] }
          : prev,
      );
      setDraft(null);
      setSelectedId(res.comment.id);
      // The server may have just created this guest; take the id it issued so
      // the new note is recognised as yours (edit, delete, "you" on replies).
      if (!identityKey()) void load(true);
      toast("Comment added", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not post that comment.", "error");
      throw err;
    } finally {
      setPosting(false);
    }
  }

  /** Crop what the user just marked and attach it, so the note explains itself. */
  async function captureRegion(anchor: Anchor) {
    const page = pages.find((item) => item.id === pageId);
    if (!page?.image_url) return;
    const key = JSON.stringify(anchor);
    setShot({ key, attachment: null, busy: true });
    try {
      const file = await regionShot(page.image_url, anchor);
      if (!file) {
        setShot((prev) => (prev && prev.key === key ? { ...prev, busy: false } : prev));
        return;
      }
      const attachment = await uploadImage(file);
      setShot((prev) => (prev && prev.key === key ? { key, attachment, busy: false } : prev));
    } catch {
      // A missing crop is not worth failing the comment over.
      setShot((prev) => (prev && prev.key === key ? { ...prev, busy: false } : prev));
    }
  }

  function openFeedbackMarkdown(): string {
    if (!payload) return "";
    return feedbackMarkdown({
      canvas: payload.canvas,
      pages: payload.pages,
      comments: visibleComments,
      numbers,
      canvasUrl: `${window.location.origin}${window.location.pathname}${window.location.search}`,
    });
  }

  async function copyMarkdown() {
    const count = visibleComments.filter((comment) => !comment.resolved_at).length;
    await copyToClipboard(openFeedbackMarkdown());
    toast(count ? `${count} open comments copied as Markdown` : "Markdown copied", "success");
  }

  function downloadMarkdown() {
    const slug = (payload?.canvas.name || "feedback")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const blob = new Blob([openFeedbackMarkdown()], { type: "text/markdown;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `${slug || "feedback"}-open-feedback.md`;
    link.click();
    URL.revokeObjectURL(href);
    toast("Markdown file downloaded", "success");
  }

  async function exportSheet(kind: "png" | "print") {
    if (!payload) return;
    setExporting(true);
    try {
      const options = {
        canvasName: payload.canvas.name,
        client: payload.canvas.client,
        pages: payload.pages,
        comments: visibleComments,
        numbers,
      };
      const made = kind === "png" ? await exportSheets(options) : await printSheets(options);
      toast(
        made
          ? kind === "png"
            ? `${made} sheet${made === 1 ? "" : "s"} downloaded`
            : "Print dialog opened"
          : "Nothing to export yet — mark the page first.",
        made ? "success" : "info",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not build the sheet.", "error");
    } finally {
      setExporting(false);
    }
  }

  async function uploadImage(file: File): Promise<Attachment | null> {
    const res = await uploadCapture(file, { canvasId, token });
    return { id: crypto.randomUUID(), kind: "image", url: res.imageUrl, name: file.name };
  }

  async function reply(comment: CommentRow, body: string) {
    const res = await api<{ reply: ReplyRow }>(`/api/comments/${comment.id}/replies`, {
      method: "POST",
      body: JSON.stringify({
        token,
        body,
        author: { name: name || "Reviewer" },
      }),
    });
    setPayload((prev) =>
      prev
        ? {
            ...prev,
            comments: prev.comments.map((item) =>
              item.id === comment.id
                ? { ...item, replies: [...(item.replies || []), res.reply] }
                : item,
            ),
          }
        : prev,
    );
    // Same as a new comment: a first-time guest gets its id on this response.
    if (!identityKey()) void load(true);
  }

  async function patchComment(
    comment: CommentRow,
    action: "resolve" | "reopen" | "delete" | "request-recheck" | "severity",
    extra: Record<string, unknown> = {},
  ) {
    try {
      const res = await api<{ comment: CommentRow }>(`/api/comments/${comment.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, token, version: comment.version, ...extra }),
      });
      if (action === "delete") {
        setPayload((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments.filter((item) => item.id !== comment.id),
              }
            : prev,
        );
        if (selectedId === comment.id) setSelectedId(null);
        toast("Comment deleted");
        return;
      }
      setPayload((prev) =>
        prev
          ? {
              ...prev,
              comments: prev.comments.map((item) =>
                item.id === comment.id ? { ...item, ...res.comment, replies: item.replies } : item,
              ),
            }
          : prev,
      );
      if (action === "request-recheck") {
        toast("Marked ready — the client will see it in To check", "success");
      }
      if (action === "severity") toast("Priority updated", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update that comment.", "error");
      if ((err as { status?: number }).status === 409) void load(true);
    }
  }

  async function editComment(comment: CommentRow, body: string) {
    const res = await api<{ comment: CommentRow }>(`/api/comments/${comment.id}`, {
      method: "PATCH",
      body: JSON.stringify({ action: "edit", token, body, version: comment.version }),
    });
    setPayload((prev) =>
      prev
        ? {
            ...prev,
            comments: prev.comments.map((item) =>
              item.id === comment.id ? { ...item, ...res.comment, replies: item.replies } : item,
            ),
          }
        : prev,
    );
    toast("Comment updated", "success");
  }

  async function assignComment(comment: CommentRow, assigneeUserId: string | null) {
    try {
      const res = await api<{ comment: CommentRow }>(`/api/comments/${comment.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "assign", token, assigneeUserId }),
      });
      setPayload((prev) =>
        prev
          ? {
              ...prev,
              comments: prev.comments.map((item) =>
                item.id === comment.id ? { ...item, ...res.comment, replies: item.replies } : item,
              ),
            }
          : prev,
      );
      toast(assigneeUserId ? "Assigned" : "Unassigned", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not assign that comment.", "error");
    }
  }

  async function bulk(action: BulkAction, assigneeUserId?: string) {
    const ids = Array.from(selected);
    if (!ids.length) return;
    if (action === "delete" && !window.confirm(`Delete ${ids.length} comment(s)?`)) return;
    try {
      const res = await api<{ updated: CommentRow[]; skipped: Array<{ id: string; reason: string }> }>(
        "/api/comments/bulk",
        {
          method: "POST",
          body: JSON.stringify({ canvasId, token, action, ids, assigneeUserId }),
        },
      );
      if (action === "delete") {
        const gone = new Set(ids);
        setPayload((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments.filter((item) => !gone.has(item.id)),
              }
            : prev,
        );
      } else {
        setPayload((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments.map((item) => {
                  const hit = res.updated.find((row) => row.id === item.id);
                  return hit ? { ...item, ...hit, replies: item.replies } : item;
                }),
              }
            : prev,
        );
      }
      setSelected(new Set());
      if (res.skipped.length) {
        toast(`${res.updated.length} updated · ${res.skipped.length} skipped: ${res.skipped[0].reason}`, "error");
      } else {
        toast(`${res.updated.length} updated`, "success");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update those comments.", "error");
    }
  }

  function toggleSelected(id: string, shiftKey: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastPicked.current) {
        const list = filtered.filter((comment) => comment.page_id === pageId);
        const from = list.findIndex((comment) => comment.id === lastPicked.current);
        const to = list.findIndex((comment) => comment.id === id);
        if (from >= 0 && to >= 0) {
          for (let i = Math.min(from, to); i <= Math.max(from, to); i += 1) next.add(list[i].id);
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastPicked.current = id;
  }

  async function recapture(page: PageRow | null, engine: EngineId | "auto") {
    if (!page?.url) {
      toast("This page was uploaded, not captured — there is nothing to refresh.", "error");
      return;
    }
    setRecapturing(true);
    try {
      await api(`/api/canvases/${canvasId}/pages`, {
        method: "POST",
        body: JSON.stringify({
          url: page.url,
          engine,
          replacePageId: page.id,
        }),
      });
      await load(true);
      toast("Page refreshed", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not refresh the page.", "error");
    } finally {
      setRecapturing(false);
    }
  }

  async function copyCommentLink(comment: CommentRow) {
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}#c=${comment.id}`;
    await copyToClipboard(url);
    toast("Comment link copied", "success");
  }

  async function renamePage(title: string) {
    if (!pageRename) return;
    try {
      await api(`/api/pages/${pageRename.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title }),
      });
      setPageRename(null);
      await load(true);
      toast("Page renamed", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not rename that page.", "error");
    }
  }

  async function removePage(page: PageRow) {
    const count = pages.length;
    if (count <= 1) {
      toast("A card needs at least one page.", "error");
      return;
    }
    if (!window.confirm(`Remove “${page.title || "this page"}” and its comments? You can undo for a moment.`)) {
      return;
    }
    try {
      await api(`/api/pages/${page.id}`, { method: "DELETE" });
      const remaining = pages.filter((item) => item.id !== page.id);
      setPageId(remaining[0]?.id ?? null);
      setSelectedId(null);
      setUndoPageId(page.id);
      await load(true);
      toast("Page removed", "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not remove that page.", "error");
    }
  }

  async function restorePage() {
    if (!undoPageId) return;
    const id = undoPageId;
    setUndoPageId(null);
    try {
      await api(`/api/pages/${id}/restore`, { method: "POST" });
      await load(true);
      setPageId(id);
      toast("Page restored", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not restore that page.", "error");
    }
  }

  async function reorderPages(ids: string[]) {
    try {
      await api(`/api/canvases/${canvasId}/pages/order`, {
        method: "PATCH",
        body: JSON.stringify({ ids }),
      });
      await load(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not reorder the pages.", "error");
    }
  }

  function movePage(page: PageRow, direction: -1 | 1) {
    const index = pages.findIndex((item) => item.id === page.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= pages.length) return;
    const ids = pages.map((item) => item.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void reorderPages(ids);
  }

  function dropPage(overId: string) {
    if (!dragId || dragId === overId) return;
    const ids = pages.map((page) => page.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(overId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    setDragId(null);
    void reorderPages(ids);
  }

  async function setStatus(value: string | null) {
    setStatusBusy(true);
    try {
      const res = await api<{ canvas: CanvasPayload["canvas"] }>(`/api/canvases/${canvasId}`, {
        method: "PATCH",
        body: JSON.stringify({ statusOverride: value, token }),
      });
      setPayload((prev) => (prev ? { ...prev, canvas: { ...prev.canvas, ...res.canvas } } : prev));
      toast(value ? `Status set to ${STATUS_LABELS[value as CanvasStatus]}` : "Status is automatic again", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not change the status.", "error");
    } finally {
      setStatusBusy(false);
    }
    void load(true);
  }

  async function archive(next: boolean) {
    setStatusBusy(true);
    try {
      await api(`/api/canvases/${canvasId}`, {
        method: "PATCH",
        body: JSON.stringify({ archived: next, token }),
      });
      toast(next ? "Card archived" : "Card restored", "success");
      await load(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not archive this card.", "error");
    } finally {
      setStatusBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="canvas-shell" style={{ alignItems: "center", justifyContent: "center" }}>
        <span className="spinner" />
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="canvas-shell" style={{ alignItems: "center", justifyContent: "center" }}>
        <div className="empty" style={{ maxWidth: 460 }}>
          <span className="empty-icon">
            <MessageSquare size={20} />
          </span>
          <h3>This review link isn’t available</h3>
          <p>{error || "The link may have expired or been deleted."}</p>
          <Link href="/" className="btn">
            Go to canvases
          </Link>
          <Toaster />
        </div>
      </div>
    );
  }

  const { canvas, viewer } = payload;
  const status = canvas.status || (canvas.archived_at ? "archived" : "draft");

  return (
    <div className="canvas-shell">
      <header className="canvas-top">
        <button type="button" className="icon-btn" onClick={() => router.push("/")} title="All canvases">
          <ArrowLeft size={16} />
        </button>
        <div className="canvas-title">
          <strong className="truncate">{canvas.name}</strong>
          <span className="truncate">
            {[canvas.client, hostOf(canvas.source_url)].filter(Boolean).join(" · ") || "Uploaded image"}
          </span>
        </div>

        <div className="grow" />

        <span className={`status-pill is-${status}`}>{STATUS_LABELS[status]}</span>
        {viewer.canManage && (
          <select
            className="select select-sm status-select"
            value={canvas.status_override || ""}
            disabled={statusBusy}
            onChange={(event) => {
              const value = event.target.value;
              event.currentTarget.value = canvas.status_override || "";
              if (value === "__archive") void archive(true);
              else if (value === "__restore") void archive(false);
              else void setStatus(value || null);
            }}
            title="Card status"
          >
            {STATUS_CHOICES.map((choice) => (
              <option key={choice.id || "auto"} value={choice.id}>
                {choice.label}
              </option>
            ))}
            <option value="__archive">{canvas.archived_at ? "Restore card" : "Archive card"}</option>
          </select>
        )}

        {due.state !== "none" && (
          <span className={`pill deadline is-${due.state}`} title={canvas.deadline || ""}>
            {due.label}
          </span>
        )}

        {Boolean(payload.presence?.length) && (
          <div className="presence" title="Viewing now">
            {payload.presence!.slice(0, 3).map((person) => (
              <span
                key={person.name}
                className="avatar"
                style={{ background: tintFor(person.name) }}
                title={`${person.name} is here`}
              >
                {initials(person.name)}
              </span>
            ))}
            {payload.presence!.length > 3 && (
              <span className="tiny muted">+{payload.presence!.length - 3}</span>
            )}
          </div>
        )}

        {viewer.isTeam && clientVisit && (
          <span className="pill pill-ghost client-seen" title={`Last opened ${clientVisit.last_seen_at}`}>
            <Eye size={11} /> Client {relativeShort(clientVisit.last_seen_at)}
          </span>
        )}

        <div className="page-tabs">
          {pages.map((page, index) => {
            const pageOpen = visibleComments.filter(
              (comment) => comment.page_id === page.id && !comment.resolved_at,
            ).length;
            return (
              <div
                key={page.id}
                className={`page-tab-item${page.id === pageId ? " is-active" : ""}`}
                draggable={viewer.canEdit}
                onDragStart={() => setDragId(page.id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => dropPage(page.id)}
              >
                <button
                  type="button"
                  className="page-tab"
                  title={page.url || page.title || `Page ${index + 1}`}
                  onClick={() => {
                    setPageId(page.id);
                    setDraft(null);
                  }}
                >
                  {page.title || hostOf(page.url) || `Page ${index + 1}`}
                  {pageOpen > 0 && <span className="tab-count">{pageOpen}</span>}
                </button>
                <PageTabMenu
                  title={page.title || `Page ${index + 1}`}
                  index={index}
                  count={pages.length}
                  canEdit={viewer.canEdit}
                  canRecapture={Boolean(page.url)}
                  onRename={() => setPageRename({ id: page.id, title: page.title || "" })}
                  onDelete={() => void removePage(page)}
                  onMove={(direction) => movePage(page, direction)}
                  onRecapture={() => void recapture(page, "auto")}
                />
              </div>
            );
          })}
          {viewer.canEdit && (
            <button type="button" className="page-tab add" onClick={() => setAddOpen(true)}>
              <Plus size={12} style={{ verticalAlign: "-1px" }} /> Page
            </button>
          )}
        </div>

        <div className="segmented segmented-sm">
          <button
            type="button"
            className={tool === "browse" ? "is-active" : ""}
            onClick={() => setTool("browse")}
          >
            Browse
          </button>
          <button
            type="button"
            className={tool !== "browse" ? "is-active" : ""}
            onClick={() => setTool("pin")}
          >
            Comment
          </button>
        </div>

        {mode === "snapshot" && (activePage?.history?.length ?? 0) > 0 && (
          <button
            type="button"
            className={`btn btn-sm${compare ? " btn-accent" : ""}`}
            onClick={() => setCompare((prev) => !prev)}
            title="Wipe between this capture and the one before it"
          >
            <Columns2 size={13} />
            {compare ? "Comments" : "Compare"}
          </button>
        )}

        <select
          className="select recapture"
          value=""
          disabled={exporting}
          onChange={(event) => {
            const value = event.target.value as "png" | "print" | "";
            event.currentTarget.value = "";
            if (value) void exportSheet(value);
          }}
          title="Export the marked pages"
        >
          <option value="">{exporting ? "Building…" : "Export…"}</option>
          <option value="png">Review sheet (PNG)</option>
          <option value="print">Print / Save as PDF</option>
        </select>

        {viewer.canEdit && activePage?.url && (
          <select
            className="select recapture"
            value=""
            disabled={recapturing}
            onChange={(e) => {
              const value = e.target.value as EngineId | "auto" | "";
              e.currentTarget.value = "";
              if (value) void recapture(activePage, value);
            }}
            title="Re-capture this page"
          >
            <option value="">{recapturing ? "Refreshing…" : "Re-capture…"}</option>
            <option value="auto">Auto</option>
            <option value="builtin">Our engine</option>
            <option value="microlink">Microlink</option>
            <option value="mshots">mShots</option>
          </select>
        )}

        <button type="button" className="btn btn-sm" onClick={() => setShareOpen(true)}>
          Share
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setApprovalOpen(true)}>
          <Check size={13} />
          Finish review
        </button>
      </header>

      {canvas.archived_at && (
        <div className="banner banner-warn">
          <X size={13} />
          This card is archived. The review link still works — restore it to bring it back to the list.
        </div>
      )}

      {canvas.comments_paused && (
        <div className="banner banner-warn">
          <X size={13} />
          Comments are paused on this canvas. Approvals still work.
        </div>
      )}

      {undoPageId && (
        <div className="banner banner-info">
          Page removed with its comments.
          <button type="button" className="btn btn-sm" onClick={() => void restorePage()}>
            Undo
          </button>
          <button type="button" className="icon-btn" onClick={() => setUndoPageId(null)} aria-label="Dismiss">
            <X size={13} />
          </button>
        </div>
      )}

      {latestApproval && (
        <div className={`banner ${latestApproval.decision === "approved" ? "banner-ok" : "banner-warn"}`}>
          <Check size={13} />
          {latestApproval.decision === "approved" ? "Approved" : "Changes requested"} by{" "}
          <strong>{latestApproval.reviewer_name}</strong>
          {latestApproval.note ? ` — ${latestApproval.note}` : ""}
        </div>
      )}

      <div className="canvas-main">
        <div className="stage-wrap">
          <div className="stage" ref={stageRef}>
            <div className="stage-inner">
              {!activePage ? (
                <div className="empty" style={{ margin: "60px auto", maxWidth: 480 }}>
                  <span className="empty-icon">
                    <Plus size={20} />
                  </span>
                  <h3>No pages yet</h3>
                  <p>Capture a page to start collecting feedback.</p>
                </div>
              ) : compare && activePage && activePage.history?.length ? (
                <CompareStage page={activePage} onClose={() => setCompare(false)} />
              ) : mode === "live" ? (
                <LiveStage
                  page={activePage}
                  comments={activeComments}
                  numbers={numbers}
                  tool={tool}
                  pending={draft?.anchor ?? null}
                  selectedId={selectedId}
                  onSelect={(id) => setSelectedId(id)}
                  onCreate={(anchor: Anchor) => {
                    if (!viewer.canComment) {
                      toast("Comments are paused on this canvas.", "error");
                      return;
                    }
                    setSelectedId(null);
                    setDraft({ anchor });
                  }}
                  onUseSnapshot={() => {
                    setPageId(activePage.id);
                    toast("Showing the captured image instead.", "info");
                  }}
                />
              ) : (
                <SnapshotStage
                  page={activePage}
                  comments={marksHidden ? [] : activeComments}
                  numbers={numbers}
                  tool={tool}
                  draft={draft?.anchor ?? null}
                  selectedId={selectedId}
                  imageRef={imageRef}
                  onDraft={(anchor) => {
                    if (!viewer.canComment) {
                      toast("Comments are paused on this canvas.", "error");
                      return;
                    }
                    if (draft) draftHistory.current.push(draft.anchor);
                    setSelectedId(null);
                    setDraft({ anchor });
                    void captureRegion(anchor);
                  }}
                  onSelect={(id) => {
                    setDraft(null);
                    setSelectedId(id);
                    setCollapsedId(null);
                  }}
                />
              )}
            </div>
            {/* The note floats beside its own mark — left of it, or above it — so the
                marked area stays visible while the comment is written and read. It has
                to live inside the stage's scroller: it is placed in that element's
                scroll space, and anywhere else it drifts by the scroll distance. */}
            {mode === "snapshot" && !compare && (draft || selectedComment) && (
              <AnchorPopover
                anchor={(draft?.anchor ?? selectedComment?.anchor) as Anchor}
                stageRef={stageRef}
                imageRef={imageRef}
                thread={!draft}
              >
                {draft ? (
                  <Composer
                    canTeam={viewer.isTeam}
                    posting={posting}
                    onSubmit={postComment}
                    onUpload={uploadImage}
                    onCancel={cancelDraft}
                    extraAttachments={extraAttachments}
                    pendingShot={shotPending}
                    people={payload.people}
                    canvasId={canvasId}
                    token={token}
                  />
                ) : selectedComment ? (
                  <ThreadPanel
                    comment={selectedComment}
                    number={numbers.get(selectedComment.id) ?? 0}
                    viewer={viewer}
                    authorId={identityKey()}
                    people={payload.people}
                    numberOf={(id) => numbers.get(id)}
                    numberToId={numberToId}
                    onJump={jumpToId}
                    canAssign={viewer.canAssign}
                    onAssign={(userId) => void assignComment(selectedComment, userId)}
                    canComment={viewer.canComment}
                    collapsed={collapsedId === selectedComment.id}
                    onToggleCollapse={() =>
                      setCollapsedId((prev) => (prev === selectedComment.id ? null : selectedComment.id))
                    }
                    onClose={closeComment}
                    onReply={(body) => reply(selectedComment, body)}
                    onResolve={() =>
                      void patchComment(selectedComment, selectedComment.resolved_at ? "reopen" : "resolve")
                    }
                    onReopen={() => void patchComment(selectedComment, "reopen")}
                    onRecheck={() => void patchComment(selectedComment, "request-recheck")}
                    onSeverity={(severity) => void patchComment(selectedComment, "severity", { severity })}
                    onEdit={(body) => editComment(selectedComment, body)}
                    canManage={viewer.isTeam}
                    onDelete={() => void patchComment(selectedComment, "delete")}
                    onCopyLink={() => void copyCommentLink(selectedComment)}
                  />
                ) : null}
              </AnchorPopover>
            )}

          </div>

          {mode === "snapshot" && !compare && !marksHidden && activeComments.length > 0 && (
            <div className="rail" aria-hidden>
              {activeComments.map((comment) => (
                <button
                  key={comment.id}
                  type="button"
                  className={`rail-dot${selectedId === comment.id ? " is-selected" : ""}${comment.resolved_at ? " is-resolved" : ""}`}
                  data-sev={comment.severity || "fix"}
                  style={{ top: `${Math.min(0.985, Math.max(0.015, comment.anchor.y)) * 100}%` }}
                  onClick={() => selectComment(comment)}
                  title={`Comment ${numbers.get(comment.id) ?? ""}`}
                />
              ))}
            </div>
          )}

          {mode === "snapshot" && !compare && activePage && (
            <div className="tools" data-stage-overlay>
              {TOOL_BUTTONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`tool${tool === item.id ? " is-active" : ""}`}
                  aria-pressed={tool === item.id}
                  onClick={() => {
                    setTool(item.id);
                    cancelDraft();
                  }}
                  title={`${item.label} — ${item.hint} (${TOOL_SHORTCUTS[item.id]})`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
              <div className="tool-sep" />
              <button
                type="button"
                className={`tool${marksHidden ? " is-active" : ""}`}
                aria-pressed={marksHidden}
                onClick={() => setMarksHidden((prev) => !prev)}
                title={marksHidden ? "Show the marks again" : "Hide marks without deleting them"}
              >
                {marksHidden ? <Eye size={14} /> : <EyeOff size={14} />}
                <span>{marksHidden ? "Show marks" : "Hide marks"}</span>
              </button>
            </div>
          )}

          {mode === "snapshot" && !compare && !draft && (
            <div className="tool-hint" data-stage-overlay>
              {TOOL_HINTS[tool]}
            </div>
          )}

          {mode === "live" && draft && (
            <div className="dock">
              <div className="dock-head">
                <MessageSquare size={13} />
                New comment
                <div className="grow" />
                <button type="button" className="icon-btn" onClick={cancelDraft}>
                  <X size={13} />
                </button>
              </div>
              <Composer
                canTeam={viewer.isTeam}
                posting={posting}
                onSubmit={postComment}
                onUpload={uploadImage}
                onCancel={cancelDraft}
                people={payload.people}
                canvasId={canvasId}
                token={token}
              />
            </div>
          )}

          {mode === "live" && !draft && selectedComment && (
            <div className="dock">
              <ThreadPanel
                comment={selectedComment}
                number={numbers.get(selectedComment.id) ?? 0}
                viewer={viewer}
                authorId={identityKey()}
                people={payload.people}
                numberOf={(id) => numbers.get(id)}
                numberToId={numberToId}
                onJump={jumpToId}
                canAssign={viewer.canAssign}
                onAssign={(userId) => void assignComment(selectedComment, userId)}
                canComment={viewer.canComment}
                collapsed={collapsedId === selectedComment.id}
                onToggleCollapse={() =>
                  setCollapsedId((prev) => (prev === selectedComment.id ? null : selectedComment.id))
                }
                onClose={closeComment}
                onReply={(body) => reply(selectedComment, body)}
                onResolve={() =>
                  void patchComment(selectedComment, selectedComment.resolved_at ? "reopen" : "resolve")
                }
                onReopen={() => void patchComment(selectedComment, "reopen")}
                onRecheck={() => void patchComment(selectedComment, "request-recheck")}
                onSeverity={(severity) => void patchComment(selectedComment, "severity", { severity })}
                onEdit={(body) => editComment(selectedComment, body)}
                canManage={viewer.isTeam}
                onDelete={() => void patchComment(selectedComment, "delete")}
                onCopyLink={() => void copyCommentLink(selectedComment)}
              />
            </div>
          )}

        </div>

        <ThreadSidebar
          pages={pages}
          comments={filtered}
          numbers={numbers}
          filter={filter}
          onFilter={setFilter}
          selectedId={selectedId}
          onSelect={(id) => {
            const comment = visibleComments.find((item) => item.id === id);
            if (comment) selectComment(comment);
          }}
          activePageId={pageId}
          onPageChange={(id) => {
            setPageId(id);
            setDraft(null);
            setTab("feedback");
          }}
          canComment={viewer.canComment}
          viewer={viewer}
          name={name}
          authorId={identityKey()}
          canRename={!viewer.user}
          onRename={() => setNameOpen(true)}
          onResolve={(comment) =>
            void patchComment(comment, comment.resolved_at ? "reopen" : "resolve")
          }
          onDelete={(comment) => void patchComment(comment, "delete")}
          onRecheck={(comment) => void patchComment(comment, "request-recheck")}
          onShare={() => setShareOpen(true)}
          onCopyMarkdown={() => void copyMarkdown()}
          onDownloadMarkdown={downloadMarkdown}
          tab={tab}
          onTab={setTab}
          events={events}
          eventsDone={eventsDone}
          eventsBusy={eventsBusy}
          onLoadMore={() => {
            const last = events[events.length - 1];
            void loadEvents(last?.created_at || null);
          }}
          previousVisit={previousVisit}
          selected={selected}
          onToggleSelected={toggleSelected}
          onBulk={(action) => void bulk(action)}
          onAssignSelected={(userId) => void bulk("assign", userId)}
          onClearSelected={() => setSelected(new Set())}
        />
      </div>

      {/* Both dialogs are full-screen overlays, so they must only exist while open:
          mounting them permanently leaves an invisible layer that eats every click. */}
      {shareOpen && (
        <ShareDialog
          canvas={canvas}
          viewer={viewer}
          token={token}
          onClose={() => setShareOpen(false)}
          onUpdated={(patch) =>
            setPayload((prev) => (prev ? { ...prev, canvas: { ...prev.canvas, ...patch } } : prev))
          }
        />
      )}

      {approvalOpen && (
        <ApprovalDialog
          canvasId={canvasId}
          token={token}
          name={name}
          blockers={openBlockers}
          canOverride={viewer.canManage}
          onClose={() => setApprovalOpen(false)}
          onDone={() => {
            setApprovalOpen(false);
            void load(true);
          }}
        />
      )}

      {addOpen && (
        <AddPageDialog
          canvasId={canvasId}
          onClose={() => setAddOpen(false)}
          onAdded={(id) => {
            setAddOpen(false);
            setPageId(id);
            void load(true);
          }}
        />
      )}

      <NameDialog
        open={nameOpen}
        initial={name}
        onClose={() => setNameOpen(false)}
        onSave={(value) => {
          setName(value);
          setNameOpen(false);
        }}
      />

      <NameDialog
        open={Boolean(pageRename)}
        initial={pageRename?.title || ""}
        title="Rename this page"
        description="The tab and the review sheet both use this name."
        label="Page name"
        placeholder="Home, Pricing, Checkout…"
        confirm="Save name"
        maxLength={120}
        onClose={() => setPageRename(null)}
        onSave={(value) => void renamePage(value)}
      />

      <Toaster />
    </div>
  );
}

/** "2h ago" without the word "ago" inside a pill. */
function relativeShort(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return "seen";
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "here now";
  if (minutes < 60) return `seen ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `seen ${hours}h`;
  return `seen ${Math.round(hours / 24)}d`;
}
