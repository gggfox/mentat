import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import postcss from "postcss";
import { Colors } from "@/constants/Colors";

const root = postcss.parse(readFileSync("src/styles/tokens.css", "utf8"));

function tokens(selector: string): Map<string, string> {
  const found = new Map<string, string>();
  root.walkRules((rule) => {
    if (!rule.selectors.includes(selector)) return;
    rule.walkDecls((decl) => {
      found.set(decl.prop, decl.value);
    });
  });
  return found;
}

const MAP: [keyof (typeof Colors)["light"], string][] = [
  ["background", "--bg"],
  ["card", "--panel"],
  ["text", "--ink"],
  ["textSecondary", "--mute"],
  ["textTertiary", "--mute"],
  ["accent", "--lead"],
  ["border", "--hair"],
  ["disabled", "--disabled"],
  ["tabBarInactive", "--fg"],
  ["iconOnAccent", "--on-lead"],
  ["error", "--alert"],
];

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe.each([
  ["light", ":root"],
  ["dark", '[data-theme="dark"]'],
] as const)("%s theme tokens", (theme, selector) => {
  const palette = tokens(selector);

  it("keeps Colors.ts in step with tokens.css", () => {
    for (const [key, token] of MAP) {
      expect(Colors[theme][key], key).toBe(palette.get(token));
    }
  });

  it("keeps text at AA contrast on its surfaces", () => {
    const get = (name: string) => palette.get(name) ?? "";
    const pairs: [string, string][] = [
      ["--ink", "--bg"],
      ["--ink", "--panel"],
      ["--mute", "--bg"],
      ["--mute", "--panel"],
      ["--fg", "--bg"],
      ["--on-lead", "--lead"],
      ["--on-alert", "--alert"],
      ["--alert", "--bg"],
      ["--ok", "--bg"],
    ];
    for (const [fg, bg] of pairs) {
      expect(contrast(get(fg), get(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
