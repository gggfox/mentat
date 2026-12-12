import { createServer, type Server } from "node:http";

export type Heartbeat = { beat: () => void; isHealthy: () => boolean };

export function makeHeartbeat(maxSilenceMs: number, clock: () => number): Heartbeat {
  let last = clock();
  return {
    beat: () => {
      last = clock();
    },
    isHealthy: () => clock() - last <= maxSilenceMs,
  };
}

export function startHealthServer(port: number, heartbeat: Heartbeat): Server {
  const server = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/healthz") {
      const healthy = heartbeat.isHealthy();
      response.writeHead(healthy ? 200 : 503, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: healthy }));
      return;
    }
    response.writeHead(404).end();
  });
  server.listen(port);
  return server;
}
