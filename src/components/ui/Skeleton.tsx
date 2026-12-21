import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { cx } from "./cx";
import "./ui.css";

type SkeletonProps = {
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  className?: string;
};

export function Skeleton({ width, height, className }: Readonly<SkeletonProps>) {
  return <span className={cx("ui-skeleton", className)} style={{ width, height }} aria-hidden="true" />;
}

export const SKELETON_DELAY_MS = 250;

type SkeletonGroupProps = {
  label: string;
  className?: string;
  children: ReactNode;
};

function useShownAfterDelay(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return shown;
}

export function SkeletonGroup({ label, className, children }: Readonly<SkeletonGroupProps>) {
  const shown = useShownAfterDelay();
  return (
    <div className={cx("ui-skeleton-group", className)} aria-busy="true" data-shown={shown ? "" : undefined}>
      <span className="sr-only" role="status">
        {shown ? label : ""}
      </span>
      {children}
    </div>
  );
}

export function SkeletonLines({ count = 3 }: Readonly<{ count?: number }>) {
  const widths = ["92%", "78%", "64%", "86%", "54%"];
  return (
    <div className="ui-skeleton-lines">
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={widths[index % widths.length] + String(index)} width={widths[index % widths.length]} />
      ))}
    </div>
  );
}
