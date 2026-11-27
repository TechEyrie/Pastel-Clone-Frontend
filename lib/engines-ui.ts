import type { EngineId } from "./types";

/** Client-safe metadata. The server registry (lib/capture) pulls in Chromium,
 *  so browser components must never import it. */
export const ENGINE_UI: Array<{
  id: EngineId | "auto";
  label: string;
  note: string;
  hint: string;
  tier: "auto" | "self" | "third";
}> = [
  {
    id: "auto",
    label: "Auto",
    note: "Recommended",
    hint: "Our engine first, then a third party if that fails.",
    tier: "auto",
  },
  {
    id: "builtin",
    label: "Our own engine",
    note: "Unlimited · ~6s",
    hint: "Headless Chromium we run ourselves. Full page, no quota.",
    tier: "self",
  },
  {
    id: "microlink",
    label: "Microlink",
    note: "Instant · 5/day",
    hint: "Hosted screenshot API. Fast, full page, rate limited without a key.",
    tier: "third",
  },
  {
    id: "mshots",
    label: "mShots",
    note: "Keyless",
    hint: "WordPress' free renderer. No key, tall viewport instead of full page.",
    tier: "third",
  },
];

export type EngineInfo = {
  id: EngineId;
  label: string;
  note: string;
  hint: string;
  tier: "self" | "third";
  available: boolean;
};

export const MODE_UI = [
  { id: "snapshot", label: "Snapshot", hint: "A full-page image. Pixel exact everywhere." },
  { id: "live", label: "Live page", hint: "The page's own HTML, comments on elements." },
] as const;
