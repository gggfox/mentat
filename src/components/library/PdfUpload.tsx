import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { AlertTriangle, FileUp } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { PDF_LIMITS } from "../../../convex/library/pdfPlan";
import { Button } from "@/components/ui";
import { errorMessage } from "./format";

const MAX_MB = PDF_LIMITS.maxFileBytes / (1024 * 1024);

type PdfUploadProps = {
  onShowDuplicate: (id: Id<"documents">) => void;
};

export function PdfUpload({ onShowDuplicate }: Readonly<PdfUploadProps>) {
  const generateUploadUrl = useMutation(api.documentsPdf.generateUploadUrl);
  const register = useMutation(api.documentsPdf.register);
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<Id<"documents"> | null>(null);

  const upload = async (file: File) => {
    setError(null);
    setDuplicateId(null);
    if (file.size > PDF_LIMITS.maxFileBytes) {
      setError(`The file is larger than ${MAX_MB} MB.`);
      return;
    }
    setUploading(true);
    try {
      const response = await fetch(await generateUploadUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: file,
      });
      if (!response.ok) throw new Error("The upload failed.");
      const { storageId } = (await response.json()) as {
        storageId: Id<"_storage">;
      };
      const result = await register({ storageId, fileName: file.name });
      if (result.rejected) setError(result.reason);
      else if (result.duplicate) setDuplicateId(result.documentId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="library-pdf-upload">
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        aria-label="PDF file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      <Button
        variant="ghost"
        size="sm"
        icon={FileUp}
        loading={uploading}
        onClick={() => input.current?.click()}
      >
        Upload a PDF
      </Button>
      <span className="library-pdf-hint">
        Text PDFs only, up to {MAX_MB} MB and {PDF_LIMITS.maxPages} pages.
      </span>

      {error && (
        <div className="library-message error" role="alert">
          <AlertTriangle size={16} aria-hidden />
          <span>{error}</span>
        </div>
      )}
      {duplicateId && (
        <div className="library-message warning" role="status">
          <AlertTriangle size={16} aria-hidden />
          <span>This PDF is already in your Library.</span>
          <Button
            variant="link"
            size="sm"
            className="library-message-action"
            onClick={() => onShowDuplicate(duplicateId)}
          >
            Show it
          </Button>
        </div>
      )}
    </div>
  );
}
