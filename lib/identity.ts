import type { EngineId, PublicUser } from "./types";

/**
 * Identity lives on the server. This module only holds the copy the current
 * render needs — an in-memory cache filled from `/api/auth/session` (or from a
 * canvas payload). A reload starts empty and asks the server again, which is
 * exactly what the cookie is for. Nothing here is persisted.
 */
type Identity = {
  user: PublicUser | null;
  guest: { id: string; name: string } | null;
};

let state: Identity = { user: null, guest: null };

export function setIdentity(next: Partial<Identity>): void {
  state = { ...state, ...next };
}

export function identityUser(): PublicUser | null {
  return state.user;
}

export function identityGuest(): { id: string; name: string } | null {
  return state.guest;
}

export function isSignedIn(): boolean {
  return Boolean(state.user);
}

export function displayName(): string {
  return state.user?.name || state.guest?.name || "";
}

/** The id authorship is matched against: account id, or the guest record. */
export function identityKey(): string {
  return state.user?.id || state.guest?.id || "";
}

// ---- one-time migration from the old browser identity --------------------

export const LEGACY_KEYS = ["eyrie:owner", "eyrie:author", "eyrie:name", "eyrie:recovery"] as const;

/** Read once so pre-account canvases can be claimed; never written again. */
export function legacyOwnerKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.localStorage.getItem("eyrie:owner") || "").trim();
  } catch {
    return "";
  }
}

/** Called only after a successful claim, so old cards cannot be orphaned. */
export function forgetLegacyIdentity(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_KEYS) window.localStorage.removeItem(key);
  } catch {
    /* storage can be blocked; nothing depends on it any more */
  }
}

// ---- per-session UI preference -------------------------------------------

export type EnginePreference = EngineId | "auto";
let enginePreference: EnginePreference = "auto";

export function enginePref(): EnginePreference {
  return enginePreference;
}

export function setEnginePref(value: EnginePreference) {
  enginePreference = value;
}
