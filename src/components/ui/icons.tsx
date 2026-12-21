import type React from "react";

export type IconProps = {
  size?: number;
  className?: string;
  color?: string;
  role?: React.AriaRole;
  "aria-label"?: string;
  "aria-hidden"?: boolean | "true";
};

export type IconComponent = (props: Readonly<IconProps>) => React.JSX.Element;

function Shape({ d, size = 18, className, color, role, "aria-label": label }: Readonly<IconProps & { d: string }>) {
  const shape = {
    viewBox: "0 0 24 24",
    width: size,
    height: size,
    className: className ? `ui-glyph ${className}` : "ui-glyph",
    fill: "none",
    stroke: color ?? "currentColor",
    strokeWidth: 2,
    strokeLinejoin: "miter",
    focusable: "false",
  } as const;
  if (label) {
    return (
      <svg {...shape} role={role ?? "img"} aria-label={label}>
        <path d={d} vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }
  return (
    <svg {...shape} aria-hidden="true">
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Plus(props: Readonly<IconProps>) {
  return <Shape d="M12 4v16M4 12h16" {...props} />;
}

export function Minus(props: Readonly<IconProps>) {
  return <Shape d="M4 12h16" {...props} />;
}

export function X(props: Readonly<IconProps>) {
  return <Shape d="M5 5l14 14M19 5L5 19" {...props} />;
}

export function Check(props: Readonly<IconProps>) {
  return <Shape d="M4 12l5 5L20 6" {...props} />;
}

export function ChevronDown(props: Readonly<IconProps>) {
  return <Shape d="M5 8l7 7 7-7" {...props} />;
}

export function ChevronLeft(props: Readonly<IconProps>) {
  return <Shape d="M15 6l-6 6 6 6" {...props} />;
}

export function ChevronRight(props: Readonly<IconProps>) {
  return <Shape d="M9 6l6 6-6 6" {...props} />;
}

export function ArrowLeft(props: Readonly<IconProps>) {
  return <Shape d="M20 12H5M11 6l-6 6 6 6" {...props} />;
}

export function ArrowUp(props: Readonly<IconProps>) {
  return <Shape d="M12 20V5M6 11l6-6 6 6" {...props} />;
}

export function ArrowDown(props: Readonly<IconProps>) {
  return <Shape d="M12 4v15M6 13l6 6 6-6" {...props} />;
}

export function ArrowDownUp(props: Readonly<IconProps>) {
  return <Shape d="M7 3v18M3 17l4 4 4-4M17 21V3M13 7l4-4 4 4" {...props} />;
}

export function Loader2(props: Readonly<IconProps>) {
  return <Shape d="M12 3h4l5 5v8l-5 5H8l-5-5V8" {...props} />;
}

export function Trash2(props: Readonly<IconProps>) {
  return <Shape d="M3 6h18M9 6V3h6v3M5 6l2 15h10l2-15M10 10v7M14 10v7" {...props} />;
}

export function Pencil(props: Readonly<IconProps>) {
  return <Shape d="M4 20l1-5L16 4l4 4L9 19zM13 7l4 4" {...props} />;
}

export function AlertTriangle(props: Readonly<IconProps>) {
  return <Shape d="M12 3l10 18H2zM12 10v4M12 17v1" {...props} />;
}

export function Search(props: Readonly<IconProps>) {
  return <Shape d="M8 3h5l4 4v5l-4 4H8l-4-4V7zM15 15l6 6" {...props} />;
}

export function Flame(props: Readonly<IconProps>) {
  return <Shape d="M12 2l6 8v6l-6 6-6-6v-6l3 3z" {...props} />;
}

export function FileUp(props: Readonly<IconProps>) {
  return <Shape d="M5 2h10l4 4v16H5zM14 2v5h5M12 18v-7M9 14l3-3 3 3" {...props} />;
}

export function Upload(props: Readonly<IconProps>) {
  return <Shape d="M12 16V4M7 9l5-5 5 5M4 15v5h16v-5" {...props} />;
}

export function Download(props: Readonly<IconProps>) {
  return <Shape d="M12 4v12M7 11l5 5 5-5M4 15v5h16v-5" {...props} />;
}

export function Copy(props: Readonly<IconProps>) {
  return <Shape d="M12 9h9v12H9V12zM15 5V3H3v12h2" {...props} />;
}

export function Tag(props: Readonly<IconProps>) {
  return <Shape d="M3 3h9l9 9-9 9-9-9zM7 7h2v2H7z" {...props} />;
}

export function Sun(props: Readonly<IconProps>) {
  return <Shape d="M12 7l5 5-5 5-5-5zM12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M20 4l-2 2M4 20l2-2" {...props} />;
}

export function Moon(props: Readonly<IconProps>) {
  return <Shape d="M16 2L7 6v12l9 4-4-6V8z" {...props} />;
}

export function Monitor(props: Readonly<IconProps>) {
  return <Shape d="M6 4h15v9l-3 3H3V7zM8 21h8M12 16v5" {...props} />;
}

export function Sparkles(props: Readonly<IconProps>) {
  return <Shape d="M12 2l2 8 8 2-8 2-2 8-2-8-8-2 8-2z" {...props} />;
}

export function Scale(props: Readonly<IconProps>) {
  return <Shape d="M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 12l3-3" {...props} />;
}

export function RotateCw(props: Readonly<IconProps>) {
  return <Shape d="M20 3v5h-5M20 8l-4-4H8L4 9v6l4 5h8l4-5" {...props} />;
}

export function RotateCcw(props: Readonly<IconProps>) {
  return <Shape d="M4 3v5h5M4 8l4-4h8l4 5v6l-4 5H8l-4-5" {...props} />;
}

export function PlusCircle(props: Readonly<IconProps>) {
  return <Shape d="M12 2l10 10-10 10L2 12zM12 8v8M8 12h8" {...props} />;
}

export function PlugZap(props: Readonly<IconProps>) {
  return <Shape d="M9 2v5M15 2v5M6 7h12v4l-4 5h-4l-4-5zM12 16v6" {...props} />;
}

export function PenTool(props: Readonly<IconProps>) {
  return <Shape d="M12 2l7 9-3 8H8l-3-8zM12 2v9M8 22h8" {...props} />;
}

export function Pause(props: Readonly<IconProps>) {
  return <Shape d="M8 5v14M16 5v14" {...props} />;
}

export function PartyPopper(props: Readonly<IconProps>) {
  return <Shape d="M3 21l5-13 8 8zM14 2v3M20 4l-2 2M22 10h-3M8 8l8 8" {...props} />;
}

export function NotebookPen(props: Readonly<IconProps>) {
  return <Shape d="M4 2h11l3 3v6M4 2v20h8M8 8h6M8 12h4M14 22l1-4 6-6 2 2-6 6z" {...props} />;
}

export function BookOpen(props: Readonly<IconProps>) {
  return <Shape d="M2 4h7l3 3 3-3h7v15h-7l-3 2-3-2H2zM12 7v14" {...props} />;
}

export function Merge(props: Readonly<IconProps>) {
  return <Shape d="M6 3v6l6 6v6M18 3v6l-6 6" {...props} />;
}

export function LogOut(props: Readonly<IconProps>) {
  return <Shape d="M11 3H4v18h7M16 7l5 5-5 5M21 12H9" {...props} />;
}

export function Link2(props: Readonly<IconProps>) {
  return <Shape d="M10 7H6l-4 5 4 5h4M14 7h4l4 5-4 5h-4M8 12h8" {...props} />;
}

export function LayoutGrid(props: Readonly<IconProps>) {
  return <Shape d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" {...props} />;
}

export function CalendarDays(props: Readonly<IconProps>) {
  return <Shape d="M6 5h15v13l-3 3H3V8zM3 10h18M8 2v5M16 2v5M3 15h18M9 10v11M15 10v11" {...props} />;
}

export function CalendarRange(props: Readonly<IconProps>) {
  return <Shape d="M6 5h15v13l-3 3H3V8zM3 10h18M8 2v5M16 2v5M3 13h18M3 17h18" {...props} />;
}

export function Layers(props: Readonly<IconProps>) {
  return <Shape d="M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5" {...props} />;
}

export function KeyRound(props: Readonly<IconProps>) {
  return <Shape d="M8 3l5 5-5 5-5-5zM11 10l10 10M16 15l2-2M19 18l2-2" {...props} />;
}

export function ImagePlus(props: Readonly<IconProps>) {
  return <Shape d="M3 4h11M3 4v17h15l3-3v-7M3 16l5-5 5 5 3-3 5 5M18 2v6M15 5h6" {...props} />;
}

export function GraduationCap(props: Readonly<IconProps>) {
  return <Shape d="M12 4l10 5-10 5L2 9zM6 11v5l6 3 6-3v-5M22 9v6" {...props} />;
}

export function Flag(props: Readonly<IconProps>) {
  return <Shape d="M5 22V3M5 4h14l-4 5 4 5H5" {...props} />;
}

export function ExternalLink(props: Readonly<IconProps>) {
  return <Shape d="M14 3h7v7M21 3l-9 9M18 14v7H3V6h7" {...props} />;
}

export function Archive(props: Readonly<IconProps>) {
  return <Shape d="M3 4h18v5H3zM5 9v12h14V9M10 13h4" {...props} />;
}
