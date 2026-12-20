declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

export function loadDiagramDialog() {
  window.EXCALIDRAW_ASSET_PATH = "/excalidraw/";
  return import("./DiagramDialog");
}
