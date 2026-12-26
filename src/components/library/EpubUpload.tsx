import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { AlertTriangle, BookOpen } from "@/components/ui/icons";
import { Button } from "@/components/ui";
import { prepareBook } from "@/lib/epub/prepareBook";
import { type EpubSource, folderSource, zipSource } from "@/lib/epub/source";
import { type BookApi, sendFile, uploadBook } from "@/lib/epub/uploadBook";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { EPUB_LIMITS, EpubUploadError } from "../../../convex/library/epub/limits";
import { errorMessage } from "./format";

const MAX_PICTURES_MB = EPUB_LIMITS.maxPicturesBytes / (1024 * 1024);

type EpubUploadProps = {
  onShowDuplicate: (id: Id<"documents">) => void;
};

function useBookApi(): BookApi {
  return {
    generateUploadUrl: useMutation(api.documentsPdf.generateUploadUrl),
    register: useMutation(api.documentsEpub.register),
    generatePictureUrls: useMutation(api.documentsEpub.generatePictureUrls),
    addPictures: useMutation(api.documentsEpub.addPictures),
    finishUpload: useMutation(api.documentsEpub.finishUpload),
    stopUpload: useMutation(api.documentsEpub.stopUpload),
    send: sendFile,
  };
}

function useBookUpload() {
  const bookApi = useBookApi();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<Id<"documents"> | null>(null);
  const running = useRef<AbortController | null>(null);

  const upload = async (fileName: string, open: () => EpubSource | Promise<EpubSource>) => {
    if (running.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setError(null);
    setDuplicateId(null);
    setStatus("Reading the book");
    try {
      const book = await prepareBook(await open(), {
        signal,
        onProgress: (done, total) => setStatus(`Preparing picture ${done} of ${total}`),
      });
      setStatus("Uploading the text");
      const result = await uploadBook(bookApi, book, fileName, {
        signal,
        onProgress: (done, total) => setStatus(`Uploading: ${done} of ${total} pictures`),
      });
      if (result.outcome === "rejected") setError(result.reason);
      else if (result.outcome === "duplicate") setDuplicateId(result.documentId);
    } catch (e) {
      setError(signal.aborted ? EpubUploadError.Stopped : errorMessage(e));
    } finally {
      running.current = null;
      setStatus(null);
    }
  };

  return { status, error, duplicateId, upload, stop: () => running.current?.abort() };
}

export function EpubUpload({ onShowDuplicate }: Readonly<EpubUploadProps>) {
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const { status, error, duplicateId, upload, stop } = useBookUpload();

  return (
    <div className="library-pdf-upload">
      <input
        ref={fileInput}
        type="file"
        accept="application/epub+zip,.epub"
        hidden
        aria-label="EPUB file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file.name, () => zipSource(file));
        }}
      />
      <input
        ref={folderInput}
        type="file"
        webkitdirectory=""
        hidden
        aria-label="Book folder"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])].map((file) => ({ path: file.webkitRelativePath, file }));
          event.target.value = "";
          const folderName = files[0]?.path.split("/")[0];
          if (folderName) void upload(folderName, () => folderSource(files));
        }}
      />
      <Button
        variant="ghost"
        size="sm"
        icon={BookOpen}
        loading={status !== null}
        onClick={() => fileInput.current?.click()}
      >
        Upload a book
      </Button>
      {status === null ? (
        <>
          <Button variant="link" size="sm" onClick={() => folderInput.current?.click()}>
            Choose a book folder
          </Button>
          <span className="library-pdf-hint">EPUB with no DRM, up to {MAX_PICTURES_MB} MB of pictures.</span>
        </>
      ) : (
        <>
          <span className="library-pdf-hint" role="status">
            {status}. Keep this page open.
          </span>
          <Button variant="link" size="sm" onClick={stop}>
            Stop
          </Button>
        </>
      )}

      {error && (
        <div className="library-message error" role="alert">
          <AlertTriangle size={16} aria-hidden />
          <span>{error}</span>
        </div>
      )}
      {duplicateId && (
        <div className="library-message warning" role="status">
          <AlertTriangle size={16} aria-hidden />
          <span>This book is already in your Library.</span>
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
