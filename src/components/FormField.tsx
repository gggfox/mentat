import type React from "react";
import "@/components/ui/ui.css";

interface FormFieldProps {
  label: string;
  required?: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export function FormField({ label, required, style, children }: Readonly<FormFieldProps>) {
  return (
    <div style={style}>
      <label className="ui-label" style={{ display: "block", marginBottom: 6 }}>
        {label}
        {required ? " *" : ""}
      </label>
      {children}
    </div>
  );
}
