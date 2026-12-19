import type React from "react";
import { cx } from "./cx";
import "./ui.css";

type PanelProps = React.HTMLAttributes<HTMLDivElement>;

export function Panel({ className, ...rest }: Readonly<PanelProps>) {
  return <div className={cx("ch", "ui-panel", className)} {...rest} />;
}
