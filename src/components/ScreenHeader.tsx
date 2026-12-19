import type React from "react";
import "@/components/ui/ui.css";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  children?: React.ReactNode;
}

export function ScreenHeader({ title, subtitle, left, children }: Readonly<ScreenHeaderProps>) {
  return (
    <header className="screen-header">
      <div className="screen-header-row" style={{ marginBottom: children ? 14 : 0 }}>
        {left && <div style={{ marginRight: 12 }}>{left}</div>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 className={left ? "screen-title small" : "screen-title"}>{title}</h1>
          {subtitle && <p className="screen-subtitle">{subtitle}</p>}
        </div>
      </div>
      {children}
    </header>
  );
}
