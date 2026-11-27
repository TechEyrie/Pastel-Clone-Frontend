"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CanvasView } from "@/components/CanvasView";

export default function CanvasPage() {
  const params = useParams<{ id: string }>();
  const [token, setToken] = useState<string | undefined>(undefined);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    setToken(search.get("t") || undefined);
    setReady(true);
  }, []);

  if (!ready) return <div className="canvas-shell" style={{ alignItems: "center", justifyContent: "center" }} />;

  return <CanvasView canvasId={params.id} token={token} />;
}
