import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";
import { bookmarkShare } from "./bookmarks/share";
import { mcp } from "./mcp";
import { mediaClaim, mediaComplete, mediaFail } from "./mediaHttp";
import { authorizationServer, authorize, protectedResource, register, token } from "./oauth/endpoints";
import { share } from "./share";

const http = httpRouter();

authComponent.registerRoutesLazy(http, createAuth);

for (const method of ["POST", "GET", "DELETE"] as const) {
  http.route({ path: "/mcp", method, handler: mcp });
}
http.route({ path: "/share", method: "POST", handler: share });
http.route({ path: "/bookmark", method: "POST", handler: bookmarkShare });
http.route({ path: "/media/claim", method: "POST", handler: mediaClaim });
http.route({ path: "/media/complete", method: "POST", handler: mediaComplete });
http.route({ path: "/media/fail", method: "POST", handler: mediaFail });

for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
  http.route({ path, method: "GET", handler: protectedResource });
}
http.route({ path: "/.well-known/oauth-authorization-server", method: "GET", handler: authorizationServer });
http.route({ path: "/oauth/register", method: "POST", handler: register });
http.route({ path: "/oauth/authorize", method: "GET", handler: authorize });
http.route({ path: "/oauth/token", method: "POST", handler: token });

export default http;
