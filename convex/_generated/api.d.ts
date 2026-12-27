/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accessTokens from "../accessTokens.js";
import type * as auth from "../auth.js";
import type * as bookmarks_cleanup from "../bookmarks/cleanup.js";
import type * as bookmarks_history from "../bookmarks/history.js";
import type * as bookmarks_imports from "../bookmarks/imports.js";
import type * as bookmarks_mcpTools from "../bookmarks/mcpTools.js";
import type * as bookmarks_mutations from "../bookmarks/mutations.js";
import type * as bookmarks_queries from "../bookmarks/queries.js";
import type * as bookmarks_rules from "../bookmarks/rules.js";
import type * as bookmarks_share from "../bookmarks/share.js";
import type * as bookmarks_totals from "../bookmarks/totals.js";
import type * as bookmarks_view from "../bookmarks/view.js";
import type * as cards from "../cards.js";
import type * as chunks from "../chunks.js";
import type * as crons from "../crons.js";
import type * as diagrams from "../diagrams.js";
import type * as documentParts from "../documentParts.js";
import type * as documents from "../documents.js";
import type * as documentsEpub from "../documentsEpub.js";
import type * as documentsEpubNode from "../documentsEpubNode.js";
import type * as documentsExtract from "../documentsExtract.js";
import type * as documentsIndex from "../documentsIndex.js";
import type * as documentsPdf from "../documentsPdf.js";
import type * as documentsPdfNode from "../documentsPdfNode.js";
import type * as documentsRefresh from "../documentsRefresh.js";
import type * as documentsTag from "../documentsTag.js";
import type * as editorFiles from "../editorFiles.js";
import type * as env from "../env.js";
import type * as factArchive from "../factArchive.js";
import type * as factFiles from "../factFiles.js";
import type * as factProposals from "../factProposals.js";
import type * as facts from "../facts.js";
import type * as groceries_mcpTools from "../groceries/mcpTools.js";
import type * as groceries_rules from "../groceries/rules.js";
import type * as groceries_store from "../groceries/store.js";
import type * as habitEntries from "../habitEntries.js";
import type * as habits from "../habits.js";
import type * as http from "../http.js";
import type * as items from "../items.js";
import type * as lib from "../lib.js";
import type * as lib_retryWrite from "../lib/retryWrite.js";
import type * as lib_tabSections from "../lib/tabSections.js";
import type * as lib_time from "../lib/time.js";
import type * as library_chunker from "../library/chunker.js";
import type * as library_cleanUrl from "../library/cleanUrl.js";
import type * as library_contentHash from "../library/contentHash.js";
import type * as library_diagramLinks from "../library/diagramLinks.js";
import type * as library_diagramMcpTools from "../library/diagramMcpTools.js";
import type * as library_diagramScene from "../library/diagramScene.js";
import type * as library_doclingOcr from "../library/doclingOcr.js";
import type * as library_document from "../library/document.js";
import type * as library_editorFile from "../library/editorFile.js";
import type * as library_embed from "../library/embed.js";
import type * as library_epub_blocks from "../library/epub/blocks.js";
import type * as library_epub_bookText from "../library/epub/bookText.js";
import type * as library_epub_inline from "../library/epub/inline.js";
import type * as library_epub_limits from "../library/epub/limits.js";
import type * as library_epub_package from "../library/epub/package.js";
import type * as library_epub_paths from "../library/epub/paths.js";
import type * as library_epub_readBook from "../library/epub/readBook.js";
import type * as library_epub_textPack from "../library/epub/textPack.js";
import type * as library_epub_xml from "../library/epub/xml.js";
import type * as library_extractArticle from "../library/extractArticle.js";
import type * as library_fetchPage from "../library/fetchPage.js";
import type * as library_hybridSearch from "../library/hybridSearch.js";
import type * as library_inflate from "../library/inflate.js";
import type * as library_interest from "../library/interest.js";
import type * as library_linkKind from "../library/linkKind.js";
import type * as library_mcpTools from "../library/mcpTools.js";
import type * as library_media from "../library/media.js";
import type * as library_mediaWire from "../library/mediaWire.js";
import type * as library_ocr from "../library/ocr.js";
import type * as library_ocrEngine from "../library/ocrEngine.js";
import type * as library_openRouterChat from "../library/openRouterChat.js";
import type * as library_pdf from "../library/pdf.js";
import type * as library_pdfPlan from "../library/pdfPlan.js";
import type * as library_picture from "../library/picture.js";
import type * as library_prepareChunks from "../library/prepareChunks.js";
import type * as library_preview from "../library/preview.js";
import type * as library_retrievalEval from "../library/retrievalEval.js";
import type * as library_sectionPath from "../library/sectionPath.js";
import type * as library_selectTags from "../library/selectTags.js";
import type * as library_tag from "../library/tag.js";
import type * as library_tagEval from "../library/tagEval.js";
import type * as library_usage from "../library/usage.js";
import type * as library_written from "../library/written.js";
import type * as library_youtube from "../library/youtube.js";
import type * as libraryRebuild from "../libraryRebuild.js";
import type * as linkQueue from "../linkQueue.js";
import type * as mcp from "../mcp.js";
import type * as mcpTool from "../mcpTool.js";
import type * as media from "../media.js";
import type * as mediaHttp from "../mediaHttp.js";
import type * as oauth_consent from "../oauth/consent.js";
import type * as oauth_endpoints from "../oauth/endpoints.js";
import type * as oauth_protocol from "../oauth/protocol.js";
import type * as oauth_store from "../oauth/store.js";
import type * as pictures from "../pictures.js";
import type * as picturesDescribe from "../picturesDescribe.js";
import type * as publicAllowlist from "../publicAllowlist.js";
import type * as retrievalEval from "../retrievalEval.js";
import type * as review_archive from "../review/archive.js";
import type * as review_archiveMcpTools from "../review/archiveMcpTools.js";
import type * as review_cloze from "../review/cloze.js";
import type * as review_fact from "../review/fact.js";
import type * as review_factFile from "../review/factFile.js";
import type * as review_linkQueue from "../review/linkQueue.js";
import type * as review_linkQueueMcpTools from "../review/linkQueueMcpTools.js";
import type * as review_mcpTools from "../review/mcpTools.js";
import type * as review_proposalRules from "../review/proposalRules.js";
import type * as review_proposals from "../review/proposals.js";
import type * as review_replayLimits from "../review/replayLimits.js";
import type * as review_schedule from "../review/schedule.js";
import type * as review_source from "../review/source.js";
import type * as review_streak from "../review/streak.js";
import type * as review_validators from "../review/validators.js";
import type * as review_voiceGrade from "../review/voiceGrade.js";
import type * as reviewReplay from "../reviewReplay.js";
import type * as reviews from "../reviews.js";
import type * as sections from "../sections.js";
import type * as share from "../share.js";
import type * as shareRequest from "../shareRequest.js";
import type * as study_history from "../study/history.js";
import type * as study_mcpTools from "../study/mcpTools.js";
import type * as study_records from "../study/records.js";
import type * as study_rules from "../study/rules.js";
import type * as study_scores from "../study/scores.js";
import type * as study_sessions from "../study/sessions.js";
import type * as study_view from "../study/view.js";
import type * as tabPreferences from "../tabPreferences.js";
import type * as tagEval from "../tagEval.js";
import type * as tags from "../tags.js";
import type * as tripItems from "../tripItems.js";
import type * as trips from "../trips.js";
import type * as usage from "../usage.js";
import type * as userRoles from "../userRoles.js";
import type * as weightCheck from "../weightCheck.js";
import type * as weightEntries from "../weightEntries.js";
import type * as weightRules from "../weightRules.js";
import type * as wideEvent from "../wideEvent.js";
import type * as written from "../written.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accessTokens: typeof accessTokens;
  auth: typeof auth;
  "bookmarks/cleanup": typeof bookmarks_cleanup;
  "bookmarks/history": typeof bookmarks_history;
  "bookmarks/imports": typeof bookmarks_imports;
  "bookmarks/mcpTools": typeof bookmarks_mcpTools;
  "bookmarks/mutations": typeof bookmarks_mutations;
  "bookmarks/queries": typeof bookmarks_queries;
  "bookmarks/rules": typeof bookmarks_rules;
  "bookmarks/share": typeof bookmarks_share;
  "bookmarks/totals": typeof bookmarks_totals;
  "bookmarks/view": typeof bookmarks_view;
  cards: typeof cards;
  chunks: typeof chunks;
  crons: typeof crons;
  diagrams: typeof diagrams;
  documentParts: typeof documentParts;
  documents: typeof documents;
  documentsEpub: typeof documentsEpub;
  documentsEpubNode: typeof documentsEpubNode;
  documentsExtract: typeof documentsExtract;
  documentsIndex: typeof documentsIndex;
  documentsPdf: typeof documentsPdf;
  documentsPdfNode: typeof documentsPdfNode;
  documentsRefresh: typeof documentsRefresh;
  documentsTag: typeof documentsTag;
  editorFiles: typeof editorFiles;
  env: typeof env;
  factArchive: typeof factArchive;
  factFiles: typeof factFiles;
  factProposals: typeof factProposals;
  facts: typeof facts;
  "groceries/mcpTools": typeof groceries_mcpTools;
  "groceries/rules": typeof groceries_rules;
  "groceries/store": typeof groceries_store;
  habitEntries: typeof habitEntries;
  habits: typeof habits;
  http: typeof http;
  items: typeof items;
  lib: typeof lib;
  "lib/retryWrite": typeof lib_retryWrite;
  "lib/tabSections": typeof lib_tabSections;
  "lib/time": typeof lib_time;
  "library/chunker": typeof library_chunker;
  "library/cleanUrl": typeof library_cleanUrl;
  "library/contentHash": typeof library_contentHash;
  "library/diagramLinks": typeof library_diagramLinks;
  "library/diagramMcpTools": typeof library_diagramMcpTools;
  "library/diagramScene": typeof library_diagramScene;
  "library/doclingOcr": typeof library_doclingOcr;
  "library/document": typeof library_document;
  "library/editorFile": typeof library_editorFile;
  "library/embed": typeof library_embed;
  "library/epub/blocks": typeof library_epub_blocks;
  "library/epub/bookText": typeof library_epub_bookText;
  "library/epub/inline": typeof library_epub_inline;
  "library/epub/limits": typeof library_epub_limits;
  "library/epub/package": typeof library_epub_package;
  "library/epub/paths": typeof library_epub_paths;
  "library/epub/readBook": typeof library_epub_readBook;
  "library/epub/textPack": typeof library_epub_textPack;
  "library/epub/xml": typeof library_epub_xml;
  "library/extractArticle": typeof library_extractArticle;
  "library/fetchPage": typeof library_fetchPage;
  "library/hybridSearch": typeof library_hybridSearch;
  "library/inflate": typeof library_inflate;
  "library/interest": typeof library_interest;
  "library/linkKind": typeof library_linkKind;
  "library/mcpTools": typeof library_mcpTools;
  "library/media": typeof library_media;
  "library/mediaWire": typeof library_mediaWire;
  "library/ocr": typeof library_ocr;
  "library/ocrEngine": typeof library_ocrEngine;
  "library/openRouterChat": typeof library_openRouterChat;
  "library/pdf": typeof library_pdf;
  "library/pdfPlan": typeof library_pdfPlan;
  "library/picture": typeof library_picture;
  "library/prepareChunks": typeof library_prepareChunks;
  "library/preview": typeof library_preview;
  "library/retrievalEval": typeof library_retrievalEval;
  "library/sectionPath": typeof library_sectionPath;
  "library/selectTags": typeof library_selectTags;
  "library/tag": typeof library_tag;
  "library/tagEval": typeof library_tagEval;
  "library/usage": typeof library_usage;
  "library/written": typeof library_written;
  "library/youtube": typeof library_youtube;
  libraryRebuild: typeof libraryRebuild;
  linkQueue: typeof linkQueue;
  mcp: typeof mcp;
  mcpTool: typeof mcpTool;
  media: typeof media;
  mediaHttp: typeof mediaHttp;
  "oauth/consent": typeof oauth_consent;
  "oauth/endpoints": typeof oauth_endpoints;
  "oauth/protocol": typeof oauth_protocol;
  "oauth/store": typeof oauth_store;
  pictures: typeof pictures;
  picturesDescribe: typeof picturesDescribe;
  publicAllowlist: typeof publicAllowlist;
  retrievalEval: typeof retrievalEval;
  "review/archive": typeof review_archive;
  "review/archiveMcpTools": typeof review_archiveMcpTools;
  "review/cloze": typeof review_cloze;
  "review/fact": typeof review_fact;
  "review/factFile": typeof review_factFile;
  "review/linkQueue": typeof review_linkQueue;
  "review/linkQueueMcpTools": typeof review_linkQueueMcpTools;
  "review/mcpTools": typeof review_mcpTools;
  "review/proposalRules": typeof review_proposalRules;
  "review/proposals": typeof review_proposals;
  "review/replayLimits": typeof review_replayLimits;
  "review/schedule": typeof review_schedule;
  "review/source": typeof review_source;
  "review/streak": typeof review_streak;
  "review/validators": typeof review_validators;
  "review/voiceGrade": typeof review_voiceGrade;
  reviewReplay: typeof reviewReplay;
  reviews: typeof reviews;
  sections: typeof sections;
  share: typeof share;
  shareRequest: typeof shareRequest;
  "study/history": typeof study_history;
  "study/mcpTools": typeof study_mcpTools;
  "study/records": typeof study_records;
  "study/rules": typeof study_rules;
  "study/scores": typeof study_scores;
  "study/sessions": typeof study_sessions;
  "study/view": typeof study_view;
  tabPreferences: typeof tabPreferences;
  tagEval: typeof tagEval;
  tags: typeof tags;
  tripItems: typeof tripItems;
  trips: typeof trips;
  usage: typeof usage;
  userRoles: typeof userRoles;
  weightCheck: typeof weightCheck;
  weightEntries: typeof weightEntries;
  weightRules: typeof weightRules;
  wideEvent: typeof wideEvent;
  written: typeof written;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
};
