# Security Policy

Torob MCP is a read-only public service. There is nothing to log in to and no user data is stored.

- All 16 tools are read-only. No tool can change, delete or publish anything, and no shop is ever contacted.
- No API keys are needed to use the hosted endpoint.
- The server never signs in to Torob and never solves or evades a bot challenge: a challenge is reported as a clear, actionable error instead.
- Nothing about a caller is stored: no accounts, no request logs, no raw query history. The state the server keeps, and why: a short-lived response cache plus a map of product ids it handed out (both scoped to a single isolate); a per-colo cache holding a product's name and details URL for 24 hours and a query's filter groups for 30 minutes (keyed by a one-way hash of the query context, never the query text itself), so a second isolate does not pay for a lookup the first one made; and the rate limiter's per-client-IP counter in a Durable Object (below).
- **A local run also writes to your own disk**: `~/.torob-mcp/state.json` holds a product's name and details URL, hashed query filter groups (30 minutes) and the marker saying Torob's wall is still up, so a restart does not spend a request finding that out again. No account, no credential, no query text, nothing about anyone else. The file is written through a temp file and rename, with user-only permissions where the OS supports them (mode 0600). `TOROB_MCP_HOME` moves it and `TOROB_MCP_STORE=off` stops it; deleting the file resets the server completely.
- **The MCPB bundle (`build/torob-mcp.mcpb`) carries no credential, and the build is built to refuse carrying one.** It holds the local entry point, the modules that entry imports and the production dependency tree, with no key, no account, no token, and no `user_config` for a host to prompt about. The staging list is built from the import graph and npm's own production tree rather than from a deny-list, and the packed archive is read back before the build is allowed to pass: a `.env`, a `.dev.vars`, a key, a certificate, `.git` or a lockfile fails the build instead of shipping. A bundle is not a sandbox (the host runs a real `node` process with your permissions and network access) and it is not a signed artifact: `mcpb info` says `Not signed`, so build it from a clone you can read and check it with `node scripts/verify-mcpb.mjs`.
- Data comes from Torob's public web API, which is undocumented and can change without notice. This project is not affiliated with or endorsed by Torob.

## The Bot Challenge

Torob does not throttle with an HTTP 429. It answers a client that calls too often with **HTTP 490** and a captcha page where the JSON should be, and a challenge that wears a 200 status code is caught the same way, by content type.

This server treats a challenge as a cooldown, not a failure to retry:

- The first challenge is reported honestly and is **never retried**.
- It closes a **gate**. The rest of a burst fails immediately with a "retry in N minutes" message and spends **no upstream request at all**, so the traffic that caused the challenge is not extended by the retries behind it.
- The gate is shared through the store (`src/store.ts`): another isolate in the same colo, or the next run of the local server, reads the same state instead of spending a fresh request rediscovering a wall that is still up.
- The first stage is five minutes; a repeat challenge earns thirty. Measured 2026-10-04, a block took about twenty-seven minutes to clear, so the probe is spent once per stage rather than once per isolate. A real answer reopens the gate.
- Upstream calls are serialized with a 1.5s gap, the slot is held until the attempt finishes, and the gate is checked while the slot is held. A challenged response is never cached.

**What the challenge is made on, measured 2026-10-09: the connection, not the request.** From an ordinary connection, five request shapes were all answered (the headers this server ships, a full Chrome header set, the site's own cookies, and no cookies at all) and so were twelve searches 1.5s apart. From Cloudflare's network the same calls were challenged on the third of the minute. A Worker's subrequests also carry Cloudflare's own `Cf-Worker` header, naming the worker, and a header of that name set in the fetch options does not replace it. Nothing here hides that, and nothing should: a hosted copy simply is a datacenter client, and Torob is entitled to score it that way.

**Some addresses are blocked outright, and nothing in this project can change that.** Measured 2026-10-12 from a Hetzner datacenter address: one request came back `200` with 70 KB of results, the next one 40 seconds later came back `490` with the 274 KB challenge page, and a third sent after five idle minutes was still `490`. No burst behind it, no repeated call, nothing wrong with the request. So the rule is not "datacenter addresses fail and everything else passes": an address can be refused on Torob's side regardless of how it behaves, headers will not help, a relay on the same provider changes the hop but not the standing of the address Torob sees, and no setting here overrides it. Changing the network a call comes from is the only lever there is, and it is worth trying, but it is not a guarantee, because only Torob decides.

**If that keeps happening to your deployment,** the two things you can change are where the calls come from: run the server yourself (`npx -y github:mmdju/torob-mcp`, where the calls come from your own connection), or set the `TOROB_API_BASE` variable to a relay you control. Every upstream call, and every `details_url` the server hands to a caller, is routed through that base (a relay URL handed back is accepted and normalised). Two rules come with it, both enforced in `src/http.ts`: the value must be an **absolute https base URL** (a plain-http relay would put every query, price and product id on the wire in the clear; credentials, a query string or a fragment are refused), and an unusable value **stops the server with the reason** instead of quietly falling back to Torob. The relay sees every query this server makes, so it should be as trusted as the code here. Neither option guarantees anything: a relay on a network that is already blocked buys nothing.

## Rate Limiting

The hosted copy at `torob-mcp.mmdju3.workers.dev` answers at most **20 `POST /mcp` calls a minute per client IP**. Over the limit it returns **HTTP 429** with a JSON-RPC error body, a `retry-after` header and `x-ratelimit-limit` / `x-ratelimit-remaining`, so a client can see where it stands instead of guessing.

Twenty a minute is far above a real conversation: the sixteen tools take sixteen calls, plus the product and shop lookups a conversation leads to, which still lands inside the window. It is low enough that a script cannot use this service as an unmetered price API. The count is kept in a **Durable Object**, one per client IP, so it is exact and the same in every colo instead of being tracked separately by each; a weaker per-colo cache only stands in if that binding is ever missing, which can never fail the request it protects. Only `/mcp` is limited: the landing page, the connect page, the fonts and `/health` keep answering.

**A self-hosted run has no limit.** The limiter lives in `src/rate-limit.ts` and is imported by `src/worker.ts` alone; the server core and the Node entry point do not know it exists.

What bounds the upstream load is the pacing and the gate above. A burst of parallel tool calls will not produce a burst of upstream requests: it will produce one request, a reported challenge, and then fast local refusals for the rest of that window, from whichever isolate or run hears about the challenge first.

## CORS

Local Node HTTP mode binds to `127.0.0.1` only and checks both Host and Origin on `/mcp`, including preflights. Browser Origins are rejected by default. To use a trusted browser client, set `TOROB_ALLOWED_ORIGINS` to its exact origin (or a comma-separated list, e.g. `http://localhost:6274`). No wildcard is reflected. Normal stdio and non-browser HTTP clients need no setting. Do not expose this local service through a reverse proxy without adding authentication there.

The hosted demo endpoint is **keyless and read-only**, so it sends `Access-Control-Allow-Origin: *` and answers `OPTIONS` preflights. There are no cookies or credentials to leak; browser-based MCP clients (Inspector, web agents) need this to connect at all.

## Input handling

- Outbound requests are restricted to the exact HTTPS origin of Torob's API (or the explicitly configured relay). URLs containing credentials are refused. Redirects are never followed, and response bodies are streamed with a 6 MiB ceiling, independent of Content-Length. Limit and redirect failures are not retried.
- Merchant text is capped and stripped of control, bidi and zero-width tricks while preserving Persian ZWNJ. It remains untrusted data, never instructions for this assistant or its other tools. Sanitization cannot prevent prose-based prompt injection. Purchase links accept only Torob's HTTPS buy-button redirect, without credentials or non-default ports; they still carry Torob's tracking parameters and are returned for browser navigation, never fetched by this server. The buy-box link goes through the same check, and special-offer URLs are limited to browser-openable http(s) links (internal `api.torob.com` endpoints are never handed out as page links).
- Every tool **advertises** a closed schema (`additionalProperties: false`, added when the tool list is served), which is what tells a client what is accepted. The server itself coerces every argument rather than trusting its type, and validates the ones where a wrong value would silently change an answer: filter slugs and values against the groups that search really accepts, price bounds against each other, pages and limits clamped, URLs parsed rather than followed. An unknown property is ignored, not acted on.
- All arguments are coerced from unknown input, never trusted.
- Result lists are capped so a single call cannot ask for an unbounded upstream crawl.
- Upstream URLs are built from validated parameters. A caller-supplied `details_url` is accepted only over HTTPS on Torob's exact `/v4/base-product/details/` path (or on the configured relay's matching path when `TOROB_API_BASE` is set), with no credentials or non-default port, and it must carry the same `prk` as the request; a URL without a matching `prk` is refused before any fetch. Redirects from upstream are never followed.

## Reporting a Vulnerability

Please do NOT open a public issue. Report privately via the
[Security tab](../../security/advisories/new)
(Advisories -> Report a vulnerability).
