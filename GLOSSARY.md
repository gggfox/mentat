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

### Library

**Library**:
The collection of all Documents that one user saved.
_Avoid_: Knowledge base, RAG database, store

**Document**:
One thing that the user saved to the Library. A Document is a link or a file, together with the text taken from it.
_Avoid_: Source, item, entry, post

**Section**:
A named part of a Document, for example a chapter of a book, a heading of an article, or a time range of a video. A long Document has many Sections.
_Avoid_: Chapter, part, page range

**Chunk**:
One part of the text of a Section. A search of the Library returns Chunks.
_Avoid_: Segment, passage, fragment

**Usage event**:
A record of one indexing run or one search. It holds the embedding token count, the cost, and the time.
_Avoid_: Log, metric, trace

**Tag**:
A topic label on a Document, for example "distributed systems". A Document has one to five Tags, in order of relevance.
_Avoid_: Category, label, topic

**Tag merge**:
The act of joining two Tags into one, to remove a duplicate.
_Avoid_: Tag rename, tag dedupe
