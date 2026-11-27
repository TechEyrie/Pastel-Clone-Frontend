"use client";

import { useState } from "react";
import { AlertTriangle, Check, X } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { toast } from "@/lib/toast";
import type { CommentRow } from "@/lib/types";

export function ApprovalDialog({
  canvasId,
  token,
  name,
  blockers = [],
  canOverride = false,
  onClose,
  onDone,
}: {
  canvasId: string;
  token?: string;
  name: string;
  /** Open blocker comments: approving them is a decision, not an accident. */
  blockers?: CommentRow[];
  canOverride?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [decision, setDecision] = useState<"approved" | "changes">("approved");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [override, setOverride] = useState(false);
  const [blocked, setBlocked] = useState<CommentRow[]>([]);

  async function submit() {
    setBusy(true);
    try {
      await api("/api/approvals", {
        method: "POST",
        body: JSON.stringify({
          canvasId,
          token,
          decision,
          note,
          override: override === true,
          reviewer: { name: name || "Reviewer" },
        }),
      });
      toast(
        decision === "approved"
          ? override && blockers.length
            ? `Approved over ${blockers.length} blocker${blockers.length === 1 ? "" : "s"}`
            : "Approved"
          : "Changes requested",
        "success",
      );
      onDone();
    } catch (error) {
      if (error instanceof ApiError && error.code === "open_blockers") {
        setBlocked(blockers);
        toast("Blockers are still open — resolve them or approve anyway.", "error");
      } else {
        toast(error instanceof Error ? error.message : "Could not record the review.", "error");
      }
    } finally {
      setBusy(false);
    }
  }

  const gate = decision === "approved" && blockers.length > 0;

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" style={{ width: 500 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2>Finish review</h2>
            <p>
              Reviewed as <strong>{name || "Reviewer"}</strong>. Your decision is recorded on this canvas
              version.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="decision-row">
            <button
              type="button"
              className={`decision is-ok${decision === "approved" ? " is-selected" : ""}`}
              onClick={() => setDecision("approved")}
            >
              <strong>
                <Check size={14} /> Approve
              </strong>
              <span>Ship it. Resets when a new version is created.</span>
            </button>
            <button
              type="button"
              className={`decision${decision === "changes" ? " is-selected" : ""}`}
              onClick={() => setDecision("changes")}
            >
              <strong>
                <AlertTriangle size={14} /> Request changes
              </strong>
              <span>There is still work to do on this round.</span>
            </button>
          </div>

          {gate && (
            <div className="blocker-box">
              <strong>
                <AlertTriangle size={13} /> {blockers.length} blocker
                {blockers.length === 1 ? "" : "s"} still open
              </strong>
              <ul>
                {blockers.slice(0, 5).map((comment) => (
                  <li key={comment.id}>{comment.body || "Blocker marked on the page"}</li>
                ))}
              </ul>
              {canOverride ? (
                <label className="switch" style={{ marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={override}
                    onChange={(event) => {
                      setOverride(event.target.checked);
                      setBlocked([]);
                    }}
                  />
                  <span className="track" />
                  Approve anyway (recorded in the history)
                </label>
              ) : (
                <span className="hint">Resolve them first, or ask a manager to approve anyway.</span>
              )}
            </div>
          )}

          {blocked.length > 0 && !gate && (
            <div className="blocker-box">
              <strong>Blockers are still open.</strong>
              <span className="hint">Reload the card to see the current blockers.</span>
            </div>
          )}

          <div className="field">
            <label htmlFor="approval-note">Note (optional)</label>
            <textarea
              id="approval-note"
              className="textarea"
              placeholder="Anything the team should know?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <div className="grow" />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit()}
            disabled={busy || (gate && (!canOverride || !override))}
            title={gate && !override ? "Resolve the blockers, or approve anyway as a manager" : undefined}
          >
            {busy ? <span className="spinner" /> : <Check size={14} />}
            Submit review
          </button>
        </div>
      </div>
    </div>
  );
}
