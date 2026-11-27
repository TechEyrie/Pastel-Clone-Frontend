"use client";

import { useEffect, useState } from "react";
import { subscribeToasts, type ToastItem } from "@/lib/toast";

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(
    () =>
      subscribeToasts((item) => {
        setItems((prev) => [...prev.slice(-2), item]);
        window.setTimeout(() => {
          setItems((prev) => prev.filter((entry) => entry.id !== item.id));
        }, 4200);
      }),
    [],
  );

  if (!items.length) return null;

  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((item) => (
        <div
          key={item.id}
          className={`toast${item.tone === "error" ? " is-error" : item.tone === "success" ? " is-success" : ""}`}
        >
          {item.message}
        </div>
      ))}
    </div>
  );
}
