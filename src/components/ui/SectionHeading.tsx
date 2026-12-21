import type React from "react";
import { cx } from "./cx";
import "./ui.css";

type SectionHeadingProps = React.HTMLAttributes<HTMLHeadingElement> & {
  level?: 2 | 3;
};

export function SectionHeading({ level = 2, className, ...rest }: Readonly<SectionHeadingProps>) {
  const Tag = level === 2 ? "h2" : "h3";
  return <Tag className={cx("ui-section-heading", className)} {...rest} />;
}
