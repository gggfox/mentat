import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";
import { mcp } from "./mcp";
import { share } from "./share";

const http = httpRouter();

authComponent.registerRoutesLazy(http, createAuth);

for (const method of ["POST", "GET", "DELETE"] as const) {
  http.route({ path: "/mcp", method, handler: mcp });
}
http.route({ path: "/share", method: "POST", handler: share });

export default http;
