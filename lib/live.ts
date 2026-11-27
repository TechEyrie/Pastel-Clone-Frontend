"use client";

import { useEffect, useRef } from "react";
import { api } from "./client";
import type { EventRow } from "./types";

type Ticket = { token: string; url: string; expiresIn: number };

/**
 * The live connection: a fresh single-use ticket per attempt, an `EventSource`
 * straight to the API, exponential backoff, and nothing magical if it fails —
 * the caller keeps a slow poll as the safety net. Events carry ids only; the
 * canvas decides whether to merge a small change set or reload.
 */
export function useCanvasStream(options: {
  canvasId: string;
  token?: string;
  enabled?: boolean;
  onEvent: (event: EventRow) => void;
}): void {
  const handler = useRef(options.onEvent);
  handler.current = options.onEvent;
  const { canvasId, token, enabled = true } = options;

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let source: EventSource | null = null;
    let retry: number | null = null;
    let attempt = 0;

    const schedule = (ms: number) => {
      if (stopped) return;
      if (retry) window.clearTimeout(retry);
      retry = window.setTimeout(() => void connect(), ms);
    };

    async function connect() {
      if (stopped) return;
      if (document.visibilityState === "hidden") {
        schedule(15_000);
        return;
      }
      try {
        const ticket = await api<Ticket>(`/api/canvas/${canvasId}/stream-ticket`, {
          method: "POST",
          body: JSON.stringify({ token }),
        });
        if (stopped) return;
        const stream = new EventSource(ticket.url);
        source = stream;
        stream.addEventListener("change", (event) => {
          attempt = 0;
          try {
            handler.current(JSON.parse((event as MessageEvent).data) as EventRow);
          } catch {
            /* a malformed frame is not worth dropping the stream over */
          }
        });
        stream.onopen = () => {
          attempt = 0;
        };
        stream.onerror = () => {
          stream.close();
          source = null;
          attempt += 1;
          schedule(Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)));
        };
      } catch {
        attempt += 1;
        schedule(Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)));
      }
    }

    const onVisible = () => {
      if (document.visibilityState === "visible" && !source) void connect();
    };
    document.addEventListener("visibilitychange", onVisible);
    void connect();

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (retry) window.clearTimeout(retry);
      source?.close();
    };
  }, [canvasId, token, enabled]);
}
