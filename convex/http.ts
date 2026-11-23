import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";
import { mcp } from "./mcp";

const http = httpRouter();

authComponent.registerRoutes(http, createAuth);

// Spike for issue #4. Streamable HTTP uses POST for messages and GET or DELETE for streams.
for (const method of ["POST", "GET", "DELETE"] as const) {
  http.route({ path: "/mcp", method, handler: mcp });
}

export default http;
