import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("delete unused PDF uploads", { hours: 1 }, internal.documentsPdf.deleteUnusedUploads, {});

crons.interval("delete unused editor files", { hours: 24 }, internal.editorFiles.deleteUnused, {});

crons.interval("refresh web Documents", { hours: 24 }, internal.documentsRefresh.refreshDue, {});

crons.interval("delete expired OAuth requests and tokens", { hours: 1 }, internal.oauth.store.cleanup, {});

crons.interval("delete old archived Facts", { hours: 24 }, internal.factArchive.deleteExpired, { batch: 1 });
crons.interval("reset stuck Link queue items", { hours: 1 }, internal.linkQueue.resetStale, {});

crons.interval("delete old Bookmarks and Bookmark history", { hours: 24 }, internal.bookmarks.cleanup.deleteExpired, {
  batch: 1,
});

export default crons;
