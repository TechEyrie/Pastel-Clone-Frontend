"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AtSign, CheckCheck, Inbox as InboxIcon, Check } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { api } from "@/lib/client";
import { relativeTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { InboxComment, InboxMention } from "@/lib/types";

type Payload = { assigned: InboxComment[]; toCheck: InboxComment[]; mentions: InboxMention[] };

export default function InboxPage() {
  const router = useRouter();
  const { session, loading, reload } = useSession();
  const [data, setData] = useState<Payload | null>(null);

  useEffect(() => {
    if (!loading && !session?.user) router.replace("/login?next=/inbox");
  }, [loading, session, router]);

  const load = useCallback(async () => {
    try {
      setData(await api<Payload>("/api/inbox"));
    } catch {
      setData({ assigned: [], toCheck: [], mentions: [] });
    }
  }, []);

  useEffect(() => {
    if (session?.user) void load();
  }, [session?.user, load]);

  if (loading || !session?.user) {
    return (
      <div className="auth-shell">
        <span className="spinner" />
      </div>
    );
  }

  async function markRead() {
    try {
      await api("/api/notifications/read", { method: "POST" });
      await reload();
      await load();
      toast("All caught up");
    } catch {
      /* nothing to say */
    }
  }

  const empty = !data || (!data.assigned.length && !data.toCheck.length && !data.mentions.length);

  return (
    <div className="shell">
      <AppHeader user={session.user} orgs={session.orgs} activeOrgId={session.activeOrgId} unread={session.unread} />
      <main className="page">
        <div className="page-head">
          <div>
            <h1>My work</h1>
            <p className="muted">Assigned to you, mentions, and fixes waiting for your check.</p>
          </div>
          <button type="button" className="btn" onClick={() => void markRead()}>
            <Check size={13} /> Mark read
          </button>
        </div>

        {empty && (
          <div className="empty">
            <span className="empty-icon">
              <InboxIcon size={20} />
            </span>
            <h3>Nothing waiting</h3>
            <p>When someone assigns you a comment or asks you to check a fix, it lands here.</p>
          </div>
        )}

        {data && data.toCheck.length > 0 && (
          <section className="inbox-block">
            <h2>
              <CheckCheck size={15} /> Ready for you to check
            </h2>
            {data.toCheck.map((item) => (
              <Link key={item.id} href={`/c/${item.canvas_id}#c=${item.id}`} className="inbox-row">
                <div className="grow" style={{ minWidth: 0 }}>
                  <strong className="truncate">{item.canvas_name}</strong>
                  <span className="truncate">{item.body}</span>
                </div>
                <span className="tiny muted">{item.author_name}</span>
              </Link>
            ))}
          </section>
        )}

        {data && data.assigned.length > 0 && (
          <section className="inbox-block">
            <h2>Assigned to you</h2>
            {data.assigned.map((item) => (
              <Link key={item.id} href={`/c/${item.canvas_id}#c=${item.id}`} className="inbox-row">
                <div className="grow" style={{ minWidth: 0 }}>
                  <strong className="truncate">{item.canvas_name}</strong>
                  <span className="truncate">{item.body}</span>
                </div>
                <span className="tiny muted">{relativeTime(item.created_at)}</span>
              </Link>
            ))}
          </section>
        )}

        {data && data.mentions.length > 0 && (
          <section className="inbox-block">
            <h2>
              <AtSign size={15} /> Mentions
            </h2>
            {data.mentions.map((item) => (
              <Link
                key={item.id}
                href={`/c/${item.canvas_id}${item.comment_id ? `#c=${item.comment_id}` : ""}`}
                className="inbox-row"
              >
                <div className="grow" style={{ minWidth: 0 }}>
                  <strong className="truncate">{item.canvas_name}</strong>
                  <span className="truncate">{item.text}</span>
                </div>
                <span className="tiny muted">{relativeTime(item.created_at)}</span>
              </Link>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
