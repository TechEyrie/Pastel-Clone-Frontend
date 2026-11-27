"use client";

import { useState } from "react";
import { Link2, X } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { ENGINE_UI } from "@/lib/engines-ui";
import { toast } from "@/lib/toast";
import type { EngineId } from "@/lib/types";

export function AddPageDialog({
  canvasId,
  onClose,
  onAdded,
}: {
  canvasId: string;
  onClose: () => void;
  onAdded: (pageId: string) => void;
}) {
  const [url, setUrl] = useState("");
  const [engine, setEngine] = useState<EngineId | "auto">("auto");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!url.trim()) {
      setError("Paste a page link first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ page: { id: string } }>(`/api/canvases/${canvasId}/pages`, {
        method: "POST",
        body: JSON.stringify({ url, engine }),
      });
      toast("Page added", "success");
      onAdded(res.page.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add that page.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onMouseDown={() => !busy && onClose()}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2>Add a page</h2>
            <p>One canvas can hold a whole site. Each page keeps its own pins and numbering.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="failure-list">
              <strong>{error}</strong>
            </div>
          )}

          <div className="field">
            <label htmlFor="add-page-url">Page link</label>
            <input
              id="add-page-url"
              className="input"
              autoFocus
              placeholder="https://clientsite.com/about"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !busy) void add();
              }}
            />
          </div>

          <div className="field">
            <label>Who captures it</label>
            <div className="mini-engines">
              {ENGINE_UI.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`mini-engine${engine === option.id ? " is-active" : ""}`}
                  onClick={() => setEngine(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <div className="grow" />
          <button type="button" className="btn btn-primary" onClick={() => void add()} disabled={busy}>
            {busy ? <span className="spinner" /> : <Link2 size={14} />}
            {busy ? "Capturing…" : "Add page"}
          </button>
        </div>
      </div>
    </div>
  );
}
