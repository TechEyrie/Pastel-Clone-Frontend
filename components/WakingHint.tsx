"use client";

import { useEffect, useState } from "react";

/**
 * The free API host sleeps when idle. Rather than showing an unexplained spinner
 * for a minute, say what is happening after a few seconds.
 */
export function WakingHint({ after = 3500 }: { after?: number }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), after);
    return () => window.clearTimeout(timer);
  }, [after]);

  if (!slow) return null;

  return (
    <p className="muted" style={{ margin: "10px 0 0", fontSize: 13, textAlign: "center", maxWidth: 320 }}>
      Waking the review server… the free tier sleeps when idle, so the first load can take up to a
      minute.
    </p>
  );
}
