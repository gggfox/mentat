import type React from "react";
import { cx } from "./cx";
import "./ui.css";

type EmptyStateProps = {
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  framed?: boolean;
  role?: React.AriaRole;
  className?: string;
};

export function EmptyState({
  icon,
  title,
  children,
  action,
  framed = false,
  role,
  className,
}: Readonly<EmptyStateProps>) {
  return (
    <div className={cx("ui-empty", framed && "ch ui-panel framed", className)} role={role}>
      <span className="ui-empty-icon" aria-hidden="true">
        {icon}
      </span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
