const clientOnly = () => {
  throw new Error("Excalidraw runs only in the browser.");
};

export const Excalidraw = clientOnly;
export const exportToSvg = clientOnly;
export const loadFromBlob = clientOnly;
export const convertToExcalidrawElements = clientOnly;
export const CaptureUpdateAction = { IMMEDIATELY: "IMMEDIATELY", NEVER: "NEVER", EVENTUALLY: "EVENTUALLY" };
export const FONT_FAMILY = { Nunito: 0 };
export const MainMenu = Object.assign(clientOnly, {
  DefaultItems: { ClearCanvas: clientOnly, Help: clientOnly },
});
