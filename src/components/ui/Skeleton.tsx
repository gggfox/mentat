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

type SkeletonGroupProps = {
  label: string;
  className?: string;
  children: ReactNode;
};

export function SkeletonGroup({ label, className, children }: Readonly<SkeletonGroupProps>) {
  const [message, setMessage] = useState("");
  useEffect(() => setMessage(label), [label]);
  return (
    <div className={cx("ui-skeleton-group", className)} aria-busy="true">
      <span className="sr-only" role="status">
        {message}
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
