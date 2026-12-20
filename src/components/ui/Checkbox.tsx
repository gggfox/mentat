import { useRef } from "react";
import { cx } from "./cx";
import "./ui.css";

type CheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  className?: string;
  disabled?: boolean;
};

export function Checkbox({ checked, onChange, label, className, disabled }: Readonly<CheckboxProps>) {
  const root = useRef<HTMLLabelElement>(null);

  const handleChange = (next: boolean) => {
    const element = root.current;
    if (element) {
      element.removeAttribute("data-pop");
      if (next) requestAnimationFrame(() => element.setAttribute("data-pop", ""));
    }
    onChange(next);
  };

  return (
    <label
      ref={root}
      className={cx("ui-checkbox", className)}
      onAnimationEnd={(event) => {
        if (event.animationName === "ui-check-ring") event.currentTarget.removeAttribute("data-pop");
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => handleChange(event.currentTarget.checked)}
      />
      <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <path className="ring" d="M24 3L45 24 24 45 3 24z" />
        <path className="outer" d="M24 3L45 24 24 45 3 24z" />
        <path className="middle" d="M24 11L37 24 24 37 11 24z" />
        <path className="core" d="M24 18.5L29.5 24 24 29.5 18.5 24z" />
      </svg>
    </label>
  );
}
