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
| `get_interest_profile(limit?)` | The Tags with the most Documents, each with `count` and `lastSavedAt`. It counts Document Tags only. `lastSavedAt` is the time of the newest Tag link | `limit` is 1 to 50, default 20. The query reads 500 Tags and 1000 links for each Tag at most |
| `save(link, note?)` | The new Document ID, or the old one with `duplicate: true` | `note` is 2000 characters at most |
| `get_document(id)` | The full text of a short Document, or its list of Sections | Full text up to 40 kB, 500 Sections at most |
| `get_section(id)` | The text of one Section | 40,000 characters at most, with a `truncated` flag |
| `create_fact(type, front, back?, choices?, answerIndex?, explanation?, tags, documentId?, quote?)` | The new Fact ID. The Fact makes its Cards at once | Same limits as the app: 10,000 characters for each field, 1 to 5 Tags. A `quote` needs a `documentId`. A `multipleChoice` Fact needs 2 to 6 `choices` and an `answerIndex`, and no `back`. Other types need `back` and refuse `choices` |
| `update_fact(id, type?, front?, back?, choices?, answerIndex?, explanation?, tags?, documentId?, quote?)` | The changed Fact | A field that you do not give stays as it is. `tags` replaces all Tags. A change from `multipleChoice` to another type drops the Choices and keeps the correct Choice as the Back |
| `search_facts(text?, tag?, limit?)` | Facts with their Tags | Give `text` or `tag`. `limit` is 1 to 50, default 20. The search reads 2000 Facts at most |
| `list_due(limit?)` | Due Cards with their Facts, Due Cards first, then new Cards | `limit` is 1 to 100, default 20 |

The Fact tools use the same validation as the app. `type` is any Fact type that `convex/review/fact.ts` defines: Basic or Basic and reverse. A Fact from MCP is a normal Fact. It does not go through the Fact proposal flow.
`text` of `search_facts` matches the Front or the Back and ignores case. `tag` ignores case.
`list_due` uses the same daily limits as the review queue in the app. Its day starts at 00:00 UTC.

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

## OAuth for claude.ai

`/mcp` also accepts OAuth access tokens. claude.ai custom connectors sign in with OAuth 2.1, PKCE `S256` and dynamic client registration. See [ADR 0005](adr/0005-oauth-for-the-mcp-connector.md).

| Endpoint | Use |
|---|---|
| `GET /.well-known/oauth-protected-resource/mcp` | Protected resource metadata |
| `GET /.well-known/oauth-authorization-server` | Authorization server metadata |
| `POST /oauth/register` | Client registration. Only `https://claude.ai/api/mcp/auth_callback` and loopback redirects |
| `GET /oauth/authorize` | Sends the browser to `/oauth/consent` in the app. Only an admin can approve |
| `POST /oauth/token` | Code and refresh token grants |

An access token lives 1 hour. A refresh token lives 30 days and rotates on each use. A reused refresh token revokes its grant.

### Add Mentat to claude.ai

1. Make sure that the Convex variable `SITE_URL` of the deployment is the app URL. `/oauth/authorize` sends the browser to `SITE_URL/oauth/consent`.
2. Find the HTTP actions URL of the Convex deployment. It ends in `.convex.site`.
3. In claude.ai, open **Settings**, then **Connectors**, then **Add custom connector**.
4. Enter the URL `https://<deployment>.convex.site/mcp`. Leave the OAuth client ID and the client secret empty.
5. Select **Add**, then **Connect**. claude.ai opens the consent page of Mentat.
6. Sign in as the admin, if the app asks.
7. Make sure that the page shows `claude.ai` as the target of the sign-in code.
8. Select **Approve**. The browser goes back to claude.ai, and the connector is connected.

```mermaid
flowchart LR
  A[/oauth/authorize/] -->|302 ?request=id| B[/oauth/consent page/]
  B -->|not signed in| C[/sign-in?redirect=.../] --> B
  B -->|Approve| D[oauth/consent:approve] -->|code and state| E[claude.ai callback]
  B -->|Deny| F[oauth/consent:deny] -->|access_denied| E
  G[Profile tab] --> H[Connected clients] -->|Revoke| I[oauth/consent:revokeGrant]
```

The consent page shows the client name and the host that gets the sign-in code. The client gives its own name at registration, so trust the host, not the name. A loopback host, for example `127.0.0.1:4711`, gets a warning: any program on the computer can open a local port.

Only an admin can approve. The sign-in page accepts a `redirect` path only in the app. It refuses a full URL.

### Revoke a connected client

1. Open the Profile tab.
2. Under **Connected clients**, select the trash icon next to the client.

The access token and the refresh token stop working at once. To connect again, select **Connect** in claude.ai.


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
