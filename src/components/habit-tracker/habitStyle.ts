import type { CSSProperties } from "react";

export function habitStyle(color: string): CSSProperties {
  const style: CSSProperties & Record<"--habit", string> = { "--habit": color };
  return style;
}
