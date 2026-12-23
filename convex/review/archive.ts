import { v, type Infer } from "convex/values";

export const archivedByValidator = v.union(
  v.object({ kind: v.literal("accessToken"), id: v.string(), name: v.string() }),
  v.object({ kind: v.literal("oauthGrant"), id: v.string(), clientName: v.string() }),
);

export type ArchivedBy = Infer<typeof archivedByValidator>;

export const ARCHIVE_LIMITS = {
  keepDays: 183,
  reasonLength: 500,
  pageSize: 50,
  toolPageSize: 20,
  countLimit: 999,
  deleteBatchSize: 100,
  deleteBatchesPerRun: 20,
  deletedRowsPerBatch: 4000,
} as const;

export const DAY_MS = 24 * 60 * 60 * 1000;

export const ArchiveError = {
  ReasonRequired: "Write why the Fact goes to the Archive",
  ReasonTooLong: `An Archive reason has at most ${ARCHIVE_LIMITS.reasonLength} characters`,
} as const;

export function parseArchiveReason(reason: string): string {
  const trimmed = reason.trim();
  if (!trimmed) throw new Error(ArchiveError.ReasonRequired);
  if (trimmed.length > ARCHIVE_LIMITS.reasonLength) throw new Error(ArchiveError.ReasonTooLong);
  return trimmed;
}

export function archivedByName(by: ArchivedBy): string {
  return by.kind === "accessToken" ? by.name : by.clientName;
}

export function toArchiveState(fact: { archivedAt?: number; archiveReason?: string; archivedBy?: ArchivedBy }) {
  if (fact.archivedAt === undefined) return null;
  return {
    reason: fact.archiveReason ?? "",
    archivedBy: fact.archivedBy ? archivedByName(fact.archivedBy) : "",
    archivedAt: fact.archivedAt,
    removeAt: removalTime(fact.archivedAt),
  };
}

export function removalTime(archivedAt: number): number {
  return archivedAt + ARCHIVE_LIMITS.keepDays * DAY_MS;
}
