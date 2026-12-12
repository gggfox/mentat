---
status: accepted
---

# OAuth for the MCP connector

claude.ai adds a remote MCP server as a custom connector. The connector signs in with OAuth 2.1. Before this ADR, `/mcp` accepted only personal access tokens.

Sources:

- MCP authorization spec 2025-11-25: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- Claude connector authentication: https://claude.com/docs/connectors/building/authentication

```mermaid
sequenceDiagram
  participant C as claude.ai
  participant M as Convex /mcp
  participant A as Convex /oauth/*
  participant W as Mentat app
  C->>M: POST /mcp (no token)
  M-->>C: 401 WWW-Authenticate: Bearer resource_metadata=...
  C->>A: GET metadata, POST /oauth/register
  C->>A: GET /oauth/authorize (PKCE S256, state, resource)
  A-->>W: 302 /oauth/consent?request=id
  W->>A: oauth/consent:approve (admin only)
  W-->>C: 302 callback?code&state
  C->>A: POST /oauth/token (code, code_verifier)
  A-->>C: access token (1 h), refresh token
  C->>M: POST /mcp Bearer access token
```

## Decision: Mentat is its own authorization server

The Convex HTTP actions host (`*.convex.site`) is the issuer, the authorization server and the resource server. The code is in `convex/oauth/`.

| Endpoint | Use |
| --- | --- |
| `GET /.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-protected-resource` | Protected resource metadata (RFC 9728) |
| `GET /.well-known/oauth-authorization-server` | Authorization server metadata (RFC 8414) |
| `POST /oauth/register` | Dynamic client registration (RFC 7591) |
| `GET /oauth/authorize` | Checks the request, then sends the browser to the consent page of the app |
| `POST /oauth/token` | Authorization code and refresh token grants |

1. Better Auth sessions live on the app origin, not on `*.convex.site`. So the consent page is in the app, and `/oauth/authorize` sends the browser there.
2. Only an admin can approve. Mentat has one owner, and the owner is the admin. `/mcp` checks the Role again on each request.
3. PKCE uses `S256` only. A code lives 60 seconds and works once. A failed exchange deletes the code.
4. Tokens are opaque random strings. Convex stores only their SHA-256 hash, the same as personal access tokens. A delete revokes a token at once.
5. Each grant stores its `resource`, the canonical URL of `/mcp`. `/mcp` refuses a token with a different `resource` (wrong audience).
6. An access token lives 1 hour. A refresh token lives 30 days and rotates on each use. A rotated refresh token stays 1 day so that the server can see a reuse. A reuse revokes the whole grant.
7. Registration accepts only `https://claude.ai/api/mcp/auth_callback` and loopback redirects (Claude Code). Loopback redirects match without the port (RFC 8252).
8. Every table has a limit: 50 clients, 20 open authorization requests, 10 grants for each user. An hourly cron deletes expired rows.
9. A full table refuses new rows. It never deletes the row of another caller, so that a stranger cannot delete the open request or the code of the owner. A new registration can replace only an old client that has no grant and no open request.

## Rejected options

| Option | Why not |
| --- | --- |
| Better Auth OAuth provider plugin | It needs new tables in the Better Auth component, so a local install of the component. That is a large change to the sign-in path. |
| Client ID Metadata Documents | The server must then fetch a URL that the client gives (SSRF). Claude uses DCR when the metadata does not advertise CIMD. |
| JWT access tokens | Revocation then needs a deny list. One small owner app does not need stateless checks. |
| Static `Authorization` header in the connector | Claude custom connectors accept it, and a personal access token works there today. OAuth gives short-lived tokens and per-client revocation. |

## Risk

Denial of service: a stranger can fill the 20 open requests. Then `/oauth/authorize` answers `temporarily_unavailable` for up to 10 minutes. The owner tries again later. This is better than a limit that deletes the request of the owner.

Consent phishing: another person can start a connection in their own claude.ai and send the authorize link to the owner. The consent page must tell the owner to approve only a connection that the owner started just now. It must show the redirect host, and warn on a loopback redirect.
