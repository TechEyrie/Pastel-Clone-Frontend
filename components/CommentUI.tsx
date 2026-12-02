"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  CheckCheck,
  ChevronDown,
  Eye,
  Link2,
  MessageSquare,
  Paperclip,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { initials, relativeTime, tintFor } from "@/lib/format";
import { toast } from "@/lib/toast";
import { SEVERITY_LABELS } from "@/lib/ui";
import type { Attachment, CommentRow, PersonRef, Severity, Visibility } from "@/lib/types";
import type { Viewer } from "@/lib/types";

const SEVERITIES: Severity[] = ["blocker", "fix", "nit"];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Body text is always rendered as text. `@Name` and `#3` become chips by
 * splitting the string into React nodes — there is no HTML path, so a comment
 * cannot inject markup.
 */
function RichText({
  text,
  people,
  numberToId,
  onJump,
}: {
  text: string;
  people: PersonRef[];
  /** Reverse of the per-page numbering, so #3 can find its comment. */
  numberToId?: Map<number, string>;
  onJump?: (id: string) => void;
}): ReactNode {
  const names = people
    .map((person) => person.name)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (!names.length && !/#\d/.test(text)) return text;

  const parts: string[] = ["#\\d{1,3}"];
  if (names.length) parts.push(`@(?:${names.map(escapeRegExp).join("|")})`);
  const pattern = new RegExp(`(${parts.join("|")})`, "gi");

  const out: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("#")) {
      const id = numberToId?.get(Number(token.slice(1))) || "";
      out.push(
        id && onJump ? (
          <button
            key={`c${key++}`}
            type="button"
            className="inline-ref"
            title="Go to that comment"
            onClick={() => onJump(id)}
          >
            {token}
          </button>
        ) : (
          <span key={`c${key++}`} className="inline-ref is-static">
            {token}
          </span>
        ),
      );
    } else {
      out.push(
        <span key={`m${key++}`} className="inline-mention">
          {token}
        </span>,
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Composer({
  canTeam,
  posting,
  onSubmit,
  onUpload,
  onCancel,
  compact = false,
  placeholder = "Type your comment here…",
  extraAttachments,
  pendingShot = false,
  people = [],
  canvasId,
  token,
}: {
  canTeam: boolean;
  posting: boolean;
  onSubmit: (
    body: string,
    visibility: Visibility,
    attachments: Attachment[],
    severity: Severity,
  ) => Promise<void> | void;
  onUpload?: (file: File) => Promise<Attachment | null>;
  onCancel?: () => void;
  compact?: boolean;
  placeholder?: string;
  /** Attachments prepared for the user — the cropped region of the marked area. */
  extraAttachments?: Attachment[];
  /** The crop is still being prepared, so posting now would leave it behind. */
  pendingShot?: boolean;
  people?: PersonRef[];
  canvasId?: string;
  token?: string;
}) {
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("everyone");
  const [severity, setSeverity] = useState<Severity>("fix");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [uploading, setUploading] = useState(false);
  const [mention, setMention] = useState<{ query: string; start: number; index: number } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const removed = useRef<Set<string>>(new Set());

  const [sending, setSending] = useState(false);
  const canPost = (text.trim() || attachments.length > 0) && !posting && !sending && !pendingShot;

  const matches = useMemo(() => {
    if (!mention) return [];
    const needle = mention.query.toLowerCase();
    return people
      .filter((person) => person.name.toLowerCase().includes(needle))
      .slice(0, 6);
  }, [mention, people]);

  useEffect(() => {
    area.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!extraAttachments?.length) return;
    setAttachments((prev) => {
      const seen = new Set(prev.map((item) => item.id));
      const add = extraAttachments.filter(
        (item) => !seen.has(item.id) && !removed.current.has(item.id),
      );
      return add.length ? [...prev, ...add] : prev;
    });
  }, [extraAttachments]);

  /** Find the `@token` immediately before the caret, if there is one. */
  function detectMention(value: string, caret: number): void {
    const before = value.slice(0, caret);
    const match = /(^|\s)@([A-Za-z0-9._-]{1,40})$/.exec(before);
    if (!match) {
      setMention(null);
      return;
    }
    setMention({
      query: match[2],
      start: caret - match[2].length - 1,
      index: mention && mention.query === match[2] ? mention.index : 0,
    });
  }

  function applyMention(person: PersonRef): void {
    if (!mention) return;
    const caret = area.current?.selectionStart ?? text.length;
    const insert = `@${person.name} `;
    const next = `${text.slice(0, mention.start)}${insert}${text.slice(caret)}`;
    setText(next);
    setMention(null);
    window.setTimeout(() => {
      area.current?.focus({ preventScroll: true });
      const at = mention.start + insert.length;
      area.current?.setSelectionRange(at, at);
    }, 0);
  }

  async function submit() {
    if (!canPost) return;
    setSending(true);
    try {
      await onSubmit(text.trim(), canTeam ? visibility : "everyone", attachments, severity);
      setText("");
      setAttachments([]);
      setLinkOpen(false);
      setMention(null);
      setSeverity("fix");
    } catch {
      /* keep the draft so nothing is lost */
    } finally {
      setSending(false);
    }
  }

  async function pick(file: File) {
    if (!onUpload) return;
    if (!file.type.startsWith("image/")) {
      toast("Attach an image or paste a link.", "error");
      return;
    }
    setUploading(true);
    try {
      const attachment = await onUpload(file);
      if (attachment) setAttachments((prev) => [...prev, attachment]);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Upload failed.", "error");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="composer">
      <textarea
        ref={area}
        className="popover-input"
        style={compact ? { minHeight: 56, fontSize: 13 } : undefined}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          detectMention(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (mention && matches.length) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setMention((prev) =>
                prev
                  ? { ...prev, index: (prev.index + step + matches.length) % matches.length }
                  : prev,
              );
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              applyMention(matches[Math.min(mention.index, matches.length - 1)]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setMention(null);
              return;
            }
          }
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            void submit();
          }
          if (e.key === "Escape" && !mention && onCancel) onCancel();
        }}
      />

      {mention && matches.length > 0 && (
        <div className="mention-pop" role="listbox" aria-label="Mention someone">
          {matches.map((person, index) => (
            <button
              key={person.id}
              type="button"
              role="option"
              aria-selected={index === Math.min(mention.index, matches.length - 1)}
              className={index === Math.min(mention.index, matches.length - 1) ? "is-active" : ""}
              onMouseDown={(event) => {
                event.preventDefault();
                applyMention(person);
              }}
            >
              <span className="avatar" style={{ background: tintFor(person.name) }}>
                {initials(person.name)}
              </span>
              <span className="truncate">{person.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="severity-row" role="group" aria-label="How important is this?">
        {SEVERITIES.map((value) => (
          <button
            key={value}
            type="button"
            className={`sev-pill is-${value}${severity === value ? " is-active" : ""}`}
            aria-pressed={severity === value}
            onClick={() => setSeverity(value)}
            title={
              value === "blocker"
                ? "Stops the launch"
                : value === "fix"
                  ? "Should be fixed this round"
                  : "Nice to have"
            }
          >
            {SEVERITY_LABELS[value]}
          </button>
        ))}
      </div>

      {(attachments.length > 0 || pendingShot) && (
        <div className="row" style={{ padding: "0 12px 8px", flexWrap: "wrap", gap: 6 }}>
          {pendingShot && (
            <span className="attach-chip is-pending">
              <span className="spinner" style={{ width: 9, height: 9 }} />
              Cropping the marked area…
            </span>
          )}
          {attachments.map((attachment) => (
            <span className="attach-chip" key={attachment.id}>
              <Paperclip size={11} />
              <span className="truncate" style={{ maxWidth: 130 }}>
                {attachment.name || "Attachment"}
              </span>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 18, height: 18 }}
                onClick={() => {
                  removed.current.add(attachment.id);
                  setAttachments((prev) => prev.filter((item) => item.id !== attachment.id));
                }}
                aria-label="Remove attachment"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      {linkOpen && (
        <div className="row" style={{ padding: "0 12px 8px", gap: 6 }}>
          <input
            className="input"
            style={{ height: 30, fontSize: 12 }}
            placeholder="https://figma.com/file/…"
            value={linkValue}
            onChange={(e) => setLinkValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && linkValue.trim()) {
                e.preventDefault();
                const url = linkValue.trim();
                if (!/^https?:\/\//i.test(url)) {
                  toast("Links must start with http(s)://", "error");
                  return;
                }
                setAttachments((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    kind: "link",
                    url,
                    name: url.replace(/^https?:\/\//, "").slice(0, 40),
                  },
                ]);
                setLinkValue("");
                setLinkOpen(false);
              }
            }}
          />
        </div>
      )}

      <div className="popover-foot">
        {canTeam ? (
          <span className="seenby">
            <Eye size={13} />
            Seen by
            <span className="segmented">
              <button
                type="button"
                className={visibility === "everyone" ? "is-active" : ""}
                onClick={() => setVisibility("everyone")}
              >
                Everyone
              </button>
              <button
                type="button"
                className={visibility === "team" ? "is-active" : ""}
                onClick={() => setVisibility("team")}
              >
                Team
              </button>
            </span>
          </span>
        ) : (
          <span className="seenby">
            <Eye size={13} /> Visible to the team
          </span>
        )}

        <div className="grow" />

        {onCancel && (
          <button type="button" className="icon-btn" title="Cancel" onClick={onCancel}>
            <X size={14} />
          </button>
        )}

        <button
          type="button"
          className="icon-btn"
          title="Attach a link"
          onClick={() => setLinkOpen((prev) => !prev)}
        >
          <Link2 size={14} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Attach an image"
          onClick={() => fileInput.current?.click()}
          disabled={uploading || !onUpload}
        >
          {uploading ? <span className="spinner" /> : <Paperclip size={14} />}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void pick(file);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="btn btn-accent btn-sm"
          onClick={() => void submit()}
          disabled={!canPost}
          title="Post (⌘↵)"
        >
          {posting || sending ? <span className="spinner" /> : <Send size={13} />}
        </button>
      </div>
      {/* Kept so the composer knows where its uploads belong. */}
      <span hidden data-canvas={canvasId || ""} data-token={token || ""} />
    </div>
  );
}

export function ThreadPanel({
  comment,
  number,
  viewer,
  authorId,
  canComment,
  onReply,
  onResolve,
  onReopen,
  onRecheck,
  onDelete,
  onCopyLink,
  onEdit,
  onSeverity,
  people = [],
  numberOf,
  numberToId,
  onJump,
  canManage = false,
  canAssign = false,
  onAssign,
  posting = false,
  collapsed = false,
  onToggleCollapse,
  onClose,
}: {
  comment: CommentRow;
  number: number;
  viewer: Viewer;
  authorId: string;
  canComment: boolean;
  onReply: (body: string) => Promise<void> | void;
  onResolve: () => void;
  onReopen: () => void;
  onRecheck?: () => void;
  onDelete: () => void;
  onCopyLink?: () => void;
  onEdit?: (body: string) => Promise<void> | void;
  onSeverity?: (severity: Severity) => void;
  people?: PersonRef[];
  numberOf?: (id: string) => number | undefined;
  numberToId?: Map<number, string>;
  onJump?: (id: string) => void;
  /** Editor or manager: they are the ones who fix things and ask for a recheck. */
  canManage?: boolean;
  canAssign?: boolean;
  onAssign?: (userId: string | null) => void;
  posting?: boolean;
  /** Folded down to its header, so the card stops covering the page under it. */
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  /** Dismiss the card completely and leave the page clear to browse. */
  onClose?: () => void;
}) {
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [savingEdit, setSavingEdit] = useState(false);
  const replyBox = useRef<HTMLTextAreaElement>(null);
  const replyList = useRef<HTMLDivElement>(null);
  const isMine =
    (Boolean(comment.author_user_id) && comment.author_user_id === authorId) ||
    (Boolean(comment.author_guest_id) && comment.author_guest_id === authorId) ||
    (!comment.author_user_id && !comment.author_guest_id && comment.author_key === authorId);
  const canEdit = isMine || viewer.canManage;
  const resolved = Boolean(comment.resolved_at);
  const attachments = comment.attachments || [];
  const meta = (comment as CommentRow & { meta?: Record<string, string> }).meta || {};
  const severity = comment.severity || "fix";
  const seen = comment.seen_by || [];
  const backlinks = (comment.referenced_by || [])
    .map((id) => ({ id, number: numberOf?.(id) }))
    .filter((item) => item.number);
  const replies = comment.replies || [];
  const replyCount = replies.length;
  // The payload's viewer is the server's word on who this is; the identity cache
  // can lag a request behind (a first-time guest gets its id on that response).
  const viewerId = viewer.user?.id || viewer.guest?.id || authorId;

  // The box grows with what is typed instead of scrolling a single line, and
  // starts short so a quiet thread stays compact.
  useEffect(() => {
    const node = replyBox.current;
    if (!node) return;
    node.style.height = "auto";
    const full = node.scrollHeight;
    node.style.height = `${Math.min(120, full)}px`;
    // Only scroll once the text really is taller than the box; otherwise
    // Windows draws a scrollbar with arrow buttons in a one-line field.
    node.style.overflowY = full > 120 ? "auto" : "hidden";
  }, [reply]);

  // A new reply from anyone lands at the bottom; keep it in view.
  useEffect(() => {
    const node = replyList.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [replyCount, collapsed]);

  async function send() {
    const text = reply.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onReply(text);
      setReply("");
    } catch (error) {
      // Keep the draft: a failed reply is usually a dropped connection.
      toast(error instanceof Error ? error.message : "Could not send that reply.", "error");
    } finally {
      setSending(false);
    }
  }

  async function saveEdit() {
    const text = draft.trim();
    if (!text || !onEdit) return;
    setSavingEdit(true);
    try {
      await onEdit(text);
      setEditing(false);
    } catch {
      /* keep the draft */
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className={`thread-panel${collapsed ? " is-collapsed" : ""}`}>
      <div className="pop-thread-head">
        <span
          className="pin-static"
          data-team={comment.visibility === "team" ? "1" : "0"}
          data-recheck={!resolved && comment.recheck_at ? "1" : "0"}
          data-sev={severity}
        >
          {number}
        </span>
        <span className="avatar" style={{ background: tintFor(comment.author_name) }}>
          {initials(comment.author_name)}
        </span>
        <div className="grow" style={{ minWidth: 0 }}>
          <strong className="thread-name" style={{ fontSize: 12.5 }}>
            {comment.author_name}
          </strong>
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            className="icon-btn"
            title={collapsed ? "Expand this comment" : "Minimize this comment"}
            aria-expanded={!collapsed}
            onClick={onToggleCollapse}
          >
            <ChevronDown size={14} className={`chevron${collapsed ? " is-flipped" : ""}`} />
          </button>
        )}
        {canManage && !resolved && !comment.recheck_at && onRecheck && (
          <button
            type="button"
            className="icon-btn"
            title="Mark ready for the client to check"
            onClick={onRecheck}
          >
            <CheckCheck size={14} />
          </button>
        )}
        {isMine && onEdit && !editing && !collapsed && (
          <button
            type="button"
            className="icon-btn"
            title="Edit your comment"
            onClick={() => {
              setDraft(comment.body);
              setEditing(true);
            }}
          >
            <Pencil size={14} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          title={resolved ? "Reopen" : "Resolve"}
          onClick={onResolve}
        >
          {resolved ? <RotateCcw size={14} /> : <Check size={14} />}
        </button>
        {canEdit && (
          <button type="button" className="icon-btn" title="Delete" onClick={onDelete}>
            <Trash2 size={14} />
          </button>
        )}
        {onClose && (
          <button
            type="button"
            className="icon-btn thread-close"
            title="Close this comment"
            aria-label="Close this comment"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        )}
        {/* Priority, age and the status pills get the card's full width on their
            own line: squeezed beside the name in this narrow header they broke
            "Should fix" and "2m ago" in half. */}
        <div className="thread-sub">
          <span className={`sev-tag is-${severity}`}>{SEVERITY_LABELS[severity]}</span>
          <span className="thread-time">{relativeTime(comment.created_at)}</span>
          {comment.visibility === "team" && <span className="pill pill-team">Team</span>}
          {!resolved && comment.recheck_at && <span className="pill pill-go">Ready to check</span>}
          {resolved && <span className="pill pill-ok">Resolved</span>}
          {replyCount > 0 && (
            <span className="pill pill-ghost" title={`${replyCount} ${replyCount === 1 ? "reply" : "replies"}`}>
              <MessageSquare size={10} />
              {replyCount}
            </span>
          )}
          {comment.edited_at && <span className="tiny muted">edited</span>}
        </div>
      </div>

      {collapsed && (
        <button
          type="button"
          className="thread-peek"
          onClick={onToggleCollapse}
          title="Expand this comment"
        >
          <span className="peek-text">{comment.body}</span>
          {replyCount > 0 && (
            <span className="pill pill-ghost">
              <MessageSquare size={10} />
              {replyCount}
            </span>
          )}
          <ChevronDown size={13} className="chevron is-flipped" />
        </button>
      )}

      {editing ? (
        <div className="edit-block">
          <textarea
            className="textarea"
            value={draft}
            autoFocus
            maxLength={4000}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setEditing(false);
                setDraft(comment.body);
              }
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void saveEdit();
              }
            }}
          />
          <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setEditing(false);
                setDraft(comment.body);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void saveEdit()}
              disabled={!draft.trim() || savingEdit || draft.trim() === comment.body}
            >
              {savingEdit ? <span className="spinner" /> : <Check size={12} />}
              Save
            </button>
          </div>
        </div>
      ) : (
        <div className="pop-thread-body">
          <RichText text={comment.body} people={people} numberToId={numberToId} onJump={onJump} />
        </div>
      )}

      {onSeverity && canEdit && !resolved && (
        <div className="thread-sev" role="group" aria-label="Priority">
          {SEVERITIES.map((value) => (
            <button
              key={value}
              type="button"
              className={`sev-pill is-${value}${severity === value ? " is-active" : ""}`}
              onClick={() => onSeverity(value)}
              aria-pressed={severity === value}
            >
              {SEVERITY_LABELS[value]}
            </button>
          ))}
        </div>
      )}

      {backlinks.length > 0 && (
        <div className="backlinks">
          Referenced by{" "}
          {backlinks.map((item) => (
            <button
              key={item.id}
              type="button"
              className="inline-ref"
              onClick={() => onJump?.(item.id)}
              title="Go to that comment"
            >
              #{item.number}
            </button>
          ))}
        </div>
      )}

      {seen.length > 0 && (
        <div className="seen-line">
          <Eye size={11} /> Seen by {seen.map((item) => item.name).join(", ")}
          {seen.length === 5 ? "…" : ""}
        </div>
      )}

      {(comment.assignee_name || canAssign) && (
        <div className="assign-row">
          <span className="tiny muted">
            {comment.assignee_name ? `Assigned to ${comment.assignee_name}` : "Not assigned"}
          </span>
          {canAssign && onAssign && (
            <select
              className="select select-sm"
              value={comment.assignee_user_id || ""}
              onChange={(event) => onAssign(event.target.value || null)}
              title="Assign this comment"
            >
              <option value="">Nobody</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {attachments.length > 0 && (
        <div style={{ padding: "0 14px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
          {attachments.map((attachment) =>
            attachment.kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={attachment.id}
                src={attachment.url}
                alt=""
                className="attach-thumb"
                style={{ margin: 0 }}
              />
            ) : (
              <a
                key={attachment.id}
                className="attach-chip"
                href={attachment.url}
                target="_blank"
                rel="noreferrer"
              >
                <Link2 size={11} />
                <span className="truncate">{attachment.name || attachment.url}</span>
              </a>
            ),
          )}
        </div>
      )}

      {!resolved && comment.recheck_at && canComment && (
        <div className="verify-strip">
          <span>Fixed and ready — does it look right to you?</span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={onResolve}>
              <Check size={12} />
              Looks fixed
            </button>
            <button type="button" className="btn btn-sm" onClick={onReopen}>
              <RotateCcw size={12} />
              Still not right
            </button>
          </div>
        </div>
      )}

      <div className="pop-thread-meta">
        {[meta.viewport, meta.browser].filter(Boolean).join(" · ") || "position recorded on the page"}
        {onCopyLink && (
          <button
            type="button"
            className="btn-ghost btn btn-sm"
            style={{ marginLeft: 8, padding: "0 6px", height: 22 }}
            onClick={onCopyLink}
          >
            copy link
          </button>
        )}
      </div>

      {replyCount > 0 && (
        <div className="replies" ref={replyList} aria-label="Replies" role="group">
          <div className="replies-head">
            <MessageSquare size={11} />
            {replyCount === 1 ? "1 reply" : `${replyCount} replies`}
          </div>
          {replies.map((item) => {
            const mine =
              (Boolean(item.author_user_id) && item.author_user_id === viewerId) ||
              (Boolean(item.author_guest_id) && item.author_guest_id === viewerId) ||
              (!item.author_user_id && !item.author_guest_id && item.author_key === viewerId);
            return (
              <div className={`reply${mine ? " is-mine" : ""}`} key={item.id}>
                <span
                  className="avatar"
                  style={{ background: tintFor(item.author_name), width: 22, height: 22, fontSize: 9 }}
                >
                  {initials(item.author_name)}
                </span>
                <div className="grow">
                  <div className="reply-head">
                    <strong>{item.author_name}</strong>
                    {mine && <span className="reply-you">you</span>}
                    <span>{relativeTime(item.created_at)}</span>
                  </div>
                  <div className="reply-body">
                    <RichText text={item.body} people={people} numberToId={numberToId} onJump={onJump} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canComment && (
        <div className="reply-form">
          <span
            className="avatar reply-avatar"
            style={{ background: tintFor(viewer.name || "you") }}
            aria-hidden
          >
            {initials(viewer.name || "?")}
          </span>
          <textarea
            ref={replyBox}
            className="input reply-input"
            rows={1}
            maxLength={4000}
            placeholder={`Reply to ${comment.author_name.split(" ")[0] || "this comment"}…`}
            aria-label="Write a reply"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
              if (e.key === "Escape") setReply("");
            }}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void send()}
            disabled={!reply.trim() || sending}
            title="Send reply (Enter)"
          >
            {sending ? <span className="spinner" /> : <Send size={12} />}
          </button>
        </div>
      )}

      {!canComment && (
        <div className="pop-thread-meta" style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
          {posting ? "working…" : "This review is paused — replies are closed."}
        </div>
      )}
    </div>
  );
}
