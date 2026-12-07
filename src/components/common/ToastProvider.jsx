import { useCallback, useMemo, useState } from "react";
import { ToastContext } from "./toastContext.js";

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((type, message, duration = 4000) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    if (duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, duration);
    }
  }, [removeToast]);

  const value = useMemo(
    () => ({
      show: (msg, dur) => addToast("info", msg, dur),
      success: (msg, dur) => addToast("success", msg, dur),
      error: (msg, dur) => addToast("error", msg, dur),
      info: (msg, dur) => addToast("info", msg, dur),
    }),
    [addToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <aside
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 right-5 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-semibold shadow-lg backdrop-blur-md transition-all animate-in fade-in slide-in-from-bottom-2 ${
              toast.type === "success"
                ? "border border-emerald-300 bg-emerald-900/90 text-white"
                : toast.type === "error"
                ? "border border-rose-300 bg-rose-900/90 text-white"
                : "border border-slate-300 bg-slate-900/90 text-white"
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-base">
                {toast.type === "success" ? "✓" : toast.type === "error" ? "⚠" : "ℹ"}
              </span>
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="ml-2 text-white/70 hover:text-white"
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </div>
        ))}
      </aside>
    </ToastContext.Provider>
  );
}
