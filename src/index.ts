#!/usr/bin/env node
// torob-mcp (Node): stdio by default, Streamable HTTP with --http.
import { createServer } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { MAX_BODY_BYTES, PORT } from "./config.js";
import { setUpstreamBase, UPSTREAM_BASE_ENV } from "./http.js";
import { LANDING, MCP_PAGE } from "./landing.js";
import { buildServer, VERSION } from "./server.js";
import { installFileStore } from "./store-node.js";

// The public demo and the local process have different trust boundaries.
// Local browser clients must be explicitly allowed; stdio needs no CORS.
const allowedOrigins = new Set((process.env.TOROB_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean));
const CORS_HEADERS = {
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, mcp-session-id, mcp-protocol-version, authorization",
  "access-control-expose-headers": "mcp-session-id",
};

async function main() {
  // What this run learns goes on disk before anything else happens. Without it
  // a restart forgets both the product names it found and the wall Torob had
  // just put up - and rediscovering the wall costs exactly the kind of extra
  // request that extends it. `TOROB_MCP_STORE=off` opts out.
  if (process.env.TOROB_MCP_STORE !== "off") installFileStore();
  // `TOROB_API_BASE` points upstream calls at a relay of your own. A value that
  // cannot be used stops the server here, with the reason, rather than letting
  // every tool answer "could not reach Torob".
  setUpstreamBase(process.env[UPSTREAM_BASE_ENV]);

  if (process.argv.includes("--http")) {
    // Stateless: every POST is self-contained. The SDK requires a fresh
    // transport (and therefore a fresh Server) per request.
    const http = createServer((req, res) => {
      // req.url carries any query string ("/mcp?x=1"), while the Worker routes
      // on pathname. Matching the raw string made one runtime answer and the
      // other 404 the very same request.
      const path = (req.url ?? "").split("?")[0];
      if (path === "/mcp") {
        let host = "";
        try { host = new URL(`http://${req.headers.host ?? ""}`).hostname; } catch { /* reject below */ }
        const origin = req.headers.origin;
        if (!["127.0.0.1", "localhost"].includes(host) || (origin !== undefined && !allowedOrigins.has(origin))) {
          res.writeHead(403, { "content-type": "text/plain; charset=utf-8" }).end("Origin or Host not allowed");
          return;
        }
        if (origin !== undefined) {
          res.setHeader("access-control-allow-origin", origin);
          res.setHeader("vary", "Origin");
        }
      }
      if (req.method === "OPTIONS" && path === "/mcp") {
        res.writeHead(204, { ...CORS_HEADERS, "access-control-max-age": "86400" }).end();
        return;
      }
      if (req.method === "POST" && path === "/mcp") {
        res.setHeader("access-control-expose-headers", CORS_HEADERS["access-control-expose-headers"]);
        // Collect Buffers and decode once at the end: string-concatenating
        // chunks can split a multi-byte Persian character across boundaries.
        const chunks: Buffer[] = [];
        let size = 0;
        let tooBig = false;
        req.on("data", (c: Buffer | string) => {
          if (tooBig) return;
          const chunk = Buffer.isBuffer(c) ? c : Buffer.from(c);
          size += chunk.length;
          // Unbounded bodies OOM the process before routing runs.
          if (size > MAX_BODY_BYTES) {
            tooBig = true;
            chunks.length = 0;
            if (!res.headersSent) {
              res.writeHead(413, { "content-type": "text/plain; charset=utf-8" }).end("Body too large");
            }
            return;
          }
          chunks.push(chunk);
        });
        req.on("error", () => {
          if (!res.headersSent) res.writeHead(400, { "content-type": "text/plain; charset=utf-8" }).end("Bad request");
        });
        req.on("end", async () => {
          if (tooBig || res.writableEnded) return;
          const body = chunks.length ? Buffer.concat(chunks).toString("utf8") : "";
          let parsed: unknown;
          try {
            parsed = body ? JSON.parse(body) : undefined;
          } catch {
            if (!res.headersSent) res.writeHead(400).end("Bad request: invalid JSON");
            return;
          }
          const reqServer = buildServer();
          const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
          try {
            await reqServer.connect(transport);
            await transport.handleRequest(req, res, parsed as any);
          } catch {
            if (!res.headersSent) res.writeHead(400).end("Bad request");
          } finally {
            try { await transport.close(); } catch { /* ignore */ }
            try { await reqServer.close(); } catch { /* ignore */ }
          }
        });
      } else if (
        // HEAD answers what GET would: a proxy or health check that probes with
        // HEAD used to fall through to 404, which reads as "not an MCP
        // endpoint" when it is one. Node drops the body for a HEAD on its own.
        (req.method === "GET" || req.method === "HEAD") &&
        path === "/mcp"
      ) {
        // Same rule as worker.ts: the transport is GET-stream-or-405, and a
        // browser is the only client that asks for text/html. Answering 200
        // with HTML here is what made the hosted worker burn its quota - the
        // SDK reads it as a stream that opened and ended, and reschedules a
        // reconnect forever.
        const accept = String(req.headers.accept || "").toLowerCase();
        if (accept.includes("text/html") && !accept.includes("text/event-stream")) {
          res
            .writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" })
            .end(MCP_PAGE);
        } else {
          res
            .writeHead(405, { "allow": "POST", "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" })
            .end("Method Not Allowed: this server is stateless, POST to /mcp.");
        }
      } else if (req.method === "GET" && path === "/health") {
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, service: "torob-mcp", version: VERSION }));
      } else if (req.method === "GET" && (path === "/" || path === "")) {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(LANDING);
      } else {
        res.writeHead(404).end("Not found. POST /mcp for MCP, GET /health for health.");
      }
    });
    http.listen(PORT, "127.0.0.1", () => console.error(`torob-mcp HTTP on 127.0.0.1:${PORT}/mcp`));
  } else {
    await buildServer().connect(new StdioServerTransport());
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
