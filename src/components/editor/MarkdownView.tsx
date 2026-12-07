import type React from "react";
import { useQuery } from "convex/react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import "katex/dist/katex.min.css";
import { api } from "../../../convex/_generated/api";
import {
  DIAGRAM_TITLE,
  MENTAT_FILE_SCHEME,
  parseMentatFileLink,
} from "../../../convex/library/editorFile";
import "./editor.css";

function MentatImage({ src, alt, title }: React.ImgHTMLAttributes<HTMLImageElement>) {
  const storageId = typeof src === "string" ? parseMentatFileLink(src) : null;
  const url = useQuery(api.editorFiles.url, storageId ? { storageId } : "skip");
  const shown = storageId ? url : src;
  if (!shown) return null;
  return (
    <img
      src={typeof shown === "string" ? shown : undefined}
      alt={alt?.replace(/\|\d+\.\d{2}$/, "")}
      loading="lazy"
      className={title === DIAGRAM_TITLE ? "markdown-diagram" : undefined}
    />
  );
}

function Link(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...props} target="_blank" rel="noreferrer" />;
}

function urlTransform(url: string): string {
  return url.startsWith(MENTAT_FILE_SCHEME) ? url : defaultUrlTransform(url);
}

/** Shows Markdown with GFM, KaTeX math, images, and diagrams. Raw HTML in the text stays text. */
export function MarkdownView({ source }: Readonly<{ source: string }>) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        urlTransform={urlTransform}
        components={{ img: MentatImage, a: Link }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
