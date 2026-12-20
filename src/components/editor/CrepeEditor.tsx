import { useEffect, useRef } from "react";
import { Crepe } from "@milkdown/crepe";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import type { EditorFiles } from "./useEditorFiles";

export type CrepeEditorProps = EditorFiles & {
  value: string;
  onChange: (markdown: string) => void;
  onUploadError: (message: string) => void;
  placeholder?: string;
  label: string;
};

const HANDLE_GAP_PX = 6;

/** The Milkdown Crepe editor. It needs the DOM, so load it only on the client. */
export default function CrepeEditor({
  value,
  onChange,
  onUploadError,
  upload,
  resolveUrl,
  placeholder,
  label,
}: Readonly<CrepeEditorProps>) {
  const root = useRef<HTMLDivElement>(null);
  const crepe = useRef<Crepe | null>(null);
  const shown = useRef(value);
  const latest = useRef({ onChange, onUploadError, upload, resolveUrl });
  latest.current = { onChange, onUploadError, upload, resolveUrl };

  useEffect(() => {
    const editor = new Crepe({
      root: root.current,
      defaultValue: shown.current,
      featureConfigs: {
        [Crepe.Feature.Placeholder]: { text: placeholder, mode: "doc" },
        [Crepe.Feature.BlockEdit]: { blockHandle: { getOffset: () => HANDLE_GAP_PX } },
        [Crepe.Feature.ImageBlock]: {
          onUpload: async (file) => {
            try {
              return await latest.current.upload(file);
            } catch (error) {
              latest.current.onUploadError(error instanceof Error ? error.message : String(error));
              throw error;
            }
          },
          proxyDomURL: (url) => latest.current.resolveUrl(url),
        },
      },
    });
    editor.on((listener) =>
      listener.markdownUpdated((_ctx, markdown) => {
        shown.current = markdown;
        latest.current.onChange(markdown);
      }),
    );
    let active = true;
    const created = editor.create().then(() => {
      if (active) crepe.current = editor;
    });
    return () => {
      active = false;
      crepe.current = null;
      void created.then(() => editor.destroy());
    };
  }, [placeholder]);

  useEffect(() => {
    if (value === shown.current || !crepe.current) return;
    shown.current = value;
    crepe.current.setMarkdown(value);
  }, [value]);

  return <div ref={root} className="rich-editor-surface" role="group" aria-label={label} />;
}
