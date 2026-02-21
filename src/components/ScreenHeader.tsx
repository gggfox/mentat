import type React from "react";
import { useTheme } from "@/context/ThemeContext";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  children?: React.ReactNode;
}

export function ScreenHeader({
  title,
  subtitle,
  left,
  children,
}: Readonly<ScreenHeaderProps>) {
  const { colors } = useTheme();

  return (
    <header
      style={{
        padding: "16px 20px",
        background: colors.card,
        borderBottom: `1px solid ${colors.border}`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          marginBottom: children ? 14 : 0,
        }}
      >
        {left && <div style={{ marginRight: 12 }}>{left}</div>}
        <div style={{ flex: 1 }}>
          <h1
            style={{
              fontSize: left ? 22 : 28,
              fontWeight: 800,
              color: colors.text,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              margin: 0,
            }}
          >
            {title}
          </h1>
          {subtitle && (
            <p
              style={{
                fontSize: 15,
                color: colors.textSecondary,
                marginTop: 4,
              }}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {children}
    </header>
  );
}
