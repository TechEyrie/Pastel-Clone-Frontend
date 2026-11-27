"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./client";
import { setIdentity } from "./identity";
import type { OrgSummary, PublicUser } from "./types";

export type Session = {
  user: PublicUser | null;
  orgs: OrgSummary[];
  activeOrgId: string | null;
  unread: number;
  recoverySaved: boolean;
  guest: { id: string; name: string } | null;
};

const EMPTY: Session = {
  user: null,
  orgs: [],
  activeOrgId: null,
  unread: 0,
  recoverySaved: true,
  guest: null,
};

let cache: Session | null = null;
let inflight: Promise<Session> | null = null;

/** One request per page load; every component shares it. */
export async function loadSession(force = false): Promise<Session> {
  if (cache && !force) return cache;
  if (inflight && !force) return inflight;
  inflight = api<Session>("/api/auth/session")
    .then((session) => {
      cache = session;
      setIdentity({ user: session.user, guest: session.guest });
      return session;
    })
    .catch(() => {
      cache = { ...EMPTY };
      return cache;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function updateSession(patch: Partial<Session>): void {
  if (cache) cache = { ...cache, ...patch };
  else cache = { ...EMPTY, ...patch };
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(cache);
  const [loading, setLoading] = useState(!cache);

  const reload = useCallback(async (force = true) => {
    const next = await loadSession(force);
    setSession(next);
    setLoading(false);
    return next;
  }, []);

  useEffect(() => {
    if (!cache) void reload(false);
  }, [reload]);

  return { session, loading, reload };
}
