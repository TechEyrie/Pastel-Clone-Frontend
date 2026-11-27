export type ToastTone = "info" | "error" | "success";
export type ToastItem = { id: string; message: string; tone: ToastTone };

type Listener = (item: ToastItem) => void;
const listeners = new Set<Listener>();

export function toast(message: string, tone: ToastTone = "info") {
  const item: ToastItem = {
    id: Math.random().toString(36).slice(2),
    message,
    tone,
  };
  listeners.forEach((listener) => listener(item));
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
