import type React from "react";
import { cx } from "./cx";
import "./ui.css";

type InputGroupProps = React.HTMLAttributes<HTMLDivElement>;

export function InputGroup({ className, ...rest }: Readonly<InputGroupProps>) {
  return <div className={cx("ui-input-group", className)} {...rest} />;
}
