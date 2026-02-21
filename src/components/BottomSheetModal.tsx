import type React from "react";
import { useEffect, useRef } from "react";

interface BottomSheetModalProps {
  visible: boolean;
  onDismiss: () => void;
  position?: "center" | "bottom";
  children: React.ReactNode;
}

export function BottomSheetModal({
  visible,
  onDismiss,
  position = "bottom",
  children,
}: Readonly<BottomSheetModalProps>) {
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (visible) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className={`modal-backdrop ${position}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        ref={contentRef}
        className={`modal-content ${position}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
