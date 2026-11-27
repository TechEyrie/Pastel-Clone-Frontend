"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Anchor, CommentRow, PageRow } from "@/lib/types";
import type { Tool } from "@/lib/ui";
import { toast } from "@/lib/toast";
import { apiUrl } from "@/lib/client";

type FrameComment = {
  id: string;
  x: number;
  y: number;
  number: number;
  visibility: string;
  resolved: boolean;
};

export function LiveStage({
  page,
  comments,
  numbers,
  tool,
  pending,
  selectedId,
  onSelect,
  onCreate,
  onUseSnapshot,
}: {
  page: PageRow;
  comments: CommentRow[];
  numbers: Map<string, number>;
  tool: Tool;
  pending: Anchor | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onCreate: (anchor: Anchor) => void;
  onUseSnapshot: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [html, setHtml] = useState<string>("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string>("");
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setHtml("");
    setEmpty(false);

    fetch(apiUrl(`/api/proxy/${page.id}`), { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.text()) || `The page answered ${res.status}.`);
        setEmpty(res.headers.get("x-eyrie-empty") === "1");
        const text = await res.text();
        if (!cancelled) {
          setHtml(text);
          setStatus("ready");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load that page.");
        setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [page.id]);

  const payloadComments: FrameComment[] = useMemo(
    () =>
      comments.map((comment) => ({
        id: comment.id,
        x: comment.anchor.x,
        y: comment.anchor.y,
        number: numbers.get(comment.id) ?? 0,
        visibility: comment.visibility,
        resolved: Boolean(comment.resolved_at),
      })),
    [comments, numbers],
  );

  const send = useCallback(
    (message: Record<string, unknown>) => {
      frame.current?.contentWindow?.postMessage({ source: "eyrie-app", ...message }, "*");
    },
    [],
  );

  const init = useCallback(() => {
    send({
      type: "init",
      mode: tool === "browse" ? "browse" : "pin",
      comments: payloadComments,
      pending: pending && pending.kind === "point" ? { x: pending.x, y: pending.y } : null,
    });
  }, [send, tool, pending, payloadComments]);

  useEffect(() => {
    if (status === "ready") init();
  }, [status, init]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.source !== "eyrie-frame") return;
      if (data.type === "create") {
        onCreate({
          kind: "point",
          x: Number(data.x) || 0,
          y: Number(data.y) || 0,
          selector: typeof data.selector === "string" ? data.selector : undefined,
        });
      }
      if (data.type === "select" && typeof data.id === "string") onSelect(data.id);
      if (data.type === "blocked-link") toast("Links are disabled inside a review.", "info");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onCreate, onSelect]);

  useEffect(() => {
    if (status !== "ready") return;
    send({ type: "focus", id: selectedId });
  }, [selectedId, status, send]);

  if (status === "error") {
    return (
      <div className="stage-fallback">
        <h3>Live preview didn’t load</h3>
        <p>
          {error} Some sites refuse server-side requests or build their whole page with JavaScript, which a
          live review cannot run. The snapshot of this page still works.
        </p>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={onUseSnapshot}>
            View the snapshot instead
          </button>
        </div>
        {page.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.image_url} alt="" />
        )}
      </div>
    );
  }

  return (
    <div className="live-shell" style={{ margin: "18px 0", height: "calc(100vh - 168px)" }}>
      {status === "loading" && (
        <div className="frame-loading">
          <span className="spinner" />
          Fetching the page and its styles…
        </div>
      )}
      {html && (
        <iframe
          key={page.id}
          ref={frame}
          title="Live page under review"
          className="live-frame"
          sandbox="allow-scripts"
          srcDoc={html}
          onLoad={init}
        />
      )}
      {empty && (
        <div className="banner banner-info" style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 4 }}>
          This page renders almost nothing without JavaScript — the snapshot is the accurate view.
        </div>
      )}
    </div>
  );
}
