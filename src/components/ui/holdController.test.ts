import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ARMED_HINT,
  ARM_MS,
  createHoldController,
  HOLD_MS,
  SHORT_HINT,
  type HoldController,
  type HoldState,
} from "./holdController";

let clock = 0;
let confirms = 0;
let last: HoldState;
let controller: HoldController;

function setup() {
  clock = 0;
  confirms = 0;
  controller = createHoldController({
    now: () => clock,
    requestFrame: (callback) => window.setTimeout(callback, 16),
    cancelFrame: (id) => window.clearTimeout(id),
    setTimer: (callback, ms) => window.setTimeout(callback, ms),
    clearTimer: (id) => window.clearTimeout(id),
    onChange: (state) => {
      last = state;
    },
    onConfirm: () => {
      confirms += 1;
    },
  });
}

function advance(ms: number) {
  clock += ms;
  vi.advanceTimersByTime(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  setup();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("HoldToRemove controller", () => {
  it("shows progress while the pointer holds", () => {
    controller.press(1);
    advance(HOLD_MS / 2);
    expect(last.holding).toBe(true);
    expect(last.progress).toBeGreaterThan(0.4);
    expect(last.progress).toBeLessThan(0.6);
    expect(confirms).toBe(0);
  });

  it("confirms once after a full hold", () => {
    controller.press(1);
    advance(HOLD_MS + 50);
    expect(confirms).toBe(1);
    advance(5000);
    expect(confirms).toBe(1);
    expect(last.progress).toBe(0);
  });

  it("cancels on an early release and hints after a short press", () => {
    controller.press(1);
    advance(200);
    controller.release(1);
    expect(last).toMatchObject({ progress: 0, holding: false, hint: SHORT_HINT });
    advance(HOLD_MS * 2);
    expect(confirms).toBe(0);
    expect(last.hint).toBe("");
  });

  it("cancels without a hint on a long release before the end", () => {
    controller.press(1);
    advance(1000);
    controller.release(1);
    expect(last.hint).toBe("");
    advance(HOLD_MS);
    expect(confirms).toBe(0);
  });

  it("cancels when the pointer moves off", () => {
    controller.press(1);
    advance(600);
    controller.move(1, false);
    expect(last).toMatchObject({ progress: 0, holding: false });
    advance(HOLD_MS * 2);
    expect(confirms).toBe(0);
  });

  it("keeps holding when the pointer moves inside", () => {
    controller.press(1);
    advance(600);
    controller.move(1, true);
    advance(HOLD_MS);
    expect(confirms).toBe(1);
  });

  it("ignores the release of a pointer that did not start the hold", () => {
    controller.press(1);
    advance(300);
    controller.release(2);
    advance(HOLD_MS);
    expect(confirms).toBe(1);
  });

  it("needs two keyboard activations to confirm", () => {
    controller.activate();
    expect(last).toMatchObject({ armed: true, hint: ARMED_HINT });
    expect(confirms).toBe(0);
    controller.activate();
    expect(confirms).toBe(1);
    expect(last.armed).toBe(false);
  });

  it("disarms after a pause or on blur", () => {
    controller.activate();
    advance(ARM_MS + 10);
    expect(last.armed).toBe(false);
    controller.activate();
    controller.blur();
    expect(last.armed).toBe(false);
    controller.activate();
    expect(confirms).toBe(0);
  });

  it("does not confirm when it is destroyed during a hold", () => {
    controller.press(1);
    advance(800);
    controller.destroy();
    advance(HOLD_MS * 2);
    expect(confirms).toBe(0);
  });

  it("does not confirm after a keyboard arm and destroy", () => {
    controller.activate();
    controller.destroy();
    advance(ARM_MS * 2);
    expect(confirms).toBe(0);
  });
});

describe("HoldToRemove controller: touch and system interruptions", () => {
  it("cancels with no hint when the browser takes the pointer (scroll)", () => {
    controller.press(1);
    advance(200);
    controller.cancel(1);
    expect(last.holding).toBe(false);
    expect(last.progress).toBe(0);
    expect(last.hint).toBe("");
    advance(HOLD_MS * 2);
    expect(confirms).toBe(0);
  });

  it("cancels the hold when a second finger touches", () => {
    controller.press(1);
    advance(300);
    controller.press(2);
    expect(last.holding).toBe(false);
    advance(HOLD_MS * 2);
    expect(confirms).toBe(0);
    controller.release(1);
    expect(last.hint).toBe("");
  });

  it("cancels when the page hides during a hold", () => {
    controller.press(1);
    advance(600);
    controller.interrupt();
    advance(HOLD_MS * 2);
    expect(confirms).toBe(0);
    expect(last.progress).toBe(0);
  });

  it("disarms when the page hides after the first activation", () => {
    controller.activate();
    controller.interrupt();
    expect(last.armed).toBe(false);
    controller.activate();
    expect(confirms).toBe(0);
  });

  it("ignores activations that come from key repeat", () => {
    controller.activate({ repeat: true });
    controller.activate({ repeat: true });
    controller.activate();
    controller.activate({ repeat: true });
    controller.activate({ repeat: true });
    expect(confirms).toBe(0);
    controller.activate();
    expect(confirms).toBe(1);
  });
});
