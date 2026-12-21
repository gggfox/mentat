import type React from "react";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "./Button";
import "./ui.css";

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
};

type NoticeOptions = {
  title: string;
  message?: string;
};

type Request = { id: number; resolve: (value: boolean) => void } & (
  | { kind: "confirm"; options: ConfirmOptions }
  | { kind: "notice"; options: NoticeOptions }
);

export type DialogApi = {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  notice: (options: NoticeOptions) => Promise<void>;
};

const DialogContext = createContext<DialogApi | null>(null);

export function DialogProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [queue, setQueue] = useState<readonly Request[]>([]);
  const nextId = useRef(0);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setQueue((items) => [...items, { id: nextId.current++, kind: "confirm", options, resolve }]);
      }),
    [],
  );
  const notice = useCallback(
    (options: NoticeOptions) =>
      new Promise<void>((resolve) => {
        setQueue((items) => [...items, { id: nextId.current++, kind: "notice", options, resolve: () => resolve() }]);
      }),
    [],
  );
  const api = useMemo(() => ({ confirm, notice }), [confirm, notice]);
  const current = queue[0];

  const settle = (value: boolean) => {
    current?.resolve(value);
    setQueue((items) => items.slice(1));
  };

  return (
    <DialogContext.Provider value={api}>
      {children}
      {current && <AppDialog key={current.id} request={current} onSettle={settle} />}
    </DialogContext.Provider>
  );
}

export function useDialog(): DialogApi {
  const api = useContext(DialogContext);
  if (!api) throw new Error("useDialog needs a DialogProvider");
  return api;
}

function AppDialog({ request, onSettle }: Readonly<{ request: Request; onSettle: (value: boolean) => void }>) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const messageId = useId();
  const { title, message } = request.options;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="ch ui-dialog"
      role={request.kind === "confirm" ? "alertdialog" : "dialog"}
      aria-labelledby={titleId}
      aria-describedby={message ? messageId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onSettle(false);
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onSettle(false);
      }}
    >
      <h2 id={titleId} className="ui-dialog-title">
        {title}
      </h2>
      {message && (
        <p id={messageId} className="ui-dialog-message">
          {message}
        </p>
      )}
      <div className="ui-dialog-actions">
        {request.kind === "confirm" ? (
          <>
            <Button variant="secondary" autoFocus onClick={() => onSettle(false)}>
              {request.options.cancelLabel ?? "Cancel"}
            </Button>
            <Button variant={request.options.danger ? "danger" : "primary"} onClick={() => onSettle(true)}>
              {request.options.confirmLabel}
            </Button>
          </>
        ) : (
          <Button autoFocus onClick={() => onSettle(true)}>
            OK
          </Button>
        )}
      </div>
    </dialog>
  );
}
