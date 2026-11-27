"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { SetupPanel, type Health } from "@/components/SetupPanel";
import { Toaster } from "@/components/Toaster";
import { api } from "@/lib/client";

export default function SetupPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    setChecking(true);
    try {
      setHealth(await api<Health>("/api/health"));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" className="brand">
          <span className="brand-mark">Eyrie</span>
          <span className="brand-sub">canvas</span>
        </Link>
        <span className="topbar-spacer" />
        <Link href="/" className="btn btn-sm">
          Back to canvases
        </Link>
      </header>
      {health ? (
        <SetupPanel health={health} onRecheck={() => void load()} checking={checking} />
      ) : (
        <div className="dash row" style={{ justifyContent: "center", padding: 50 }}>
          <span className="spinner" />
        </div>
      )}
      <Toaster />
    </div>
  );
}
