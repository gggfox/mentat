# The MCP server

The MCP server lets Claude search and fill the Library. It runs as a Convex HTTP action at `/mcp`.

```mermaid
flowchart LR
  A[Claude Code] -->|Bearer token| B[/mcp HTTP action/]
  B --> C{Token hash known?}
  C -- no --> X[401]
  C -- yes --> D{Admin?}
  D -- no --> Y[403]
  D -- yes --> E[Tool runs for the token's user only]
```

## Tools

| Tool | Result | Limit |
|---|---|---|
| `search(query, tags?, limit?)` | Chunks with Document title, Section heading, link, and score | `limit` is 1 to 50, default 8. `tags` has 5 names at most |
| `list_tags()` | The Tags of the user, in alphabetical order | 500 Tags at most |
| `save(link, note?)` | The new Document ID, or the old one with `duplicate: true` | `note` is 2000 characters at most |
| `get_document(id)` | The full text of a short Document, or its list of Sections | Full text up to 40 kB, 500 Sections at most |
| `get_section(id)` | The text of one Section | 40,000 characters at most, with a `truncated` flag |

The `tags` argument of `search` keeps only Chunks of Documents that have all the given Tags. The match ignores case. A name that is not a Tag of the user gives no result.
The filter runs after the vector search. With `tags`, the vector search reads the 256 nearest Chunks, then the filter keeps the Chunks that match, then `limit` applies.

Each tool reads and writes only the data of the user of the token.
A `search` costs money, so it records a Usage event, the same as a search in the app.

## Add the server to Claude Code

1. Sign in to Mentat as an admin.
2. Open the Profile tab.
3. Under **Access tokens**, type a name and select **Create**.
4. Copy the token. The app does not show it again.
5. Find the HTTP actions URL of the Convex deployment. It ends in `.convex.site`.
6. Run this command. Put the token in an environment variable, not in your shell history:

```bash
claude mcp add --transport http mentat "https://<deployment>.convex.site/mcp" --header "Authorization: Bearer $MENTAT_TOKEN"
```

7. Run `/mcp` in Claude Code and make sure that `mentat` is connected.

To stop a token, select the trash icon next to it on the Profile tab. The token stops working at once.

## Security

- Convex stores only the SHA-256 hash and the first 12 characters of a token.
- The server checks the Role on each request. A user who loses the admin Role loses access at once.
- A user can have 10 tokens at most.
- The server never logs a token.

## Add a tool

1. Write the tool with `defineTool` from `convex/mcpTool.ts`. Give every list or search an explicit limit.
2. Use only `userId` from the tool context to read or write data.
3. Add the tool to the list of its feature area, for example `libraryTools` in `convex/library/mcpTools.ts`.
4. For a new feature area, add its list to `TOOLS` in `convex/mcp.ts`.
5. Add a test to `convex/mcp.test.ts` that a token of one user cannot read the data of another user.
