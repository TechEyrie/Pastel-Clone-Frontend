"use client";

import {
  Check,
  CheckCheck,
  ChevronDown,
  ClipboardCopy,
  Download,
  History,
  MessageSquare,
  RotateCcw,
  Share2,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { hostOf, initials, relativeTime, tintFor } from "@/lib/format";
import { SEVERITY_LABELS, severityOf, sortThreads } from "@/lib/ui";
import type { CommentRow, EventRow, PageRow, Viewer } from "@/lib/types";
import type { Filter } from "@/lib/ui";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "blockers", label: "Blockers" },
  { id: "recheck", label: "To check" },
  { id: "resolved", label: "Resolved" },
  { id: "mine", label: "Mine" },
  { id: "assigned", label: "Assigned" },
  { id: "team", label: "Team" },
];

export type BulkAction = "resolve" | "reopen" | "delete" | "request-recheck" | "assign";

export function ThreadSidebar({
  pages,
  comments,
  numbers,
  filter,
  onFilter,
  selectedId,
  onSelect,
  activePageId,
  onPageChange,
  canComment,
  viewer,
  name,
  authorId,
  canRename,
  onRename,
  onResolve,
  onDelete,
  onRecheck,
  onShare,
  onCopyMarkdown,
  onDownloadMarkdown,
  tab,
  onTab,
  events,
  eventsDone,
  eventsBusy,
  onLoadMore,
  previousVisit,
  selected,
  onToggleSelected,
  onBulk,
  onAssignSelected,
  onClearSelected,
}: {
  pages: PageRow[];
  comments: CommentRow[];
  numbers: Map<string, number>;
  filter: Filter;
  onFilter: (next: Filter) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  activePageId: string | null;
  onPageChange: (id: string) => void;
  canComment: boolean;
  viewer: Viewer;
  name: string;
  authorId: string;
  canRename: boolean;
  onRename: () => void;
  onResolve: (comment: CommentRow) => void;
  onDelete: (comment: CommentRow) => void;
  onRecheck?: (comment: CommentRow) => void;
  onShare: () => void;
  onCopyMarkdown?: () => void;
  onDownloadMarkdown?: () => void;
  tab: "feedback" | "history";
  onTab: (next: "feedback" | "history") => void;
  events: EventRow[];
  eventsDone: boolean;
  eventsBusy: boolean;
  onLoadMore: () => void;
  previousVisit?: string | null;
  selected: Set<string>;
  onToggleSelected: (id: string, shiftKey: boolean) => void;
  onBulk: (action: BulkAction) => void;
  onAssignSelected: (userId: string) => void;
  onClearSelected: () => void;
}) {
  const open = comments.filter((c) => !c.resolved_at).length;

  return (
    <aside className="sidebar">
      <div className="side-head">
        <div className="side-title">
          <MessageSquare size={14} />
          {tab === "feedback" ? "Feedback" : "History"}
          {tab === "feedback" && <span className="pill">{open} open</span>}
          <div className="grow" />
          <div className="segmented segmented-sm" role="tablist" aria-label="Feedback or history">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "feedback"}
              className={tab === "feedback" ? "is-active" : ""}
              onClick={() => onTab("feedback")}
            >
              <MessageSquare size={12} /> Comments
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "history"}
              className={tab === "history" ? "is-active" : ""}
              onClick={() => onTab("history")}
            >
              <History size={12} /> History
            </button>
          </div>
        </div>

        {tab === "feedback" && (
          <>
            <div className="side-title" style={{ fontWeight: 500 }}>
              <div className="grow" />
              {onCopyMarkdown && (
                <button
                  type="button"
                  className="icon-btn"
                  title="Copy open feedback as Markdown"
                  onClick={onCopyMarkdown}
                >
                  <ClipboardCopy size={13} />
                </button>
              )}
              {onDownloadMarkdown && (
                <button
                  type="button"
                  className="icon-btn"
                  title="Download open feedback as .md"
                  onClick={onDownloadMarkdown}
                >
                  <Download size={13} />
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={onShare}>
                <Share2 size={13} />
                Share
              </button>
            </div>
            <div className="side-filters">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`chip${filter === item.id ? " is-active" : ""}`}
                  onClick={() => onFilter(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {tab === "history" ? (
        <div className="side-list">
          {previousVisit && (
            <div className="history-marker">
              New since your last visit · {relativeTime(previousVisit)}
            </div>
          )}
          {events.map((event) => {
            const fresh = Boolean(previousVisit && event.created_at > previousVisit);
            return (
              <div className={`event-row${fresh ? " is-new" : ""}`} key={event.id}>
                <span
                  className="avatar"
                  style={{ background: tintFor(event.actor_name), width: 22, height: 22, fontSize: 9 }}
                >
                  {initials(event.actor_name)}
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="event-text">{event.text}</div>
                  <div className="event-time">
                    {relativeTime(event.created_at)}
                    {event.actor_kind === "client" ? " · client" : ""}
                  </div>
                </div>
                {event.comment_id && (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Open that comment"
                    onClick={() => onSelect(event.comment_id as string)}
                  >
                    <ChevronDown size={13} style={{ transform: "rotate(-90deg)" }} />
                  </button>
                )}
              </div>
            );
          })}
          {!events.length && (
            <div className="empty-side">
              <History size={18} />
              <span>No history yet. Resolving, assigning and approvals all show up here.</span>
            </div>
          )}
          {!eventsDone && events.length > 0 && (
            <button
              type="button"
              className="btn btn-sm load-more"
              onClick={onLoadMore}
              disabled={eventsBusy}
            >
              {eventsBusy ? <span className="spinner" /> : null}
              Load older
            </button>
          )}
        </div>
      ) : (
        <div className="side-list">
          {pages.map((page) => {
            const items = sortThreads(comments.filter((c) => c.page_id === page.id));
            if (!items.length) return null;
            return (
              <div className="page-group" key={page.id}>
                <div className="page-group-head">
                  <button
                    type="button"
                    onClick={() => onPageChange(page.id)}
                    title={page.url || page.title || undefined}
                  >
                    {page.title || hostOf(page.url) || "Page"}
                    <span className="pill pill-ghost">{items.length}</span>
                    {page.id === activePageId && (
                      <span className="badge-dot" style={{ color: "var(--accent)" }} />
                    )}
                  </button>
                </div>

                {items.map((comment) => {
                  const resolved = Boolean(comment.resolved_at);
                  const severity = severityOf(comment);
                  const mine =
                    (Boolean(comment.author_user_id) && comment.author_user_id === authorId) ||
                    (Boolean(comment.author_guest_id) && comment.author_guest_id === authorId) ||
                    (!comment.author_user_id &&
                      !comment.author_guest_id &&
                      comment.author_key === authorId);
                  const canEdit = mine || viewer.canManage;
                  const replies = comment.replies?.length ?? 0;
                  const meta = (comment as CommentRow & { meta?: Record<string, string> }).meta || {};
                  const picked = selected.has(comment.id);
                  return (
                    <article
                      key={comment.id}
                      data-thread={comment.id}
                      className={`thread${selectedId === comment.id ? " is-selected" : ""}${resolved ? " is-resolved" : ""}${picked ? " is-picked" : ""}`}
                      onClick={() => onSelect(comment.id)}
                    >
                      <div className="thread-head">
                        <input
                          type="checkbox"
                          className="thread-pick"
                          checked={picked}
                          aria-label={`Select comment ${numbers.get(comment.id) ?? ""}`}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) =>
                            onToggleSelected(
                              comment.id,
                              (event.nativeEvent as MouseEvent).shiftKey === true,
                            )
                          }
                        />
                        <span
                          className="pin-static"
                          data-team={comment.visibility === "team" ? "1" : "0"}
                          data-recheck={!resolved && comment.recheck_at ? "1" : "0"}
                          data-sev={severity}
                        >
                          {numbers.get(comment.id) ?? 0}
                        </span>
                        <span className="avatar" style={{ background: tintFor(comment.author_name) }}>
                          {initials(comment.author_name)}
                        </span>
                        <span className="thread-name truncate">{comment.author_name}</span>
                        <div className="thread-actions" onClick={(e) => e.stopPropagation()}>
                          {viewer.isTeam && !resolved && !comment.recheck_at && onRecheck && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="Mark ready for a recheck"
                              onClick={() => onRecheck(comment)}
                            >
                              <CheckCheck size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            title={resolved ? "Reopen" : "Resolve"}
                            onClick={() => onResolve(comment)}
                          >
                            {resolved ? <X size={13} /> : <Check size={13} />}
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="Delete"
                              onClick={() => onDelete(comment)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Priority and age sit on their own line: in a 372px rail
                          the whole label could not fit beside the name without
                          breaking "Should fix" and "3m ago" in half. */}
                      <div className="thread-sub">
                        <span className={`sev-tag is-${severity}`}>{SEVERITY_LABELS[severity]}</span>
                        <span className="thread-time">{relativeTime(comment.created_at)}</span>
                      </div>

                      <div className="thread-body">{comment.body}</div>

                      <div className="thread-meta">
                        {comment.visibility === "team" && (
                          <span className="pill pill-team">Team only</span>
                        )}
                        {!resolved && comment.recheck_at && (
                          <span className="pill pill-go">Ready to check</span>
                        )}
                        {resolved && <span className="pill pill-ok">Resolved</span>}
                        {comment.edited_at && <span className="pill pill-ghost">edited</span>}
                        {replies > 0 && (
                          <span className="pill">
                            {replies} {replies === 1 ? "reply" : "replies"}
                          </span>
                        )}
                        {comment.assignee_name && <span className="pill">→ {comment.assignee_name}</span>}
                        {(meta.viewport || meta.browser) && (
                          <span className="truncate">
                            {[meta.viewport, meta.browser].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            );
          })}

          {comments.length === 0 && (
            <div className="empty-side">
              <MessageSquare size={18} />
              <span>
                {canComment
                  ? "No feedback here yet. Click the page to leave the first comment."
                  : "No comments match this filter."}
              </span>
            </div>
          )}
        </div>
      )}

      {tab === "feedback" && selected.size > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label="Selected comments">
          <span className="bulk-count">{selected.size} selected</span>
          <div className="grow" />
          {filter === "recheck" && (
            <button type="button" className="btn btn-sm" onClick={() => onBulk("resolve")}>
              <Check size={12} /> Resolve all ready
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => onBulk("resolve")}>
            <Check size={12} /> Resolve
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onBulk("reopen")}>
            <RotateCcw size={12} /> Reopen
          </button>
          {viewer.canAssign && viewer.user && (
            <button
              type="button"
              className="btn btn-sm"
              title="Assign the selection to yourself"
              onClick={() => onAssignSelected(viewer.user!.id)}
            >
              <UserPlus size={12} /> Mine
            </button>
          )}
          <button type="button" className="btn btn-sm btn-danger" onClick={() => onBulk("delete")}>
            <Trash2 size={12} />
          </button>
          <button type="button" className="icon-btn" title="Clear selection" onClick={onClearSelected}>
            <X size={13} />
          </button>
        </div>
      )}

      <div className="side-foot">
        <span className="avatar" style={{ background: tintFor(name || "you") }}>
          {initials(name || "?")}
        </span>
        <div className="who grow">
          <strong className="truncate">{name || "Add your name"}</strong>
          <span>
            {viewer.role ? `${viewer.role} · ${viewer.user ? "signed in" : "guest"}` : "Client review"}
          </span>
        </div>
        {canRename && (
          <button type="button" className="btn btn-sm" onClick={onRename}>
            Edit
          </button>
        )}
      </div>
    </aside>
  );
}
