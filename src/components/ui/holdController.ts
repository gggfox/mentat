export const HOLD_MS = 1500;
export const SHORT_PRESS_MS = 500;
export const ARM_MS = 4000;
export const HINT_MS = 1800;
export const RESET_MS = 300;

export const SHORT_HINT = "Keep holding for 1.5 seconds.";
export const ARMED_HINT = "Activate again to remove.";

export type HoldState = {
  progress: number;
  holding: boolean;
  armed: boolean;
  hint: string;
};

export const IDLE_HOLD: HoldState = { progress: 0, holding: false, armed: false, hint: "" };

export type HoldDeps = {
  holdMs?: number;
  now: () => number;
  requestFrame: (callback: () => void) => number;
  cancelFrame: (id: number) => void;
  setTimer: (callback: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
  onChange: (state: HoldState) => void;
  onConfirm: () => void;
};

export type HoldController = {
  press: (pointerId: number) => void;
  move: (pointerId: number, inside: boolean) => void;
  release: (pointerId: number) => void;
  cancel: (pointerId: number) => void;
  interrupt: () => void;
  activate: (options?: { repeat?: boolean }) => void;
  blur: () => void;
  destroy: () => void;
};

export function createHoldController(deps: HoldDeps): HoldController {
  const holdMs = deps.holdMs ?? HOLD_MS;
  let state = IDLE_HOLD;
  let pointer: number | null = null;
  let startedAt = 0;
  let frame = 0;
  let armTimer = 0;
  let hintTimer = 0;
  let resetTimer = 0;
  let destroyed = false;

  const emit = (patch: Partial<HoldState>) => {
    if (destroyed) return;
    state = { ...state, ...patch };
    deps.onChange(state);
  };

  const clearTimers = () => [armTimer, hintTimer, resetTimer].forEach(deps.clearTimer);

  const stopFrame = () => {
    deps.cancelFrame(frame);
    frame = 0;
  };

  const confirm = () => {
    deps.onConfirm();
    resetTimer = deps.setTimer(() => emit(IDLE_HOLD), RESET_MS);
  };

  const tick = () => {
    const progress = Math.min(1, (deps.now() - startedAt) / holdMs);
    if (progress >= 1) {
      stopFrame();
      pointer = null;
      emit({ progress: 1, holding: false });
      confirm();
      return;
    }
    emit({ progress });
    frame = deps.requestFrame(tick);
  };

  const cancelHold = (hint: string) => {
    stopFrame();
    pointer = null;
    emit({ progress: 0, holding: false, hint });
    if (hint) hintTimer = deps.setTimer(() => emit({ hint: "" }), HINT_MS);
  };

  const disarm = () => {
    deps.clearTimer(armTimer);
    if (state.armed) emit({ armed: false, hint: "" });
  };

  return {
    press(pointerId) {
      if (destroyed) return;
      if (pointer !== null) {
        if (pointer !== pointerId) cancelHold("");
        return;
      }
      clearTimers();
      pointer = pointerId;
      startedAt = deps.now();
      emit({ progress: 0, holding: true, armed: false, hint: "" });
      frame = deps.requestFrame(tick);
    },
    move(pointerId, inside) {
      if (pointer === pointerId && !inside) cancelHold("");
    },
    release(pointerId) {
      if (pointer === pointerId) cancelHold(deps.now() - startedAt < SHORT_PRESS_MS ? SHORT_HINT : "");
    },
    cancel(pointerId) {
      if (pointer === pointerId) cancelHold("");
    },
    interrupt() {
      if (pointer !== null) cancelHold("");
      disarm();
    },
    activate(options) {
      if (destroyed || options?.repeat) return;
      if (!state.armed) {
        emit({ armed: true, hint: ARMED_HINT });
        armTimer = deps.setTimer(disarm, ARM_MS);
        return;
      }
      deps.clearTimer(armTimer);
      emit({ armed: false, hint: "" });
      confirm();
    },
    blur: disarm,
    destroy() {
      destroyed = true;
      stopFrame();
      clearTimers();
    },
  };
}
