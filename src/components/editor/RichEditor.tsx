import { lazy, Suspense, useState } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { PenTool } from "lucide-react";
import { Button } from "@/components/ui";
import { cx } from "@/components/ui/cx";
import { appendDiagram, diagramMarkdown, type DiagramLink, findDiagrams, replaceDiagram } from "@/lib/editorMarkdown";
import { useEditorFiles } from "./useEditorFiles";
import "./editor.css";

const CrepeEditor = lazy(() => import("./CrepeEditor"));
const DiagramDialog = lazy(() => import("./DiagramDialog"));

type RichEditorProps = {
  value: string;
  onChange: (markdown: string) => void;
  label: string;
  placeholder?: string;
  maxLength: number;
};

/**
 * The one Markdown editor of the app, for Fact fields and written Documents.
 * It has math (`$…$`, `$$…$$`), images, and Excalidraw diagrams. See ADR 0002.
 */
export function RichEditor({ value, onChange, label, placeholder, maxLength }: Readonly<RichEditorProps>) {
  const files = useEditorFiles();
  const [dialog, setDialog] = useState<{ diagram: DiagramLink | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const diagrams = findDiagrams(value);
  const loading = <div className="rich-editor-loading">Loading the editor…</div>;

  const saveDiagram = async (svg: Blob, alt: string) => {
    const link = diagramMarkdown(alt, await files.upload(svg));
    const old = dialog?.diagram;
    onChange(old ? replaceDiagram(value, old, link) : appendDiagram(value, link));
  };

  return (
    <div className="rich-editor">
      <ClientOnly fallback={loading}>
        <Suspense fallback={loading}>
          <CrepeEditor
            value={value}
            onChange={(markdown) => {
              setError(null);
              onChange(markdown);
            }}
            onUploadError={setError}
            upload={files.upload}
            resolveUrl={files.resolveUrl}
            placeholder={placeholder}
            label={label}
          />
        </Suspense>
      </ClientOnly>
      <div className="rich-editor-footer">
        <Button variant="ghost" size="xs" icon={PenTool} onClick={() => setDialog({ diagram: null })}>
          Add diagram
        </Button>
        {diagrams.map((diagram, index) => (
          <Button
            key={`${diagram.storageId}-${index}`}
            variant="ghost"
            size="xs"
            onClick={() => setDialog({ diagram })}
          >
            Edit diagram {index + 1}
          </Button>
        ))}
        <span className={cx("rich-editor-count", value.length > maxLength && "over")}>
          {value.length.toLocaleString()} / {maxLength.toLocaleString()}
        </span>
      </div>
      {error && (
        <p className="rich-editor-error" role="alert">
          {error}
        </p>
      )}
      {dialog && (
        <ClientOnly>
          <Suspense fallback={<div className="diagram-dialog">{loading}</div>}>
            <DiagramDialog
              diagram={dialog.diagram}
              resolveUrl={files.resolveUrl}
              onSave={saveDiagram}
              onClose={() => setDialog(null)}
            />
          </Suspense>
        </ClientOnly>
      )}
    </div>
  );
}
