import { useMemo, useState } from "react";
import { Excalidraw, exportToSvg, FONT_FAMILY, loadFromBlob, MainMenu } from "@excalidraw/excalidraw";
import type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { Button, Input } from "@/components/ui";
import { useTheme } from "@/context/ThemeContext";
import type { DiagramLink } from "@/lib/editorMarkdown";
import ConnectHandles from "./ConnectHandles";
import type { ConnectKind } from "./diagramConnect";

export type DiagramDialogProps = {
  diagram: DiagramLink | null;
  resolveUrl: (src: string) => Promise<string>;
  onSave: (svg: Blob, alt: string) => Promise<void>;
  onClose: () => void;
};

const UI_OPTIONS = {
  canvasActions: {
    changeViewBackgroundColor: false,
    export: false,
    loadScene: false,
    saveAsImage: false,
    saveToActiveFile: false,
    toggleTheme: false,
  },
  tools: { image: false },
} satisfies NonNullable<ExcalidrawProps["UIOptions"]>;

const MENTAT_STROKE = "#1d3f9e";

const MENTAT_ITEM_DEFAULTS = {
  currentItemStrokeColor: MENTAT_STROKE,
  currentItemBackgroundColor: "transparent",
  currentItemFillStyle: "solid",
  currentItemStrokeWidth: 1,
  currentItemStrokeStyle: "solid",
  currentItemRoughness: 0,
  currentItemRoundness: "sharp",
  currentItemArrowType: "sharp",
  currentItemFontFamily: FONT_FAMILY.Nunito,
} satisfies Partial<AppState>;

async function loadScene(diagram: DiagramLink, resolveUrl: DiagramDialogProps["resolveUrl"]) {
  const url = await resolveUrl(`mentat-file:${diagram.storageId}`);
  const blob = await (await fetch(url)).blob();
  const scene = await loadFromBlob(blob, null, null);
  return { elements: scene.elements, appState: { ...scene.appState, ...MENTAT_ITEM_DEFAULTS }, files: scene.files };
}

const NEW_SCENE = { appState: MENTAT_ITEM_DEFAULTS };

/** A full-screen Excalidraw canvas. Save exports an SVG file with the scene in it. */
export default function DiagramDialog({ diagram, resolveUrl, onSave, onClose }: Readonly<DiagramDialogProps>) {
  const { isDark } = useTheme();
  const [excalidraw, setExcalidraw] = useState<ExcalidrawImperativeAPI | null>(null);
  const [alt, setAlt] = useState(diagram?.alt.replace(/\|\d+\.\d{2}$/, "") ?? "");
  const [connectKind, setConnectKind] = useState<ConnectKind>("arrow");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialData = useMemo(() => (diagram ? loadScene(diagram, resolveUrl) : NEW_SCENE), [diagram, resolveUrl]);

  const handleSave = async () => {
    if (!excalidraw) return;
    const elements = excalidraw.getSceneElements();
    if (elements.length === 0) {
      setError("Draw something before you save.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const svg = await exportToSvg({
        elements,
        appState: { ...excalidraw.getAppState(), exportEmbedScene: true, exportBackground: true },
        files: excalidraw.getFiles(),
      });
      await onSave(new Blob([svg.outerHTML], { type: "image/svg+xml" }), alt);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="diagram-dialog" role="dialog" aria-modal="true" aria-label="Diagram">
      <div className="diagram-dialog-bar">
        <Input
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          placeholder="Describe the diagram"
          aria-label="Diagram description"
        />
        <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={handleSave} loading={saving}>
          Save
        </Button>
      </div>
      {error && (
        <p className="diagram-dialog-error" role="alert">
          {error}
        </p>
      )}
      <fieldset className="diagram-connect-switch">
        <legend>Connect with</legend>
        {(["arrow", "line"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={connectKind === option}
            onClick={() => setConnectKind(option)}
          >
            {option === "arrow" ? "Arrow" : "Line"}
          </button>
        ))}
      </fieldset>
      <div className="diagram-dialog-canvas">
        <Excalidraw
          excalidrawAPI={setExcalidraw}
          handleKeyboardGlobally
          initialData={initialData}
          theme={isDark ? "dark" : "light"}
          UIOptions={UI_OPTIONS}
        >
          <MainMenu>
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.DefaultItems.Help />
          </MainMenu>
        </Excalidraw>
        {excalidraw && <ConnectHandles api={excalidraw} kind={connectKind} />}
      </div>
    </div>
  );
}
