# Architecture

How a question becomes an answer. No user data is stored anywhere in this path.

```mermaid
flowchart LR
    subgraph you [Your machine]
        agent[AI agent<br/>Cline / Cursor / Claude]
    end
    subgraph cf [Cloudflare Workers]
        worker[torob-mcp<br/>stateless, no database]
    end
    tr[(Torob public web API<br/>api.torob.com)]

    agent -->|POST /mcp<br/>Streamable HTTP, no key| worker
    worker -->|HTTPS + polite pacing<br/>reads only| tr
    tr -->|large JSON, seller lists| worker
    worker -->|small records<br/>toman, offers, URL| agent
```

What this means:

- **Stateless.** Every request stands alone: no sessions, no accounts, nothing to log in to.
- **Read-only.** All 16 tools carry `readOnlyHint`. Nothing here can change, delete or post anything, and no shop is ever contacted.
- **Small memory only.** The response cache is short-lived and per isolate with a 12MB byte budget, so one 1.4MB details payload cannot fill the isolate. A small map of product ids this server handed out lets a `prk` resolve back to its seller list, and the per-colo Cache API (or the local file) shares a product's name, details URL and query filter groups with another isolate. Prices are re-read from Torob when the cache expires.
- **Projected, not passed through.** A Torob search page is roughly 70KB of ranking metadata, experiment ids and ad plumbing. Every tool returns a compact record built by the server's projection layer instead.
- **Rate-limit aware.** Upstream calls are serialized with a gap, retried on transient failures with backoff, and abandoned fast on a hard failure. Torob does not throttle with a 429; a caller that goes too fast gets a bot challenge, handled below.
- **Metered on the hosted copy only.** `POST /mcp` on the deployed Worker allows 20 calls a minute per client IP and answers HTTP 429 with a `retry-after` past that, so the public service cannot be driven as an unmetered price API. The limiter is `src/rate-limit.ts`, imported by `src/worker.ts` alone: the server core has no such rule, and a self-hosted run is unlimited. The count lives in a Durable Object, one per client IP, so it is exact and the same in every colo; a per-colo cache stands in only if the binding is ever missing.
- **Challenges are not evaded.** Torob's edge answers some clients with a bot challenge. This server reads the JSON API only and never solves a challenge; a challenged response is reported as a clear, actionable error instead of being parsed into an empty result.

## Source layout

The projection layer used to live in one long file; it is now split by concern under `src/core/` while `src/project.ts` re-exports the same public surface:

- `core/raw.ts`: loose types for the upstream payloads.
- `core/ids.ts`: product id extraction and the details-URL gate.
- `core/state.ts`: per-isolate product memory, the shared store wrapper and the Worker `waitUntil` write queue.
- `core/cards.ts`: compact product cards and their flags (`has_wiki`, `has_variant`, `has_nearby_shop`, `is_authentic`).
- `core/offers.ts`: seller offers (guarantee, shipping methods, instalment plans, TorobPay discount, shop notes), the in-person shop list and the cheapest / best-rated / delivered summary.
- `core/product-content.ts`: specs, variants, category path, purchase options, price window, the buy box.
- `core/filters.ts`: filter group discovery, brand ids, price bounds and per-query filter memory.
- `core/search.ts`: search cache keys, projection, image search.
- `core/details.ts`: id resolution ladder, details cache, product details and similar products.
- `core/content.ts`: autocomplete, trending searches, popular cities, special offers.
- `core/price.ts`, `core/guide.ts`, `core/shops.ts`, `core/places.ts`: the remaining endpoints.

`src/http.ts` owns upstream pacing, the shared wall gate, redirect/body/origin guards and the optional relay. `src/tools.ts` holds 15 tool definitions and their argument validation; the sixteenth, `compare_shopping_list`, lives in `src/shopping-list.ts`. `src/server.ts` is the shared MCP server factory for both transports. `src/worker.ts` serves Cloudflare, `src/index.ts` serves Node (stdio and loopback HTTP), and `src/rate-limit.ts` is the hosted-only limiter.

## The two-hop product path

Torob does not expose a product-by-id endpoint. A product id alone is **not** an address upstream: feeding a search result's id back as a search query returns nothing, because the search endpoint matches names, not ids.

What works is the `more_info_url` each search row carries: a ready-made absolute details URL that already contains the `search_id` needed to open the product. So:

1. `search_products` returns cards, each carrying its `details_url`, and remembers each row's details URL against its `prk`.
2. `product_details(prk, details_url)` opens the product with no lookup at all: the URL the caller echoes back carries what the endpoint needs, which is the only path that works on an isolate that never saw the search. It is asked for before anything is remembered (a remembered address can outlive the `search_id` inside it), and a URL that names a **different** product than the `prk` is refused instead of opened.
3. Without the URL, the server falls back to what it remembers (in-process map, then the shared store), then to searching by the product's **name** and matching the id again.
4. Last, it tries the details endpoint with the id alone. Whatever answered, `resolved_by` says which path it was (`remembered`, `details-url`, `exact-id`, `name-search` or `id-only`), so a name match is never presented as the exact id.

The seller list, the reason a Torob MCP exists, lives at `products_info.result[]` upstream ("فروشنده‌ها"). It is projected into a first-class `offers[]` array. Each offer carries Torob's current signals: the guarantee status, the TorobPay credit flag and cash discount, instalment plans, shipping methods and per-method lines, extra fees, the seller's score text and summary lines, and an offer id. The same response also carries the **in-person** shops (`products_in_store_info`), the spec tables, the variant tabs and Torob's new **buy box** (`new_buy_box_*`: the seller Torob puts at the top, often with the «ضمانت ترب» badge, which is not necessarily the cheapest), so those reach the caller with no extra upstream request.

The price tools are one hop each, keyed by the same `prk`: Torob's chart (`/v4/base-product/price-chart/`, dated points, denser near today, two labelled series), its change feed (`/v4/base-product/price-history/`) and the timestamp of its last price update (`/v4/base-product/last-modified-date/`). Each is cached (six hours for the chart, thirty minutes for the others) because a price chart does not move faster than that. Two upstream families answer about shops rather than products: `/v4/internet-shop/details/` (the shop page's own data) and `/v4/internet-shop/list/` plus `/v4/internet-shop/base-product/list/` for the directory and a shop's catalogue. Image search takes an image URL rather than an upload (`/v4/base-product/search-by-image/`), so nothing a caller sends is stored, and the trending list is read from `/v4/search-trends/` on the same hourly rhythm as its cache. `product_guide` is its own hop too: `/v4/base-product/wiki/` is Torob's write-up of one product, turned into headings and text and cached for six hours. `special_offers` reads `/v4/special-offers/?page=0`: product collections carry `base_products` cards beside their group item; banner tiles carry links only; the nearby-shops widget has neither and is skipped.

## The bot wall, and what the server does about it

Torob's edge answers a client that calls too often with **HTTP 490** and an arCAPTCHA page where the JSON should be. This is not a 429 and not a redirect, and it does not clear on retry.

Measurements behind the design:

- 2026-09-24: a burst tripped it and the block cleared after about five idle minutes. Re-measured 2026-10-03/04: the trigger is far lower, one or two requests after a long idle, and one block took about twenty-seven minutes to clear.
- 2026-10-09: **where the call comes from, not what it sends.** From an ordinary connection, five request shapes were all answered (the headers this server ships, a full Chrome set, the site's own cookies, and none) and twelve searches 1.5s apart went through. From Cloudflare's network the same calls drew HTTP 490 with a 274KB arCAPTCHA page on the third request of the minute. A Worker's subrequest also carries Cloudflare's own `Cf-Worker` header, naming the worker; a header of the same name in the fetch options arrives beside it rather than replacing it.
- 2026-10-12: **some addresses are blocked outright.** From a Hetzner datacenter address one request came back 200 with 70KB of results, the next one 40 seconds later came back 490, and a third sent after five idle minutes was still 490. No header or setting here changes that.

So `TOROB_API_BASE` exists: set it and every upstream call, plus every `details_url` handed to a caller, goes through that base instead of `api.torob.com`. A value that is not an absolute https base URL (no credentials, no query or fragment) stops the server with the reason rather than half-applying. Pointing it at a relay on a network Torob does not refuse is the only lever a caller has, and it is worth trying, but not a cure.

The server treats a challenge as a cooldown, not a failure to retry:

- The first challenge is reported honestly. It is never retried, and solving it is not this server's job.
- It closes a **gate**. The rest of the burst fails immediately with a "retry in N minutes" message and **spends no upstream request at all**, so the traffic that caused the challenge is not extended by the retries behind it.
- The gate is **shared through the store** (`src/store.ts`), not held by one isolate: another isolate in the same colo, or the next run of the local server, reads the same state instead of spending a fresh request to rediscover a wall that is still up.
- Two stages: five minutes for the first challenge, thirty once a repeat has said the short one was not enough. The probe that discovers the long stage is spent once per stage rather than once per isolate.
- A real answer reopens the gate only for a call that started after it shut, so a response already in flight cannot undo a fresh challenge.
- Upstream calls are serialized one at a time with a 1.5s gap. The slot is held until the attempt finishes, and the gate is checked while the slot is held, so a challenged burst costs exactly one request. A challenged response is never cached; retry waits do not hold the slot.

## Reading a response that answers 200

The projection layer exists because a well-formed response can still be wrong in a way that reads as an answer. These were found and fixed by live testing, not by reading code:

- **A product id is not an address upstream, and not a search term.** The card's `details_url` is the path that needs no memory at all, and a name match is reported as such rather than passed off as the same id.
- **A filter value is not a filter until upstream accepts it.** Torob ignores a slug or value it does not know and answers unfiltered, which reads as a filtered answer. Every search carries the filter groups it really accepts, with the values each takes, and a value outside that list is refused with the real ones.
- **Ids arrive as both numbers and strings.** Province and city ids are numeric; a string-only coercion dropped every row of a perfectly good response.
- **A field name guessed wrong returns an empty list, not an error.** `title` versus `name` on the location endpoints produced a clean `[]`. Rows that exist and cannot be read raise an error, because only `results: []` means "there is nothing here".
- **The same list arrives more than once.** Upstream splits filter groups across `filters1`, `filters2` and `attributes`; one group per slug survives, and the modern `available_filters` key is read as a fourth source so a rename cannot quietly turn the surface into "no filters".
- **A field Torob fills in is worth more than a derived guess.** Availability uses the product page's own `availability` and `is_accessible` booleans before falling back to price.
- **A shape change must not take the answer down with it.** An unreadable filter surface now travels as `available_filters_note` beside an empty list instead of failing the whole search, and an unreadable surface is not remembered. The two location lists are read and checked inside the cached fetch, so a payload that failed is never what the cache holds for a day; the province list goes further still, since it always has 31 rows and an empty one is refused outright.

## The local server

Everything above runs in two places. The hosted Worker (`src/worker.ts`) and the Node entry (`src/index.ts`) share `buildServer` and the same 16 tools; the one difference that matters is **where what a run learns is kept**.

- `src/store.ts` is that place, behind a single interface. On Workers it is the Cache API, which is per-colo, so the colo whose egress Torob challenged carries that fact while another colo is not punished for it. On Node a backend is installed at startup by `src/store-node.ts`.
- The local backend writes `~/.torob-mcp/state.json`. `TOROB_MCP_HOME` moves the directory, `TOROB_MCP_STORE=off` turns the store off. It holds a product's name and details URL, hashed query filter groups (30 minutes), and the marker saying the wall is still up. Writes go through synchronously, because a lost write here is either an extra search or a fresh request spent rediscovering a wall that has not lifted. The file is written atomically with user-only permissions where the OS supports them (mode 0600).
- `src/store-node.ts` is imported by `src/index.ts` alone. The Worker bundles from `src/worker.ts`, so no `node:` import reaches it: `npx wrangler deploy --dry-run` followed by a search of the output for `node:` comes back empty.

```bash
node dist/index.js            # stdio - what an MCP client spawns
node dist/index.js --http     # Streamable HTTP on 127.0.0.1:3000/mcp, or PORT if set
```

Or `npx -y github:mmdju/torob-mcp`, which builds through the `prepare` script on a checkout that has no `dist/` yet.

## The MCPB bundle

`npm run build:mcpb` packages that same Node entry as `build/torob-mcp.mcpb`, the single file an MCPB host installs. The whole design is one sentence: **the bundle contains no second implementation of the MCP server.** It stages `dist/index.js` and every relative module that file reaches (including `dist/core/*`), copies the dependencies that file needs, and lets the host run `node ${__dirname}/dist/index.js` over the same stdio transport, with `buildServer` and the same 16 tools behind it.

```mermaid
flowchart TB
    clone[(clone)] --> build["npm run build:mcpb<br/>scripts/build-mcpb.mjs"]
    build --> stage["build/mcpb/ staging<br/>dist/ import closure + production deps"]
    stage --> cli["mcpb validate + pack<br/>@anthropic-ai/mcpb, pinned"]
    cli --> bundle[("build/torob-mcp.mcpb")]
    bundle --> host[MCPB host installs it]
    host --> entry["node dist/index.js<br/>stdio, inside the unpacked bundle"]
    entry --> server["buildServer()<br/>src/server.ts"]
    server --> tools[the 16 tools]
    server --> torob[(Torob public web API)]
```

The bundle declares **no `user_config`**, no `env` block and no platform overrides, because the server needs no credential: Torob requires none and this server never signs in. The two environment variables a local run honours (`TOROB_MCP_HOME` and `TOROB_MCP_STORE=off`) belong to the host's environment, not to the bundle. The 20 calls/minute limit stays on the hosted Worker, so an MCPB run has no limit of ours; Torob's own pacing and bot wall still apply.

## Verify it yourself

`node scripts/verify-live.mjs` (needs Node.js 18+, nothing to install).

It drives the real endpoint the way an MCP client does and calls the tools in its list. It paces its calls, because Torob challenges a burst, and reports a challenge as the finding it is **without failing the run**. Pass a gap in seconds to slow it further: `node scripts/verify-live.mjs 5`, or `node scripts/verify-live.mjs <url> 5` to point it elsewhere.

The hosted copy has its own limit, 20 `/mcp` calls a minute per client, and that budget belongs to the address, which a scheduled runner shares with other jobs. A 429 is therefore waited out (the window the response names, three attempts) instead of being read as a broken endpoint; only a limit that outlasts the wait fails the run.

A red badge on the [Test workflow](../.github/workflows/test.yml) means the code failed its own suite. The scheduled [Live verify](../.github/workflows/verify.yml) badge means the endpoint stopped answering its contract, or that Torob renamed something a live check reads, since those checks fail the run too. A challenge is the one live failure that never reddens it.

`node scripts/probe-api.mjs` maps the live Torob API directly and verifies every endpoint and field this server relies on; run it from the deployment target and compare with a deployed worker.

`node scripts/verify-pack.mjs` is the packaging half of the same idea: it packs the project, installs the tarball into a throwaway project and drives the installed bin through a handshake. It needs the network and git, so it is run by hand and is not part of `npm test`.

`node scripts/verify-mcpb.mjs` is the bundle's version of that check: it unpacks `build/torob-mcp.mcpb` into an empty directory, launches it exactly as the manifest says, and drives a handshake, a tool list and one real `torob_suggest` call. Also run by hand, for the same reason.

[examples/python.py](../examples/python.py) is a copy-paste client for the same endpoint.
