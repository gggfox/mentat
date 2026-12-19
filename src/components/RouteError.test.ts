import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { detailFlag } from "@/lib/errorDetail";
import { RouteError } from "./RouteError";

function render(showDetail?: boolean): string {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return renderToStaticMarkup(
    createElement(RouteError, {
      error: new Error("secret cause"),
      reset: () => undefined,
      info: undefined,
      showDetail,
    }),
  );
}

describe("RouteError", () => {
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
