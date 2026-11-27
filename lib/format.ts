export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Date.now() - then;
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function browserName(ua: string): string {
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\//.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Browser";
}

const AVATAR_TINTS = [
  "var(--tint-indigo)",
  "var(--tint-rose)",
  "var(--tint-teal)",
  "var(--tint-amber)",
  "var(--tint-violet)",
];

export function tintFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_TINTS[hash % AVATAR_TINTS.length];
}

export type DeadlineState = {
  state: "none" | "soon" | "due" | "overdue";
  label: string;
  /** Whole days remaining (negative when overdue). */
  days: number;
};

/** One wording for the header, the card and anywhere else a due date shows. */
export function deadlineState(iso: string | null | undefined): DeadlineState {
  if (!iso) return { state: "none", label: "", days: 0 };
  const when = new Date(iso).getTime();
  if (Number.isNaN(when)) return { state: "none", label: "", days: 0 };
  const diff = when - Date.now();
  const days = Math.ceil(diff / 86_400_000);
  if (diff <= 0) {
    const late = Math.max(1, Math.ceil(-diff / 86_400_000));
    return { state: "overdue", label: late === 1 ? "1 day overdue" : `${late} days overdue`, days: -late };
  }
  if (diff < 12 * 60 * 60 * 1000) {
    const hours = Math.max(1, Math.ceil(diff / 3_600_000));
    return { state: "due", label: `Due in ${hours}h`, days: 0 };
  }
  if (days <= 1) return { state: "due", label: "Due tomorrow", days };
  if (days <= 4) return { state: "soon", label: `${days} days left`, days };
  return { state: "none", label: `${days} days left`, days };
}

export function engineLabel(engine: string | null | undefined): string {
  if (!engine) return "upload";
  if (engine.startsWith("builtin")) return "our engine";
  if (engine.startsWith("microlink")) return "Microlink";
  if (engine.startsWith("mshots")) return "mShots";
  return engine;
}
