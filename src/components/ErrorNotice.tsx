import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { clearNotice, getNotice, subscribeNotice } from "@/lib/notice";

export function ErrorNotice() {
  const message = useSyncExternalStore(subscribeNotice, getNotice, () => null);
  if (!message) return null;

  return (
    <div
      role="alert"
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: 90,
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 14px",
        borderRadius: 10,
        background: "var(--color-card)",
        color: "var(--color-error)",
        border: "1px solid var(--color-error)",
        fontSize: 14,
      }}
    >
      <span style={{ flex: 1 }}>{message}</span>
      <button
        type="button"
        aria-label="Dismiss error"
        onClick={clearNotice}
        style={{ display: "flex", color: "inherit" }}
      >
        <X size={18} aria-hidden />
      </button>
    </div>
  );
}
