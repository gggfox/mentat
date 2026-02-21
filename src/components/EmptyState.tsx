import type { LucideIcon } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  iconSize?: number;
}

export function EmptyState({
  icon: Icon,
  title,
  subtitle,
  iconSize = 72,
}: Readonly<EmptyStateProps>) {
  const { colors } = useTheme();

  return (
    <div style={{ textAlign: "center", paddingTop: 70 }}>
      <Icon size={iconSize} color={colors.disabled} style={{ margin: "0 auto" }} />
      <p
        style={{
          fontSize: 19,
          fontWeight: 700,
          color: colors.text,
          marginTop: 18,
        }}
      >
        {title}
      </p>
      <p
        style={{
          fontSize: 15,
          color: colors.textSecondary,
          marginTop: 8,
        }}
      >
        {subtitle}
      </p>
    </div>
  );
}
