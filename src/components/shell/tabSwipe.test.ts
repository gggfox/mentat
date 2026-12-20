import { describe, expect, it } from "vitest";
import { parseHTML } from "linkedom";
import { blocksSwipe, directionOf, dragOffset, lockAxis, shouldCommit } from "./tabSwipe";

describe("tab swipe", () => {
  it("waits for 10 px of movement before it picks an axis", () => {
    expect(lockAxis({ dx: 6, dy: 2 })).toBeNull();
    expect(lockAxis({ dx: -30, dy: 8 })).toBe("x");
    expect(lockAxis({ dx: 12, dy: 14 })).toBe("y");
  });

  it("goes to the next tab on a left swipe and the previous tab on a right swipe", () => {
    expect(directionOf(-40)).toBe("next");
    expect(directionOf(40)).toBe("previous");
  });

  it("resists the drag when no tab is on that side", () => {
    expect(dragOffset(100, true)).toBe(100);
    expect(dragOffset(100, false)).toBe(20);
  });

  it("commits on 30% of the width or on a fast flick", () => {
    expect(shouldCommit({ dx: -120, ms: 900, width: 375 })).toBe(true);
    expect(shouldCommit({ dx: -40, ms: 200, width: 375 })).toBe(true);
    expect(shouldCommit({ dx: -40, ms: 800, width: 375 })).toBe(false);
    expect(shouldCommit({ dx: 15, ms: 20, width: 375 })).toBe(false);
  });

  it("does not start a swipe inside a dialog, a form field or a canvas editor", () => {
    const { document } = parseHTML(
      '<main><p id="text">Text</p><div role="dialog"><canvas id="canvas"></canvas></div><input id="field" /></main>',
    );
    const find = (id: string) => document.getElementById(id) ?? document.body;
    expect(blocksSwipe(find("text"))).toBe(false);
    expect(blocksSwipe(find("canvas"))).toBe(true);
    expect(blocksSwipe(find("field"))).toBe(true);
  });
});
