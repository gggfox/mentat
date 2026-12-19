import type React from "react";
import { useEffect, useId, useRef, useState } from "react";
import { createHoldController, HOLD_MS, IDLE_HOLD, type HoldController, type HoldState } from "./holdController";
import { cx } from "./cx";
import "./ui.css";

const SLOP_PX = 24;

type HoldToRemoveProps = {
  name: string;
  onRemove: () => void;
  children?: React.ReactNode;
  className?: string;
};

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 5l14 14M19 5L5 19" fill="none" stroke="currentColor" strokeWidth={2.6} />
    </svg>
  );
}

function isInside(event: React.PointerEvent<HTMLElement>): boolean {
  const rect = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX >= rect.left - SLOP_PX &&
    event.clientX <= rect.right + SLOP_PX &&
    event.clientY >= rect.top - SLOP_PX &&
    event.clientY <= rect.bottom + SLOP_PX
  );
}

export function HoldToRemove({ name, onRemove, children = "Hold to remove", className }: Readonly<HoldToRemoveProps>) {
  const [state, setState] = useState<HoldState>(IDLE_HOLD);
  const controller = useRef<HoldController | null>(null);
  const onRemoveRef = useRef(onRemove);
  onRemoveRef.current = onRemove;
  const hintId = useId();
  const button = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    button.current?.style.setProperty("--p", String(state.progress));
  }, [state.progress]);

  useEffect(() => {
    const created = createHoldController({
      now: () => performance.now(),
      requestFrame: (callback) => requestAnimationFrame(callback),
      cancelFrame: (id) => cancelAnimationFrame(id),
      setTimer: (callback, ms) => window.setTimeout(callback, ms),
      clearTimer: (id) => window.clearTimeout(id),
      onChange: setState,
      onConfirm: () => onRemoveRef.current(),
    });
    controller.current = created;
    return () => {
      created.destroy();
      controller.current = null;
    };
  }, []);

  useEffect(() => {
    const interrupt = () => controller.current?.interrupt();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") interrupt();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", interrupt);
    window.addEventListener("blur", interrupt);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", interrupt);
      window.removeEventListener("blur", interrupt);
    };
  }, []);

  const label = (
    <>
      <XIcon />
      <span>{children}</span>
    </>
  );

  return (
    <>
      <button
        type="button"
        className={cx("ui-hold", state.armed && "armed", className)}
        ref={button}
        aria-describedby={hintId}
        aria-label={`Remove ${name}. Hold for ${HOLD_MS / 1000} seconds. With a keyboard or screen reader, activate once, then activate again to confirm.`}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          try {
            event.currentTarget.setPointerCapture?.(event.pointerId);
          } catch {
            controller.current?.press(event.pointerId);
            return;
          }
          controller.current?.press(event.pointerId);
        }}
        onPointerMove={(event) => controller.current?.move(event.pointerId, isInside(event))}
        onPointerUp={(event) => controller.current?.release(event.pointerId)}
        onPointerCancel={(event) => controller.current?.cancel(event.pointerId)}
        onKeyDown={(event) => {
          if (event.repeat) event.preventDefault();
        }}
        onClick={(event) => {
          if (event.detail === 0) controller.current?.activate();
        }}
        onBlur={() => controller.current?.blur()}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="fill" aria-hidden="true" />
        <span className="label" aria-hidden="true">
          {label}
        </span>
        <span className="label on" aria-hidden="true">
          {label}
        </span>
      </button>
      <div className="ui-hold-hint" id={hintId} role="status" aria-live="polite">
        {state.hint}
      </div>
    </>
  );
}
