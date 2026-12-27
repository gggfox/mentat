import { useId, type CSSProperties } from "react";
import { Input } from "@/components/ui";
import { folderKey, folderLabel, folderTree, looseCount, NO_FOLDER } from "@/lib/bookmarks";
import type { Folders } from "./useFolders";

export type FolderChoice = string[] | null;

const ALL = "All Bookmarks";

type FolderNavProps = {
  folders: Folders;
  value: FolderChoice;
  wide: boolean;
  onChange: (folder: FolderChoice) => void;
};

function indentStyle(depth: number): CSSProperties & Record<"--depth", number> {
  return { "--depth": depth - 1 };
}

function indent(depth: number): string {
  return "\u00a0\u00a0".repeat(depth - 1);
}

export function FolderNav({ folders, value, wide, onChange }: Readonly<FolderNavProps>) {
  const tree = folderTree(folders.rows);
  const loose = looseCount(folders.rows);
  const entries = [
    { key: "", folder: null, name: ALL, depth: 1, count: folders.rows.reduce((total, row) => total + row.count, 0) },
    ...(loose > 0 ? [{ key: folderKey([]), folder: [], name: NO_FOLDER, depth: 1, count: loose }] : []),
    ...tree,
  ];
  const selected = value === null ? "" : folderKey(value);
  if (value && !entries.some((entry) => entry.key === selected)) {
    entries.push({ key: selected, folder: value, name: folderLabel(value), depth: 1, count: 0 });
  }

  if (!wide) {
    return (
      <select
        className="bm-select"
        aria-label="Folder"
        value={selected}
        onChange={(event) => onChange(entries.find((entry) => entry.key === event.target.value)?.folder ?? null)}
      >
        {entries.map((entry) => (
          <option key={entry.key} value={entry.key}>
            {indent(entry.depth)}
            {entry.name} ({entry.count})
          </option>
        ))}
      </select>
    );
  }
  return (
    <nav className="bm-folders" aria-label="Folders">
      <ul>
        {entries.map((entry) => (
          <li key={entry.key}>
            <button
              type="button"
              aria-current={entry.key === selected ? "true" : undefined}
              style={indentStyle(entry.depth)}
              onClick={() => onChange(entry.folder)}
            >
              <span>{entry.name}</span>
              <span>{entry.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export type FolderDraft = { parent: string[]; name: string };

export function draftOf(folder: readonly string[]): FolderDraft {
  return { parent: [...folder], name: "" };
}

export function draftFolder({ parent, name }: FolderDraft): string[] {
  return name.trim() ? [...parent, name.trim()] : parent;
}

type FolderPickerProps = {
  folders: Folders;
  value: FolderDraft;
  onChange: (value: FolderDraft) => void;
};

export function FolderPicker({ folders, value, onChange }: Readonly<FolderPickerProps>) {
  const id = useId();
  const root: string[] = [];
  const entries = [{ key: folderKey(root), folder: root, name: NO_FOLDER, depth: 1 }];
  entries.push(...folderTree(folders.rows));
  const selected = folderKey(value.parent);
  if (!entries.some((entry) => entry.key === selected)) {
    entries.push({ key: selected, folder: value.parent, name: folderLabel(value.parent), depth: 1 });
  }
  return (
    <>
      <label className="bm-field" htmlFor={id}>
        <span>Folder</span>
        <select
          id={id}
          className="bm-select"
          value={selected}
          onChange={(event) =>
            onChange({ ...value, parent: entries.find((entry) => entry.key === event.target.value)?.folder ?? [] })
          }
        >
          {entries.map((entry) => (
            <option key={entry.key} value={entry.key}>
              {indent(entry.depth)}
              {entry.name}
            </option>
          ))}
        </select>
      </label>
      <Input
        value={value.name}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
        placeholder="New folder inside it (optional)"
        aria-label="New folder name"
      />
    </>
  );
}
