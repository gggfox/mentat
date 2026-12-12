export const PUBLIC_FUNCTION_ALLOWLIST: Record<string, string> = {
  "auth:getCurrentUser": "The app asks it before sign-in. It returns null when no user is signed in.",
  "userRoles:getCurrent": "The app asks it before sign-in. It returns null when no user is signed in.",
};

export const PUBLIC_ROUTE_ALLOWLIST: Record<string, string> = {
  "POST /media/claim": "Media worker. It needs the shared secret MEDIA_WORKER_TOKEN and answers 401 without it.",
  "POST /media/complete": "Media worker. It needs the shared secret MEDIA_WORKER_TOKEN and answers 401 without it.",
  "POST /media/fail": "Media worker. It needs the shared secret MEDIA_WORKER_TOKEN and answers 401 without it.",
  "GET /api/auth/*": "Better Auth sign-in routes. Better Auth does its own checks.",
  "POST /api/auth/*": "Better Auth sign-in routes. Better Auth does its own checks.",
  "GET /.well-known/openid-configuration": "Better Auth public key discovery. It holds no user data.",
  "GET /.well-known/oauth-protected-resource": "OAuth protected resource metadata (RFC 9728). It holds no user data.",
  "GET /.well-known/oauth-protected-resource/mcp":
    "OAuth protected resource metadata (RFC 9728). It holds no user data.",
  "GET /.well-known/oauth-authorization-server":
    "OAuth authorization server metadata (RFC 8414). It holds no user data.",
  "POST /oauth/register": "OAuth dynamic client registration. Only allowed redirect URIs, 50 clients at most.",
  "GET /oauth/authorize": "OAuth authorize. It sends the browser to the consent page, where only an admin can approve.",
  "POST /oauth/token": "OAuth token endpoint. It needs a one-time code with PKCE, or a refresh token.",
};
