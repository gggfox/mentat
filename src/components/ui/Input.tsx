import type React from "react";
import { cx } from "./cx";
import "./ui.css";

type FieldProps = {
  /** Content in front of the text, for example an icon. */
  leading?: React.ReactNode;
  /** Content after the text, for example a Button. */
  trailing?: React.ReactNode;
  /** Shows a red border. */
  invalid?: boolean;
  /** The class of the outer box. Use `className` for the input itself. */
  fieldClassName?: string;
  fieldStyle?: React.CSSProperties;
};

type InputProps = React.InputHTMLAttributes<HTMLInputElement> &
  FieldProps & { ref?: React.Ref<HTMLInputElement> };

/** A one-line text box in the app style. */
export function Input({
  leading,
  trailing,
  invalid = false,
  fieldClassName,
  fieldStyle,
  ...rest
}: Readonly<InputProps>) {
  return (
    <div
      className={cx(
        "ui-field",
        leading != null && "has-leading",
        trailing != null && "has-trailing",
        invalid && "invalid",
        fieldClassName
      )}
      style={fieldStyle}
    >
      {leading != null && <span className="ui-field-leading">{leading}</span>}
      <input aria-invalid={invalid || undefined} {...rest} />
      {trailing}
    </div>
  );
}

type TextAreaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> &
  Pick<FieldProps, "invalid" | "fieldClassName" | "fieldStyle"> & {
    ref?: React.Ref<HTMLTextAreaElement>;
  };

/** A text box for more than one line, in the app style. */
export function TextArea({
  invalid = false,
  fieldClassName,
  fieldStyle,
  ...rest
}: Readonly<TextAreaProps>) {
  return (
    <div
      className={cx("ui-field", invalid && "invalid", fieldClassName)}
      style={fieldStyle}
    >
      <textarea aria-invalid={invalid || undefined} {...rest} />
    </div>
  );
}
