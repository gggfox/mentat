import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { detailFlag } from "@/lib/errorDetail";
import { RouteError } from "./RouteError";

function render(showDetail = false, error: Error = new Error("secret cause")): string {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return renderToStaticMarkup(
    createElement(RouteError, {
      error,
      reset: () => undefined,

      showDetail,
    }),
  );
}

describe("RouteError", () => {
  it("asks for a reload when a screen chunk of an old deployment is gone", () => {
    const html = render(
      false,
      new TypeError(
        "Failed to fetch dynamically imported module: https://mentat.gggfox.com/assets/library-Cfewce0u.js",
      ),
    );
    expect(html).toContain("A new version of the app is available");
    expect(html).toContain("Reload");
    expect(html).not.toContain("Try again");
  });

  it("keeps Try again for other errors", () => {
    expect(render()).toContain("Try again");
  });

  it("hides the error message by default", () => {
    expect(render()).not.toContain("secret cause");
  });

  it("shows the error message when the detail flag is on", () => {
    expect(render(true)).toContain("secret cause");
  });
});

describe("detailFlag", () => {
  it.each([
    [{ showErrorDetail: true }, true],
    [{ showErrorDetail: false }, false],
    [{}, false],
    [undefined, false],
    [null, false],
  ])("reads %j as %s", (data, expected) => {
    expect(detailFlag(data)).toBe(expected);
  });
});

describe("RouteError reference", () => {
  it("shows a short reference code and hides the message", () => {
    const html = render();
    expect(html).toMatch(/Reference: E-[0-9A-F]{6}/);
    expect(html).not.toContain("secret cause");
  });

  it("shows the same code for the same error", () => {
    expect(render()).toBe(render());
  });
});
