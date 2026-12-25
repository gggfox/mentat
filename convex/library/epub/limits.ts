const MB = 1024 * 1024;

export const EPUB_LIMITS = {
  maxArchiveBytes: 300 * MB,
  maxDirectoryBytes: 4 * MB,
  maxEntries: 5000,
  maxPathLength: 500,
  maxTextFiles: 1000,
  maxTextFileBytes: 8 * MB,
  maxTextBytes: 20 * MB,
  maxPictures: 1000,
  maxSourcePictureBytes: 30 * MB,
  maxSourcePicturesBytes: 400 * MB,
  maxPicturePixels: 50_000_000,
  maxPictureBytes: 4 * MB,
  maxPicturesBytes: 50 * MB,
  maxTocEntries: 5000,
  maxSections: 5000,
  maxBookChars: 20_000_000,
  maxDepth: 200,
  maxTitleLength: 300,
  maxCaptionLength: 500,
} as const;

export const EpubError = {
  Invalid: "This file is not a valid EPUB book.",
  UnsafePath: "The book has a file with an unsafe path.",
  TooManyFiles: "The book has too many files.",
  TooLarge: "The book is too large after it is unpacked.",
  ArchiveTooLarge: "The EPUB file is too large.",
  Drm: "This book has DRM protection. Mentat can read only books with no DRM.",
  TooManyPictures: "The book has too many pictures.",
  PicturesTooLarge: "The pictures of the book are too large, also after Mentat makes them smaller.",
  NoText: "The book has no text.",
} as const;
