import type React from "react";
import { useTheme } from "@/context/ThemeContext";

// ---------------------------------------------------------------------------
// FormField
// ---------------------------------------------------------------------------

interface FormFieldProps {
  label: string;
  required?: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export function FormField({
  label,
  required,
  style,
  children,
}: Readonly<FormFieldProps>) {
  const { colors } = useTheme();

  return (
    <div style={style}>
      <label
        style={{
          display: "block",
          fontSize: 13,
          fontWeight: 600,
          color: colors.textSecondary,
          marginBottom: 6,
          textTransform: "uppercase",
          letterSpacing: 0.5,
        }}
      >
        {label}
        {required ? " *" : ""}
      </label>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ThemedTextInput
// ---------------------------------------------------------------------------

type ThemedTextInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "style"
> & {
  style?: React.CSSProperties;
};

export function ThemedTextInput({ style, ...rest }: ThemedTextInputProps) {
  return <input className="input" style={style} {...rest} />;
}
