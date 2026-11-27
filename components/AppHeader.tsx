"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, ChevronDown, LogOut, Settings, UserRound } from "lucide-react";
import { api } from "@/lib/client";
import { initials, tintFor } from "@/lib/format";
import type { OrgSummary, PublicUser } from "@/lib/types";

/**
 * The one header for every signed-in surface: workspace switcher, work inbox and
 * the account menu. The selected workspace is stored on the account, so it
 * survives reloads without any browser storage.
 */
export function AppHeader({
  user,
  orgs,
  activeOrgId,
  onOrgChange,
  unread = 0,
  children,
}: {
  user: PublicUser;
  orgs: OrgSummary[];
  activeOrgId: string | null;
  onOrgChange?: (orgId: string) => void;
  unread?: number;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const active = orgs.find((org) => org.id === activeOrgId) || null;

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setMenu(false);
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  async function signOut() {
    setMenu(false);
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      /* the cookie may already be gone */
    }
    router.replace("/login");
  }

  return (
    <header className="appbar">
      <Link href="/" className="brand" aria-label="Eyrie Canvas">
        <span className="brand-mark">Eyrie</span>
      </Link>

      {onOrgChange ? (
        <label className="org-switch">
          <span className="sr-only">Workspace</span>
          <select
            className="org-select"
            value={activeOrgId || ""}
            onChange={(event) => onOrgChange(event.target.value)}
          >
            {orgs.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
                {org.personal ? " (personal)" : ""}
              </option>
            ))}
          </select>
          <ChevronDown size={12} aria-hidden />
        </label>
      ) : (
        <span className="org-pill">{active?.name || "Workspace"}</span>
      )}

      <div className="grow" />
      {children}

      <Link href="/inbox" className="icon-btn bell" title="My work">
        <Bell size={16} />
        {unread > 0 && <span className="bell-dot">{unread > 9 ? "9+" : unread}</span>}
      </Link>

      <div className="menu-wrap" ref={wrap}>
        <button
          type="button"
          className="user-chip"
          onClick={() => setMenu((prev) => !prev)}
          aria-expanded={menu}
        >
          <span className="avatar" style={{ background: tintFor(user.name) }}>
            {initials(user.name)}
          </span>
          <span className="truncate user-chip-name">{user.name}</span>
          <ChevronDown size={13} />
        </button>
        {menu && (
          <div className="menu" role="menu">
            <div className="menu-head">
              <strong className="truncate">{user.name}</strong>
              <span className="truncate">{user.email}</span>
            </div>
            <Link href="/account" className="menu-item" onClick={() => setMenu(false)}>
              <UserRound size={14} /> Account
            </Link>
            {active && (
              <Link
                href={`/orgs/${active.id}`}
                className="menu-item"
                onClick={() => setMenu(false)}
              >
                <Settings size={14} /> Workspace settings
              </Link>
            )}
            <button type="button" className="menu-item" onClick={() => void signOut()}>
              <LogOut size={14} /> Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
