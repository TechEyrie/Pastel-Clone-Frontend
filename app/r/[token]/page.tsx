"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CanvasView } from "@/components/CanvasView";
import { api } from "@/lib/client";
import { WakingHint } from "@/components/WakingHint";

export default function ReviewPage() {
  const params = useParams<{ token: string }>();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [canvasId, setCanvasId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<{ canvasId: string }>(`/api/resolve?t=${encodeURIComponent(params.token)}`)
      .then((res) => {
        if (cancelled) return;
        setCanvasId(res.canvasId);
        setState("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "This review link is not valid.");
        setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [params.token]);

  if (state === "loading") {
    return (
      <div className="canvas-shell" style={{ alignItems: "center", justifyContent: "center" }}>
        <span className="spinner" />
        <WakingHint />
      </div>
    );
  }

  if (state === "error" || !canvasId) {
    return (
      <div className="canvas-shell" style={{ alignItems: "center", justifyContent: "center" }}>
        <div className="empty" style={{ maxWidth: 460 }}>
          <h3>This review link isn’t available</h3>
          <p>{error || "Ask the team for a fresh link."}</p>
          <Link href="/" className="btn">
            Go to canvases
          </Link>
        </div>
      </div>
    );
  }

  return <CanvasView canvasId={canvasId} token={params.token} />;
}
