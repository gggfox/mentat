import { useSyncExternalStore } from "react";
import { X } from "@/components/ui/icons";
import { clearNotice, getNotice, subscribeNotice } from "@/lib/notice";

export function ErrorNotice() {
  const message = useSyncExternalStore(subscribeNotice, getNotice, () => null);
  if (!message) return null;

  return (
    <div role="alert" className="notice">
      <span className="notice-stripe" aria-hidden="true" />
      <span>{message}</span>
      <button type="button" aria-label="Dismiss error" onClick={clearNotice}>
        <X size={18} aria-hidden />
      </button>
    </div>
  );
}
