import type React from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cx } from "./cx";
import "./ui.css";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "link"
  | "danger";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /**
   * primary: the main action. secondary: a cancel or other action.
   * outline: a border and gray text, with no fill. ghost and link: text only.
   */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** An icon in front of the text. */
  icon?: LucideIcon;
  /** Shows a spinner in place of the icon and disables the button. */
  loading?: boolean;
  fullWidth?: boolean;
};

const ICON_SIZE: Record<ButtonSize, number> = { xs: 14, sm: 14, md: 16, lg: 18 };

/** A button with text. For a button with only an icon, use IconButton. */
export function Button({
  variant = "primary",
  size = "md",
  icon: Icon,
  loading = false,
  fullWidth = false,
  disabled,
  className,
  type = "button",
  children,
  ...rest
}: Readonly<ButtonProps>) {
  const iconSize = ICON_SIZE[size];
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        "ui-button",
        `variant-${variant}`,
        `size-${size}`,
        fullWidth && "full-width",
        className
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 size={iconSize} className="spin" aria-hidden />
      ) : (
        Icon && <Icon size={iconSize} aria-hidden />
      )}
      {children}
    </button>
  );
}
