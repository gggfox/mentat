import type React from "react";
import type { IconComponent } from "@/components/ui/icons";
import { cx } from "./cx";
import "./ui.css";

type IconButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label"> & {
  icon: IconComponent;
  /** The accessible name. A screen reader says it, because the button has no text. */
  label: string;
  size?: number;
  /** strong: the text color. danger: red on hover, for Delete. accent: the accent color. */
  tone?: "default" | "strong" | "danger" | "accent";
};

/** A button that shows only an icon. */
export function IconButton({
  icon: Icon,
  label,
  size = 18,
  tone = "default",
  className,
  type = "button",
  ...rest
}: Readonly<IconButtonProps>) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx("ui-icon-button", `tone-${tone}`, className)}
      {...rest}
    >
      <Icon size={size} aria-hidden />
    </button>
  );
}
