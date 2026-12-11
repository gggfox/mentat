import { useCallback } from "react";
import { useConvex, useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { parseMentatFileLink } from "../../../convex/library/editorFile";

export type EditorFiles = {
  /** Uploads an image and returns its `mentat-file:` link. It throws the reason of a refused file. */
  upload: (file: Blob) => Promise<string>;
  /** Gets the display URL of a link. A link that is not `mentat-file:` stays the same. */
  resolveUrl: (src: string) => Promise<string>;
};

export function useEditorFiles(): EditorFiles {
  const convex = useConvex();
  const generateUploadUrl = useMutation(api.editorFiles.generateUploadUrl);
  const register = useMutation(api.editorFiles.register);

  const upload = useCallback(
    async (file: Blob) => {
      const response = await fetch(await generateUploadUrl(), {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("The upload failed. Try again.");
      const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
      const result = await register({ storageId });
      if (result.rejected) throw new Error(result.reason);
      return result.src;
    },
    [generateUploadUrl, register],
  );

  const resolveUrl = useCallback(
    async (src: string) => {
      const storageId = parseMentatFileLink(src);
      if (!storageId) return src;
      return (await convex.query(api.editorFiles.url, { storageId })) ?? "";
    },
    [convex],
  );

  return { upload, resolveUrl };
}
