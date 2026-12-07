# Research: Markdown editor with math and Excalidraw diagrams

Issue: #43. Map: #32. Next step: #44 builds the editor.

Date: 2026-12-06.

## Answer

Use **Milkdown Crepe** (`@milkdown/crepe`) as the one editor for Facts and written Documents.
Store each Excalidraw diagram as an **SVG file with the scene embedded** in Convex file storage.
The Markdown keeps only an image link to that file.

```mermaid
flowchart LR
  E[Milkdown Crepe editor] -->|getMarkdown| M[Markdown text in Convex]
  E -->|onUpload| S[(Convex file storage)]
  X[Excalidraw dialog] -->|exportToSvg + exportEmbedScene| S
  M -->|"![Alt](mentat-file:ID 'excalidraw')"| S
  S -->|loadFromBlob| X
```

## Needs (from #43)

| Need | Detail |
| --- | --- |
| Storage format | GitHub-style Markdown. The text stays readable and diffable. |
| Math | `$…$` and `$$…$$`, rendered with KaTeX. |
| Diagrams | Excalidraw-style. No Mermaid. |
| Images | Upload to Convex file storage. 50 MB per user. |
| Mobile | Works in the PWA on an iPhone. |
| Stack | React 19, TanStack Start, Vite. |

## Candidates

1. **Milkdown Crepe 7.24.0**: a Markdown-native editor. It uses ProseMirror for editing and remark for parse and output [M1].
2. **Tiptap 3.35.1 with `@tiptap/markdown`**: a ProseMirror editor. The Markdown extension parses and outputs Markdown [T1].

Versions are from `npm view` on 2026-12-06.

## Comparison

| Need | Milkdown Crepe | Tiptap + `@tiptap/markdown` |
| --- | --- | --- |
| Markdown storage | Native. `crepe.getMarkdown()` returns the text, and a `markdownUpdated` listener gives each change [M2]. The model goes through remark (mdast), so output is normal GFM. | Markdown is an extension on top of a JSON document [T1]. Each node must have its own `parseMarkdown` and `renderMarkdown` [T2]. |
| Math `$…$` | Built in (`Crepe.Feature.Latex`, KaTeX) [M3]. Uses `remark-math` [S1]. A guard plugin keeps `$5 and $6` as text [S1]. **Spike: round trip is correct** (see below). | `@tiptap/extension-mathematics` with KaTeX [T3]. Inline tokenizer is the regex `^\$([^$]+)\$(?!\$)` [S2]. **Spike: `$5 and $6` becomes math, and the output loses a space** (see below). |
| Math `$$…$$` | Saved as a `$$` block. In the editor it is a `LaTeX` code block with a KaTeX preview [S1]. | Saved as a `$$` block [S2]. The input rule is `$$$…$$$` [T4]. |
| Diagrams | No built-in Excalidraw. Use an image link plus our own Excalidraw dialog (same for both). | No built-in Excalidraw. Same plan. |
| Image upload | `ImageBlock` feature has `onUpload(file) => Promise<string>` for click and drag-and-drop [M4]. `proxyDomURL(url)` maps a stored link to a display URL [S3]. | `FileHandler` extension gives `onPaste` and `onDrop` [T5]. We write the upload UI and the image node view. |
| Mobile (iPhone PWA) | ProseMirror base. Not tested on a device in this research. | ProseMirror base. Not tested on a device in this research. |
| React 19 | `@milkdown/react` peer is `react: *` [N1]. Crepe is a vanilla class, so a React wrapper with `useEffect` is enough [M2]. | `@tiptap/react` peer includes `^19.0.0` [N1]. |
| TanStack Start SSR | Both need the DOM. Render the editor in `<ClientOnly>` [R1]. | Same. |
| Extra weight | Crepe depends on `vue` 3.5, CodeMirror 6, `dompurify` and `katex` 0.19 [N2]. The LaTeX feature needs the CodeMirror feature [S4]. | Smaller core. The math extension wants `katex` `^0.16.4 \|\| ^0.17.0 \|\| ^0.18.0` [N1]. |
| UI work for us | Toolbar, slash menu, block drag, tables and image block come ready [M3]. | Headless. We build menus and node views. |
| License | MIT [N1]. | MIT [N1]. |

### Spike: math round trip

A throwaway script (not in this PR) parsed and output this Markdown with each library:

```markdown
Energy is $E = mc^2$ and cost is $5 and $6.
```

| Library | Output |
| --- | --- |
| Milkdown Crepe 7.24.0 (jsdom) | `Energy is $E = mc^2$ and cost is \$5 and \$6.` |
| Tiptap 3.35.1 `MarkdownManager` | `Energy is $E = mc^2$ and cost is $5 and$6.` |

Milkdown keeps the text and escapes the dollar signs.
Tiptap makes an `inlineMath` node with the LaTeX `5 and`, and the next save changes the text.
Both kept `$$` blocks, images and an `excalidraw` fenced block unchanged.
Facts about money or shell variables use `$` often, so this is a data-loss risk for Tiptap.

## Excalidraw storage format

### Options

| Option | Markdown | Good | Bad |
| --- | --- | --- | --- |
| A. Fenced block with scene JSON | ` ```excalidraw ` + JSON | One field holds all. | The JSON has every element with all its fields. It is not readable, it makes diffs noisy, and it uses the 10,000-character field limit (#32) fast. Other Markdown viewers show raw JSON. RAG embeds noise. |
| B. **SVG with embedded scene in file storage** (selected) | `![Alt](mentat-file:ID "excalidraw")` | Normal GFM image. Any viewer can show the SVG. One file holds the picture and the scene. Counts in the 50 MB limit like other images. | Each edit writes a new file. We must delete the old file. |
| C. Scene JSON file plus a separate preview image | Image link + JSON link | Clear split. | Two files per diagram, two links to keep in step. |

### Format B in detail

Excalidraw can embed the scene in an exported SVG: set `appState.exportEmbedScene: true` on `exportToSvg` [X1].
The SVG then holds the scene as a base64 payload between `<!-- payload-start -->` and `<!-- payload-end -->` comments [X2].
`loadFromBlob(blob, null, null)` reads the scene back from the file [X3].

```mermaid
sequenceDiagram
  participant U as User
  participant D as Excalidraw dialog
  participant C as Convex
  U->>D: Tap diagram
  D->>C: GET file (SVG)
  C-->>D: SVG blob
  D->>D: loadFromBlob(blob)
  U->>D: Edit and save
  D->>D: exportToSvg(exportEmbedScene: true)
  D->>C: POST to generateUploadUrl
  C-->>D: new storageId
  D->>D: Replace link in Markdown
  D->>C: storage.delete(old storageId)
```

Rules for #44:

1. Write the link as `![Alt text](mentat-file:<storageId> "excalidraw")`.
2. Use the title `"excalidraw"` to tell a diagram from a photo. Do not read the file to decide.
3. Use the `mentat-file:` scheme for photos too. Map it to a URL from `ctx.storage.getUrl` [C1] in `proxyDomURL` [S3].
4. Show every SVG in an `<img>` tag, not inline. An `<img>` does not run scripts in an SVG.
5. Upload with `generateUploadUrl` [C2]. Delete a replaced file with `ctx.storage.delete` [C3].
6. Count bytes with the `size` field of the `_storage` system table [C4]. Refuse an upload past 50 MB for the user.
7. Do not allow images inside a drawing at first. Excalidraw keeps them in `files` (`BinaryFiles`) [X1], and they make the SVG large.
8. Load Excalidraw only when the user opens a diagram (dynamic `import()` in `<ClientOnly>`) [R1]. The package is 46.8 MB unpacked [N1].
9. Self-host the Excalidraw fonts and set `window.EXCALIDRAW_ASSET_PATH`. By default the fonts load from a CDN [X4].
10. Add `define: { "process.env.IS_PREACT": JSON.stringify("true") }` to the Vite config [X5].

Why `mentat-file:` and not the URL: the stored text then does not depend on one Convex deployment URL. Export (#46) can change the scheme to a file path.

## Recommendation

Use Milkdown Crepe. The reasons:

1. Markdown is the model, not an export. This matches the storage need.
2. Math round trip is correct with `$` in normal text. Tiptap changes the text in the spike.
3. Image upload has a ready `onUpload` hook and a `proxyDomURL` hook for our `mentat-file:` links.
4. We get toolbar, slash menu and tables without new UI code.

Costs that we accept:

1. Crepe brings Vue, CodeMirror and KaTeX into the client bundle. Load the editor only on edit pages.
2. Crepe has no built-in click hook for one image kind. #44 must add a small Milkdown plugin or node view to open the Excalidraw dialog.

## Open items for #44

1. Test the editor and the Excalidraw dialog on an iPhone in the PWA. This research did not test a device.
2. Check that Crepe's dark theme fits the app styles.
3. Decide if `getUrl` links are private enough. They are open to anyone who has the link [C1].

The choice of the diagram format is hard to reverse, because saved Markdown depends on it. See [ADR 0002](../adr/0002-milkdown-and-excalidraw-svg.md).

## Sources

- [M1] Milkdown repo description: https://github.com/Milkdown/milkdown
- [M2] Using Crepe (`getMarkdown`, listeners): https://milkdown.dev/docs/guide/using-crepe
- [M3] Crepe API (`CrepeFeature`, `LatexFeatureConfig`): https://milkdown.dev/docs/api/crepe
- [M4] Image block component (`onUpload`): https://milkdown.dev/docs/api/component-image-block
- [T1] Tiptap Markdown install: https://tiptap.dev/docs/editor/markdown/getting-started/installation
- [T2] Tiptap Markdown in extensions: https://tiptap.dev/docs/editor/markdown/guides/integrate-markdown-in-your-extension
- [T3] Tiptap Mathematics extension: https://tiptap.dev/docs/editor/extensions/nodes/mathematics
- [T4] Tiptap math conversion: https://tiptap.dev/docs/conversion/content-types/structures-and-media/math-equations
- [T5] Tiptap FileHandler: https://tiptap.dev/docs/editor/extensions/functionality/filehandler
- [X1] Excalidraw export utils: https://docs.excalidraw.com/docs/@excalidraw/excalidraw/api/utils/export
- [X2] Excalidraw `decodeSvgBase64Payload`: https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/scene/export.ts
- [X3] Excalidraw `loadFromBlob`: https://docs.excalidraw.com/docs/@excalidraw/excalidraw/api/utils
- [X4] Excalidraw self-hosting fonts: https://docs.excalidraw.com/docs/@excalidraw/excalidraw/installation
- [X5] Excalidraw FAQ (Vite `process.env.IS_PREACT`): https://docs.excalidraw.com/docs/@excalidraw/excalidraw/faq
- [C1] Convex `storage.getUrl`: https://docs.convex.dev/api/interfaces/server.StorageActionWriter
- [C2] Convex `generateUploadUrl`: https://docs.convex.dev/api/interfaces/server.StorageWriter
- [C3] Convex delete files: https://docs.convex.dev/file-storage/delete-files
- [C4] Convex file metadata: https://docs.convex.dev/file-storage/file-metadata
- [R1] TanStack Start `<ClientOnly>`: https://tanstack.com/start/latest/docs/framework/react/guide/execution-model
- [N1] npm registry, `npm view <pkg> version license peerDependencies dist.unpackedSize`, 2026-12-06.
- [N2] `@milkdown/crepe@7.24.0` `package.json` dependencies.
- [S1] Source: `@milkdown/crepe@7.24.0` `lib/esm/feature/latex/index.js` (`remarkMath`, `remarkInlineMathGuard`, `blockLatexSchema`).
- [S2] Source: `@tiptap/extension-mathematics@3.35.1` `dist/index.js` (`markdownTokenizer`, `renderMarkdown`).
- [S3] Source: `@milkdown/components@7.24.0` `lib/image-block/config.d.ts` and `index.js` (`proxyDomURL`).
- [S4] Spike error from Crepe 7.24.0: "You need to enable CodeMirror to use LaTeX feature".
