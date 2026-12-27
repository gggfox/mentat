# Mentat

Mentat is a personal assistant app for one person's daily life. It holds small projects, such as groceries, weight, habits, and a library of saved content.

## Language

### Users

**Role**:
The level of access of a user. A Role is admin or member.
_Avoid_: Permission, group, plan

**Admin**:
A user who can use the features that cost money, such as the Library.
_Avoid_: Owner, superuser

**Member**:
A user who cannot use the features that cost money. A user with no Role is a member.
_Avoid_: Normal user, guest

**Access token**:
A secret that lets an MCP client, such as Claude Code, act as one admin. The app shows it one time and stores only its hash.
_Avoid_: API key, PAT, password

**Connected client**:
An MCP client, such as the claude.ai connector, that an admin approved with OAuth on the consent page. It acts as that admin until the admin revokes it on the Profile tab.
_Avoid_: OAuth app, integration

### Library

**Library**:
The collection of all Documents that one user saved.
_Avoid_: Knowledge base, RAG database, store

**Document**:
One thing in the Library. A Document is a link or a file (a picture or a book is one) with the text taken from it, or a text that the user writes in Mentat.
_Avoid_: Source, item, entry, post

**Section**:
A named part of a Document, for example a chapter of a book, a heading of an article, or a time range of a video. A long Document has many Sections. In a book, a Section can be inside another Section, to a depth of three.
_Avoid_: Chapter, part, page range

**Figure**:
A picture in a book, with its caption and its Section. Mentat keeps no decorative picture.
_Avoid_: Image, illustration, asset

**Chunk**:
One part of the text of a Section. A search of the Library returns Chunks.
_Avoid_: Segment, passage, fragment

**Usage event**:
A record of one indexing run, one search, one LLM Tag selection, one picture description, one OCR call, or one LLM call that proposes or tags Facts. It holds the token count, the cost, and the time.
_Avoid_: Log, metric, trace

**Tag**:
A topic label on a Document, a Fact or a Bookmark, for example "distributed systems". A Document has one to five Tags, in order of relevance. A Bookmark has zero to five Tags.
_Avoid_: Category, label, topic

**Tag merge**:
The act of joining two Tags into one, to remove a duplicate. Each Document, Fact and Bookmark with the old Tag gets the new Tag, and the old Tag is deleted.
_Avoid_: Tag rename, tag dedupe

### Study

**Study session**:
One period of study of one to three Sections of a book, with Claude. It is open, finished, or stopped. A new Study session stops the open one.
_Avoid_: Lesson, class, reading session

**Attempt**:
One question or one explain-back in a Study session, with the answer of the user, a score from 0 to 4, and the gaps. An Attempt is not a Review.
_Avoid_: Test, response, result

**Learning record**:
What a Study session showed about the user: a thing understood, prior knowledge, a misconception, or a change of goal. It guides the next Study session. It makes no Card and no Review.
_Avoid_: Note, insight, memory

### Review

**Fact**:
One thing that the user wants to remember, with a Front and a Back. A Fact makes one or more Cards.
_Avoid_: Note, flashcard, item

**Fact type**:
The kind of a Fact, which sets the Cards that it makes. The Fact types are Basic (one Card), Basic and reverse (two Cards), and Multiple choice (one Card), and Cloze (one Card for each hidden part).

**Cloze**:
A Fact type. The Front is one text with hidden parts in the form `{{c1::answer}}` or `{{c1::answer::hint}}`, as in Anki. Each number makes one Card. The Back is optional extra text. A hidden part that an edit removes loses its Card and its Reviews.
_Avoid_: Fill in the blank
_Avoid_: Note type, template, model

**Card**:
One direction of a Fact that the user reviews, for example Front to Back. Each Card has its own schedule.
_Avoid_: Flashcard, question

**Paused Card**:
A Card that the user took out of the review queue. It keeps its schedule and can go back into the queue.
_Avoid_: Suspended, archived, hidden

**Fact proposal**:
A Fact that an LLM proposes from a Document. It enters the review queue only after the user accepts it.
_Avoid_: Draft, suggestion, generated card

**Flag**:
A mark that the user puts on a Fact proposal that is wrong, for example a hallucination.
_Avoid_: Report, reject, downvote

**Review**:
One grading of one Card by the user. The grade sets the next time that the Card is Due.
_Avoid_: Study session, answer, attempt

**Due**:
The state of a Card when its scheduled time has come. The review queue holds all Due Cards.
_Avoid_: Pending, scheduled, overdue

**Quote**:
A short piece of the text of a Document, stored on a Fact to show the source of the Fact.
_Avoid_: Excerpt, snippet, citation

**Source**:
Where a Fact comes from: a book, a website, a YouTube video, or other. It has a title, an optional link and an optional location, such as a chapter path or a timestamp. A Source is separate from the Document and the Quote.
_Avoid_: Reference, origin, citation

**Link queue**:
The list of links to videos and web pages that the owner adds on the Review screen. An agent takes each link through MCP, makes Facts from it, and gives the Fact IDs back. A link is queued, in progress, done or failed. A link that stays in progress for 24 hours goes back to queued.
_Avoid_: Reading list, inbox, backlog

**Archive**:
The place for Facts that an agent deletes through MCP, and for deleted Bookmarks. An archived Fact keeps its Cards, Reviews and Tags, but its Cards are not Due. The owner can restore a Fact or a Bookmark, and can delete a Fact forever. A daily job deletes a Fact after 183 days and a Bookmark after 30 days.
_Avoid_: Trash, recycle bin, soft delete

### Bookmarks

**Bookmark**:
A link with a title, a folder and optional Tags. It is not a Document: it has no text, no indexing and no cost. A user has at most one Bookmark for each link.
_Avoid_: Favorite, saved link, Document

**Folder**:
The place of a Bookmark, as a list of names from the root. A folder exists while a Bookmark outside the Archive is in it.
_Avoid_: Collection, directory, category

**Save to Mentat button**:
A button in the bookmark bar of a browser. It opens the add page in a small window, with the link and the title of the page. The owner clicks Save there.
_Avoid_: Extension, bookmarklet (in the app text)

**Bookmark history**:
The record of who changed which Bookmark, and when. The actor is the owner, an Access token or a Connected client. An entry stays for 365 days.
_Avoid_: Audit log, activity, changelog

### Weight

**Weight entry**:
One weight that the user typed, with its Weight unit and its time.
_Avoid_: Measurement, log, record

**Weight unit**:
The unit that the user typed a Weight entry in: `kg` or `lb`. A Weight entry without a unit is in `kg`. The app converts a weight only to show it.
_Avoid_: Scale, measure, lbs

**Unlikely weight**:
A weight that differs from the neighbouring Weight entries by more than a person normally changes in that time. The app asks the user to confirm it once. It never blocks the save.
_Avoid_: Outlier, anomaly, invalid weight

### Groceries

**Trip**:
One visit to a store, with a list of Items to buy. A Trip is open (`planning`) or completed.
_Avoid_: List, cart, order

**Item**:
A product that a user buys, for example milk. The user can put the same Item on many Trips.
_Avoid_: Product, article

**Trip Item**:
One Item on one Trip, with its quantity, its price and its checked state.
_Avoid_: Line, entry
