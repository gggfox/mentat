import { describe, expect, it, vi } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import type { RegisterBookResult } from "../../../convex/documentsEpub";
import type { PreparedBook } from "./prepareBook";
import { type BookApi, uploadBook } from "./uploadBook";

const documentId: Id<"documents"> = JSON.parse('"d1"');
const storageId: Id<"_storage"> = JSON.parse('"f1"');
const paths = Array.from({ length: 7 }, (_, index) => `p${index}.png`);

const book: PreparedBook = {
  title: "Test Book",
  pack: { version: 1, opfPath: "a.opf", files: [], pictures: [] },
  pictures: paths.map((path) => ({ path, blob: new Blob([path]), width: 1, height: 1 })),
  skippedPictures: 0,
};

function fakeApi(result: RegisterBookResult) {
  return {
    generateUploadUrl: vi.fn<BookApi["generateUploadUrl"]>(async () => "url"),
    register: vi.fn<BookApi["register"]>(async () => result),
    generatePictureUrls: vi.fn<BookApi["generatePictureUrls"]>(async ({ count }) => new Array(count).fill("url")),
    addPictures: vi.fn<BookApi["addPictures"]>(async () => undefined),
    finishUpload: vi.fn<BookApi["finishUpload"]>(async () => undefined),
    stopUpload: vi.fn<BookApi["stopUpload"]>(async () => undefined),
    send: vi.fn<BookApi["send"]>(async () => storageId),
  };
}

const sentPaths = (api: ReturnType<typeof fakeApi>) =>
  api.addPictures.mock.calls.flatMap(([{ pictures }]) => pictures.map((picture) => picture.path));

describe("uploadBook", () => {
  it("sends only the missing pictures, then finishes", async () => {
    const api = fakeApi({ outcome: "upload", documentId, storedPaths: ["p0.png"] });
    const onProgress = vi.fn();
    await uploadBook(api, book, "a.epub", { onProgress });
    expect(sentPaths(api)).toEqual(paths.slice(1));
    expect(onProgress.mock.calls).toEqual([
      [1, 7],
      [6, 7],
      [7, 7],
    ]);
    expect(api.finishUpload).toHaveBeenCalledWith({ documentId });
    expect(api.stopUpload).not.toHaveBeenCalled();
  });

  it("sends no picture of a duplicate book", async () => {
    const api = fakeApi({ outcome: "duplicate", documentId });
    expect((await uploadBook(api, book, "a.epub")).outcome).toBe("duplicate");
    expect(api.addPictures).not.toHaveBeenCalled();
  });

  it("tries a failed batch again, and marks the book failed after 3 attempts", async () => {
    const api = fakeApi({ outcome: "upload", documentId, storedPaths: [] });
    api.addPictures.mockRejectedValueOnce(new Error("network"));
    await uploadBook(api, book, "a.epub");
    expect(api.finishUpload).toHaveBeenCalledOnce();

    const broken = fakeApi({ outcome: "upload", documentId, storedPaths: [] });
    broken.addPictures.mockRejectedValue(new Error("network"));
    await expect(uploadBook(broken, book, "a.epub")).rejects.toThrow("network");
    expect(broken.addPictures).toHaveBeenCalledTimes(3);
    expect(broken.stopUpload).toHaveBeenCalledWith({ documentId, cause: "failed" });
  });

  it("marks the book stopped when the user stops it", async () => {
    const api = fakeApi({ outcome: "upload", documentId, storedPaths: [] });
    const controller = new AbortController();
    api.addPictures.mockImplementation(async () => controller.abort());
    await expect(uploadBook(api, book, "a.epub", { signal: controller.signal })).rejects.toThrow();
    expect(api.addPictures).toHaveBeenCalledOnce();
    expect(api.stopUpload).toHaveBeenCalledWith({ documentId, cause: "stopped" });
  });
});
