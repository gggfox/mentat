---
status: accepted
---

# Milkdown Crepe editor and Excalidraw diagrams as SVG files

Facts and written Documents store Markdown. We edit it with Milkdown Crepe. An Excalidraw diagram is an SVG file in Convex file storage with the scene embedded in the SVG. The Markdown holds only an image link: `![Alt](mentat-file:<storageId> "excalidraw")`. The research is in `docs/research/markdown-editor.md`.

```mermaid
flowchart LR
  M[Markdown field] -->|"mentat-file:ID 'excalidraw'"| F[(SVG file with embedded scene)]
  F -->|loadFromBlob| X[Excalidraw dialog]
  X -->|exportToSvg, exportEmbedScene| F2[(New SVG file)]
  F2 -->|new link| M
```

## Considered options

- **Tiptap with `@tiptap/markdown`**: smaller core and headless. In a spike, `$5 and $6` became inline math and the next save changed the text.
- **Milkdown Crepe** (selected): Markdown is the model. Math round trip was correct in the spike. Upload and link mapping hooks exist (`onUpload`, `proxyDomURL`).
- **Scene JSON in a fenced block**: one field holds all. The JSON is not readable and fills the 10,000-character field limit.
- **SVG with embedded scene** (selected): a normal GFM image that any viewer can show, with the scene inside the same file.

## Consequences

- Saved Markdown depends on the `mentat-file:` scheme and the `"excalidraw"` title. A change later needs a data migration.
- Each diagram edit writes a new file. The app must delete the old file and count bytes against the 50 MB limit.
- Crepe brings Vue, CodeMirror and KaTeX into the client bundle. Load the editor and Excalidraw only on pages that edit.
- The editor is replaceable, because the stored format is plain Markdown.
