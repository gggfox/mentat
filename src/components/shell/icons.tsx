import type React from "react";

export type TabIconName =
  "trips" | "habits" | "review" | "weight" | "library" | "study" | "bookmarks" | "profile" | "more";

const STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinejoin: "miter" } as const;

const PATHS: Record<TabIconName, React.ReactNode> = {
  trips: (
    <>
      <path d="M9 11l5-7 5 7" />
      <path d="M3 11h22l-3 13H6z" />
      <path d="M10 15v5 M14 15v5 M18 15v5" />
    </>
  ),
  habits: (
    <>
      <path d="M7 16l4 4-4 4-4-4z M14 9l4 4-4 4-4-4z" />
      <path d="M21 2l4 4-4 4-4-4z" fill="currentColor" />
    </>
  ),
  review: (
    <>
      <path d="M14 2l12 12-12 12L2 14z M14 8l6 6-6 6-6-6z" />
      <path d="M14 12l2 2-2 2-2-2z" fill="currentColor" />
    </>
  ),
  weight: (
    <>
      <path d="M9 3h10l6 6v10l-6 6H9l-6-6V9z" />
      <path d="M11.5 8h5l3.5 3.5v5L16.5 20h-5L8 16.5v-5z" />
      <path d="M14 14l3-3" />
      <path d="M12.5 14l1.5 1.5 1.5-1.5-1.5-1.5z" fill="currentColor" />
    </>
  ),
  library: <path d="M4 3h6v22H4z M11 3h6v22h-6z M18 3h6v22h-6z M4 8h6 M11 8h6 M18 8h6" />,
  study: (
    <>
      <path d="M14 4l12 6-12 6L2 10z M7 13v6l7 4 7-4v-6" />
      <path d="M24.5 11v9" />
      <path d="M14 8.5l3 1.5-3 1.5-3-1.5z" fill="currentColor" />
    </>
  ),
  bookmarks: <path d="M6 3h16v22l-8-6-8 6z" />,
  more: <path d="M3 3h8v8H3z M17 3h8v8h-8z M3 17h8v8H3z M17 17h8v8h-8z" />,
  profile: (
    <>
      <path d="M14 2l6 6-6 6-6-6z" />
      <path d="M3 26v-4l5-5h12l5 5v4z" />
    </>
  ),
};

export function TabIcon({ name }: Readonly<{ name: TabIconName }>) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <g {...STROKE}>{PATHS[name]}</g>
    </svg>
  );
}

export type GlyphName = "basket" | "bag" | "planned" | "done";

const GLYPHS: Record<GlyphName, React.ReactNode> = {
  basket: PATHS.trips,
  bag: (
    <>
      <path d="M5 9h18l2 16H3z" />
      <path d="M10 12V6l2-2h4l2 2v6" />
    </>
  ),
  planned: (
    <>
      <path d="M14 2l12 12-12 12L2 14z" />
      <path d="M14 9l5 5-5 5-5-5z" />
    </>
  ),
  done: (
    <>
      <path d="M14 2l12 12-12 12L2 14z" fill="currentColor" />
      <path d="M8.5 14l4 4 7-8" stroke="var(--glyph-mark, var(--bg))" strokeWidth={2.5} />
    </>
  ),
};

export function Glyph({ name, size = 24 }: Readonly<{ name: GlyphName; size?: number }>) {
  return (
    <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true" focusable="false" className="glyph">
      <g {...STROKE}>{GLYPHS[name]}</g>
    </svg>
  );
}

export function Logo({ word = true }: Readonly<{ word?: boolean }>) {
  return (
    <svg
      viewBox={word ? "0 0 182 26" : "0 0 26 26"}
      role="img"
      aria-label="Mentat"
      focusable="false"
      style={{ aspectRatio: word ? "182 / 26" : "1" }}
    >
      <g fill="none" stroke="currentColor" strokeWidth={3} strokeLinejoin="miter">
        <path d="M13 2L24 13 13 24 2 13z" fill="var(--pupil)" />
        <path d="M13 7l6 6-6 6-6-6z" fill="var(--iris)" strokeWidth={2} />
        <path d="M13 10.5l2.5 2.5-2.5 2.5-2.5-2.5z" fill="var(--lead)" stroke="none" />
      </g>
      {word && (
        <g transform="translate(34 2)" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinejoin="miter">
          <path d="M2 21V2l9 10 9-10v19" />
          <path d="M32 2h13M32 2v19h13M32 11.5h10" />
          <path d="M57 21V2l14 19V2" />
          <path d="M83 2h15M90.5 2v19" />
          <path d="M107 21L115 2l8 19M110 14h10" />
          <path d="M130 2h15M137.5 2v19" />
        </g>
      )}
    </svg>
  );
}
