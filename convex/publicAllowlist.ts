export const PUBLIC_FUNCTION_ALLOWLIST: Record<string, string> = {
  "auth:getCurrentUser":
    "The app asks it before sign-in. It returns null when no user is signed in.",
  "userRoles:getCurrent":
    "The app asks it before sign-in. It returns null when no user is signed in.",
};

export const PUBLIC_ROUTE_ALLOWLIST: Record<string, string> = {
  "GET /api/auth/*":
    "Better Auth sign-in routes. Better Auth does its own checks.",
  "POST /api/auth/*":
    "Better Auth sign-in routes. Better Auth does its own checks.",
  "GET /.well-known/openid-configuration":
    "Better Auth public key discovery. It holds no user data.",
};
