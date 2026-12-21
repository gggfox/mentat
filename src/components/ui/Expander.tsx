import type React from "react";
import { useEffect, useRef } from "react";
import { ChevronDown, type IconComponent } from "./icons";
import { Button, type ButtonSize, type ButtonVariant } from "./Button";
import { cx } from "./cx";
import "./ui.css";

const OPEN_MS = 260;

type ExpandButtonProps = {
  controls: string;
  open: boolean;
  onToggle: () => void;
  icon?: IconComponent;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: React.ReactNode;
};

export function ExpandButton({
  controls,
  open,
  onToggle,
  icon,
  variant = "outline",
  size = "md",
  fullWidth = false,
  children,
}: Readonly<ExpandButtonProps>) {
  return (
    <Button
      variant={open ? "primary" : variant}
      size={size}
      {...(icon ? { icon } : {})}
      fullWidth={fullWidth}
      aria-expanded={open}
      aria-controls={controls}
      className="ui-expand-button"
      onClick={onToggle}
    >
      {children}
      <ChevronDown className="chev" size={16} aria-hidden />
    </Button>
  );
}

type ExpanderProps = {
  id: string;
  open: boolean;
  className?: string;
  label?: string;
  children: React.ReactNode;
};

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Expander({ id, open, className, label, children }: Readonly<ExpanderProps>) {
  const region = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      region.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }, OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <section
      ref={region}
      id={id}
      aria-label={label}
      className={cx("ui-expander", className)}
      data-open={open || undefined}
      inert={!open}
    >
      <div className="ui-expander-inner">
        <div className="ui-expander-body">{children}</div>
      </div>
    </section>
  );
}
