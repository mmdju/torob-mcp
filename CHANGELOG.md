# Changelog

Releases of the service (`https://torob-mcp.mmdju3.workers.dev/mcp`) and of the code in this repository. Dates are UTC.

## 0.6.0 - 2026-12-18

A rebuild of the projection layer, a pass over the docs, and the Torob signals that appeared since 0.5.12. Every new shape was checked against a live response on 2026-12-18 before it was projected.

### Added

- **`product_details` carries Torob's buy box (`buy_box`).** The seller Torob puts at the top of the product page (`new_buy_box_*`): `shop_name`, `price_toman`, `price_text`, `badge` (measured live: `"ضمانت ترب"`), `badge_style`, `button_text`, `is_guaranteed`, `more_sellers_text`, `buy_url`, `offer_id` and `source_type`. It is often not the cheapest offer, so it travels separately from `cheapest_offer`; the buy link passes the same Torob-redirect gate as every other purchase link.
- **Offers carry Torob's newer signals.** Each offer now has `offer_id`, `shop_score_text`, `shop_notes[]` (all lines of Torob's seller summary, not just the first), `extra_fee_text`, `shipping_methods[]`, `shipping_details[]`, `installment_plans[]` (provider, title, description, link), `accepts_torobpay`, `supports_installment`, `torobpay_cash_discount_toman` and `torobpay_cash_discount_text`. Measured on one phone: 85 offers with Torob's guarantee, 45 with instalments, 12 under the TorobPay credit filter and 7 with a cash discount, all previously dropped on the floor.
- **`product_details` seller filters:** `guarantee_only`, `torobpay_only` and `installment_only` narrow the offers and recompute `cheapest_offer`, `best_rated_offer`, `cheapest_delivered_offer` and `price_spread_toman` from the matching offers. The response reports `offer_filters_applied`, `offers_matching` and `offers_filter_note` when nothing matches; `offer_count` still reports every seller Torob sent.
- **Search cards carry Torob's flags** only when true: `has_wiki` (a `product_guide` exists), `has_variant`, `has_nearby_shop`, `is_authentic`.
- **`special_offers` was rebuilt for Torob's current page shape.** The upstream page now sends product collections with 16 `base_products` cards beside the group item, plus banner tiles and a nearby-shops widget. The tool returns groups with sample cards (`products[]` with `prk` and `details_url`, capped by `products_per_group`, and `products_total`), banner tiles with browser-openable URLs, and skips the widget that has neither a link nor products. `api.torob.com` endpoints are no longer handed out as page links.
- **`find_shops` rows carry `guarantee` and `accepts_torobpay`** when Torob sends them; `list_locations`' `popular_cities` now keep the `province_id` Torob sends instead of reporting null.
- **`tests/signals.test.mjs`** covers the new fields, the buy box, the seller filters and the empty-filter answer. **`tests/docs.test.mjs`** gates the documentation: every tool is named in both readmes and the tool reference, the tool count is 16, and no merge marker or stale "monthly" claim remains.

### Fixed

- **Threshold-based free shipping was read as unconditional.** Torob sends `shipping_badge.lead: { free: true }` for phrases like "ارسال رایگان از ۱۵٬۰۰۰٬۰۰۰ تومان"; `free_shipping` now comes only from `more_info.free_shipping`, and the number in a threshold/free/unknown postage line is no longer parsed as a postage fee.
- **`payment_on_delivery` sentences were turned into `false`.** Torob sometimes sends the description as a string rather than a boolean; a present, non-negative sentence now reads `true`, a negative sentence `false`, and silence stays `null`.
- **Filtered `product_details` now moves the headline price too.** With `guarantee_only`, `torobpay_only` or `installment_only`, `cheapest_price_toman` follows the matching offers and is `null` when none match, instead of quoting the unfiltered card price.
- **Small projection fixes:** `purchaseOptionsOf` keeps missing seller counts `null`; the buy box falls back to the legacy fields when the new ones are empty strings; `priceBoundsOf` and `brandValuesOf` also read `available_filters`; remembered name-only ids report `url: null` rather than `""`.
- **Details URL validation tightened:** only the exact `/v4/base-product/details/` path is accepted (no subpaths), and a caller-supplied `details_url` must carry the same `prk` as the request. A relay-hosted details URL handed out under `TOROB_API_BASE` is accepted back and normalised.
- **`TOROB_API_BASE` details URLs:** cards now hand out `details_url` on the relay base when one is configured, so the promise that every handed-out link stays off the walled host is true; the URL validation accepts it.
- **Local store privacy:** shared filter memory is keyed by a one-way hash instead of the raw query wording, and `state.json` is written atomically with mode 0600 where supported. SECURITY.md now describes the file accurately.
- **HTTP and runtime hardening:** the wall is re-checked after the pacing wait while the slot is held; a cache clear can no longer be repopulated by an older in-flight response; the local HTTP server decodes request bodies from Buffers (split multi-byte Persian characters are safe) and answers 413 instead of resetting the connection on an oversized body.

### Changed

- **The projection layer was split by concern under `src/core/`** (`cards`, `offers`, `product-content`, `filters`, `search`, `details`, `content`, `price`, `shops`, `guide`, `places`, `state`, `ids`, `raw`), with `src/project.ts` re-exporting the same public surface so tools, scripts and tests keep one import site. The cache key for ordered filters is now canonical, category children are cached per parent with `has_more` computed from the full list (upstream ignores `size`), and seller summaries are computed by one shared `summarizeOffers` helper used by both `product_details` and its filters.
- **Upstream relay validation:** `TOROB_API_BASE` now also refuses credentials, a query string or a fragment instead of silently dropping them.
- **HTTP pacing:** a caller refused by the closed wall gate no longer advances the pacing floor for the callers behind it, and timeout detection checks the error name instead of only the message text.
- **The cache lifetime words match the code:** `ATTRIBUTION`, the server instructions and the docs now say search and product prices are cached for at most half an hour while charts, guides, shop profiles and location lists can be older, instead of claiming every answer is at most half an hour old.
- **Documentation rewritten:** `README.md`, `README_FA.md`, `docs/tools.md`, `docs/architecture.md`, `docs/card.d.ts`, `SECURITY.md` and `examples/sample-calls.md` now describe 16 tools everywhere (the MCPB section still said 14), include `compare_shopping_list` and `product_guide` in the tool tables, remove the leftover merge marker `>>>>>>> pr-9` from `docs/tools.md`, fix the Persian README's reversed sentence and wording, and describe Torob's dated chart points instead of monthly ones. `docs/card.d.ts` no longer pretends `product_details` returns every `ProductCard` field.
- **`scripts/verify-live.mjs`** now checks the offer seller summary, shipping methods, buy box when present, and the product collections in `special_offers`; its stale comment about a non-public repository and its "month(s)" label are gone. **`scripts/probe-api.mjs`** takes `shop_id` from the first offer on the product details payload, because search cards no longer carry it; the shop profile and catalogue checks were being skipped on every run. **`scripts/build-mcpb.mjs`** now checks every staged `dist/` module (including `dist/core/*`) in the unpacked archive.
- **Test fixes:** `tests/mcpb.test.mjs` used `for ... in` over an array (checking array indices instead of the two filenames) and now uses `for ... of`; `tests/agent-surface.test.mjs` reads the split source files and the new instruction fields; `tests/version-sync.test.mjs` also holds the lockfile's package version to `package.json`; `tsconfig.json` enables `noUnusedLocals` and `noUnusedParameters`.

### Dependencies

- `@modelcontextprotocol/sdk` 1.32.2 -> 1.32.3.
- `wrangler` 4.160.1 -> 4.176.0, `typescript` ^5.9.3, `@types/node` ^22.20.8.
- `npm audit --omit=dev` is clean (the critical `cross-spawn` finding via the SDK is gone). The full audit still reports advisories inside the pinned `@anthropic-ai/mcpb` dev tool (`tmp` via `external-editor`, and its bundled `zod`); there is no fixed release of that CLI yet and it never ships in the runtime or the bundle.

### Coverage

- 265 tests pass (243 before, plus expanded discovery, signals, shops, relay, tools, cache and docs gates), while `npm run typecheck` and the MCPB bundle build also pass.
- Verified live on 2026-12-18: direct Torob API from the dev machine answered every endpoint (probe: no challenge), the worker health/landing/handshake/tool list passed, and the hosted worker's Torob call was challenged at the time of the check, which is the documented wall behaviour, not a deployment fault.

## 0.5.12 - 2026-11-14

Six external pull requests, reviewed line by line against main and merged in one pass: a sixteenth tool, a packaging format, and four hardening fixes. Two of them needed work after the merge - one had been cut against an older tree, one arrived with a merge that had silently dropped changelog entries - and both were brought onto the current tree before landing.

### Added

- **`compare_shopping_list` (#9, behnawwm) - the sixteenth tool.** For a list of 1-10 selected products, each with its card's `details_url` and an optional quantity: every shop's cheapest eligible offer per item, shops ranked by covered items before the quantity-adjusted subtotal, `missing_prks` and a `comparison_complete` flag so a partial basket can never read as a whole one. Shipping is explicitly excluded, uncertain offers are excluded rather than guessed at, and a failed lookup travels in its own row instead of hiding the rest. Each item costs exactly one details fetch.
- **MCPB packaging (#2, Khojoii).** `npm run build:mcpb` stages `dist/` by its import closure, copies the production dependency tree, writes the manifest's version from package.json, packs `build/torob-mcp.mcpb` and reads the archive back to prove what it claims. `tests/mcpb.test.mjs` gates the manifest against the packager's own schema, and `scripts/verify-mcpb.mjs` proves a bundle end to end by hand. The manifest was refreshed onto the current tree - sixteen tools, current version - and the changelog entries a merge had dropped were restored.

### Fixed

- **Dependencies (#5, behnawwm):** the SDK is pinned to 1.32.2 (the advisory-fix line for the v1 SDK), wrangler moves 4.137 → 4.160.1, and `npm audit` goes from eight findings (three high) to zero.
- **The local `--http` server (#6, behnawwm) now binds `127.0.0.1` and checks both Host and Origin on `/mcp`.** A neighbour on the same LAN, or a browser tab from anywhere, could previously drive the local server and spend its network's reputation on Torob. Foreign browser Origins are refused by default and allowlisted exactly with `TOROB_ALLOWED_ORIGINS`; curl, stdio and the hosted Worker are unchanged.
- **Upstream calls are bounded (#7, behnawwm).** `torobGet` stays on the configured origin (Torob, or the operator's relay), refuses redirects instead of following them, and caps response bodies at 6 MiB of decompressed stream - every payload measured is at least four times under it. A details URL carrying credentials or a non-default port is refused before any fetch.
- **Merchant text is sanitized (#8, behnawwm).** Control, bidi and zero-width tricks are stripped from every capped string while Persian ZWNJ survives, `buy_url` is accepted only on Torob's own HTTPS redirect path, and a shop id must be numeric before it is built into a shop URL.

### Changed

- CI runs on Node 22: wrangler 4.160 declares engines `>= 22.12`, and the suite should not drift from the runtime that deploys.
- The landing page, both READMEs, the live verify's tool list and the repo description count sixteen tools.

### Coverage

- `tests/shopping-list.test.mjs` (7 tests), `tests/mcpb.test.mjs` (12), plus the new loopback/Origin cases in `tests/local-server.test.mjs` and the redirect/body-cap cases in `tests/relay.test.mjs`.

## 0.5.11 - 2026-11-14

Two signals Torob already sends and this server dropped on the floor, and one window sized for a chart Torob no longer draws. Every shape below was read off a live response the same day; two candidates died in that check and are listed at the end so nobody re-proposes them blind.

### Added

- **`product_details` offers now carry `is_recommended`** - Torob's own «پیشنهادی» badge, the flag the site renders beside a seller it recommends. Measured live: present on all 23 seller rows of one product's details payload (false on every row of that one; the site shows it where Torob means it). It travels as sent - Torob's word, not this server's judgement - exactly like `is_adv` beside it.
- **`shop_profile` now carries `votes` (`{up, down}`)** - the votes shoppers left on the shop's Torob profile. Measured live: two plain numbers on the shop payload (`upvotes` / `downvotes`). A shop Torob sends no votes for carries `null`, not a zero - zero votes and no votes are different answers.

### Changed

- **`price_history` returns the whole chart by default, capped at 100 points** (was: 12, max 54). Two live measurements drove this. First, the chart's granularity varies per product and is denser near today - the newest 12 points of one chart covered about two weeks, which is not the stretch "is now a good time to buy?" needs. Second, the old cap of 54 cut real history off: one product's chart measured 69 points. The whole chart is fetched upstream either way and the window is sliced locally, so the wider default costs no extra request - only the ~kilobytes of a longer answer. `window.from/to` still says exactly what the returned points cover, and the note beside a truncated window now names the 100-point cap instead of telling a caller to raise a parameter already at its maximum.

### Dropped after measuring

- **`related_queries`** - the key exists on every search response measured, and was `null` on all four queries tried (2026-11-14). Nothing to surface; re-check if Torob starts filling it.
- **`discount_info` on search cards** - present on every row measured and an empty array on every one of them, across four queries. The struck-through price on offers already covers what it would say.

### Coverage

- `tests/tools.test.mjs`: an offer flagged `is_recommended: true` travels, and one without the flag reads `false`, not undefined.
- `tests/shops.test.mjs`: votes read through as `{up, down}`, and a shop with no votes carries nulls.

## 0.5.10 - 2026-11-14

A pass over the words the server says about itself, each one checked against the live API before it was rewritten - three claims had drifted from what Torob actually does, and one memory could quietly forget what it knew.

### Fixed

- **A row that carries only half of the name-and-URL pair no longer wipes the half already known.** Every id this server hands out travels with a details URL and the product name, and both are kept twice: in the isolate's own map and in the per-colo store. The store already kept what it knew - its write happens only for a present name and only carries a present URL - but the map overwrote without looking: the synthetic row a caller's `details_url` becomes has no name (so the name went null), and a search row with a broken link has no usable URL (so the URL went empty). Either loss costs a fresh upstream search the next time the id has to resolve. The map now merges, the same rule the store always followed. Measured in a test: a search row with a broken link after a good one, then `product_details` on the id, resolves as `remembered` with two searches instead of `name-search` with three.
- **The price bounds now say they are strict, because they are.** `min_price_toman` / `max_price_toman` compile to upstream's `price__gt` / `price__lt` - strictly above and strictly below - while both descriptions and the tool reference promised "at or above" / "at or below". The inclusive forms exist in name only: measured live on 2026-11-14, `price__gte=1000000` and `price__lte=5000000` on a search answered with the unfiltered count (1200 of 1200), so Torob drops both slugs silently and a product priced exactly at a bound really is left out. The words now say so instead of promising a boundary that does not exist.
- **The price chart is no longer described as monthly, because it is not.** Measured live on 2026-11-14: one product's chart carried 20 points across two months, with three of them in its last three days - denser near today, and a different density again on a second product. Every "monthly" has gone: the tool description and its `months` parameter now describe dated points that are denser near today, the `reading` sentence and the `window_note` count chart points, and `docs/`, `examples/`, the server instructions and the comments match. The parameter keeps its name - the tool-facing names are stable - and the answer's `window.from/to` is the honest account of what any window covers.

### Changed

- **`special_offers` says "at most half an hour old", which is what its cache does.** The description and the tool reference said "refreshed every ten minutes"; the cache behind it has been thirty minutes since the TTLs were set against the wall. The text now matches the number.
- **`find_best_value` passes its query into the delivery enrichment.** The details calls behind `include_delivery` can now fall back to the wording the user asked with, the same rung every other product call has - it changes nothing when the card's `details_url` is present, which it normally is, and gives the ladder a step it otherwise lacked.
- **The local `--http` transport drops a condition that could never fire.** The path is split from the query string before routing, so a `startsWith("/mcp?")` check on it was dead code.
- **`package-lock.json` resolves `fa-text-utils` over https, like `package.json` already did.** The lockfile still pinned the git+ssh URL, so a fresh clone without an SSH key could trip `npm ci` even though CI passed.

### Coverage

- `tests/tools.test.mjs`: a broken link on a later search row does not erase the URL an earlier one learned - the id resolves as `remembered` with no third search.

## 0.5.9 - 2026-10-12

The docs described the bot challenge as a rule - where a call comes from decides it, and a connection Torob does not score passes - and pointed at two ways out as if they were fixes. A measurement taken today says the rule is softer than that, so what a caller is told had to change before what the docs claim did.

### Changed

- **The challenge message now says that some addresses are blocked outright and that nothing here changes that.** Measured 2026-10-12 from a Hetzner datacenter address: one request came back `200` with 70 KB of results, the next one 40 seconds later came back `490` with the 274 KB challenge page, and a third sent after five idle minutes was still `490` - no burst behind it, no repeated call, nothing wrong with the request, the very request that had just been answered in full. The message a caller sees used to explain only where the challenge comes from and to offer two ways out; it now says plainly that the request is not at fault, that no header or setting here unblocks an address, and that changing the network (running the server elsewhere, or `TOROB_API_BASE`) is worth trying and is not a cure - only Torob decides. The same sentence is in `DEMO_NOTE`, which stopped blaming "a Cloudflare Worker being a datacenter client": some addresses are refused whatever runs on them.
- **`SECURITY.md`, `docs/architecture.md`, `docs/tools.md`, both READMEs, `wrangler.toml`, and the comments in `src/worker.ts`, `src/http.ts` and `src/config.ts` now carry both measurements** - 2026-10-09 (the address is judged, not the headers) and 2026-10-12 (an address can simply be refused) - and drop the phrasing that implied a non-scored connection would pass. The honest line everywhere is now: change where the calls come from, it may help, it does not guarantee anything.

### Coverage

- `tests/breaker.test.mjs`: the challenge message names an address being blocked outright, says nothing this server sends changes it, and ends on who decides.

## 0.5.8 - 2026-10-12

A pass over the whole server against itself: a race that could quietly drop the memory the design leans on, two guards that could be beaten by the very change they exist to catch, one caller that could file a product's page under another product's id, and the small print around `GET /mcp`.

### Fixed

- **Two overlapping tool calls can no longer drop each other's store writes.** What a call left behind was handed to whatever request context was stored in a module-level variable when the write happened - and an isolate serves requests concurrently, so a second call overwrote the first's, and the first call's writes went to a context that could already be gone. The promises are now queued and drained once, at the end of *their own* dispatch, into a context that is live at that moment. What it cost before: an extra upstream search to re-find a product name, or a wall marker another isolate never saw.
- **A filter shape change no longer fails the whole search.** The filter groups were read *after* the products were fetched, so an unreadable shape turned a good answer into an error for as long as the raw payload stayed cached (thirty minutes). The products survive, and the disagreement travels as `available_filters_note` beside an empty `available_filters` - the report is still loud, the answer is no longer thrown away.
- **The unreadable-shape tripwire now catches a rename, not only a bad field.** It fired only while the source arrays still existed; if upstream moves the groups onto a key this server does not read, `rows` was 0 and an empty list slipped through as "this search takes no filters" - the exact failure it exists to prevent. A search that came back with **products** and advertises no filter surface at all is now refused, since every live search measured carries at least the price group. An empty result set may legitimately carry nothing, and says nothing.
- **An unreadable filter surface is no longer remembered.** The per-query filter memory exists so a repeat call can validate before spending an upstream request; filing a surface this server could not read would have blessed an empty list for the next half hour, so the next caller with a filter was refused a list of accepted filters that was itself empty.
- **A province list that comes back empty is a failure, not an empty country.** The rows-exist check cannot see a rename - it re-reads the same `results` key, so a renamed container reads as "no rows" and the check never fires. Iran always has 31 provinces, so an empty answer is refused outright.
- **The location lists are read and checked inside the cached fetch.** Both were projected after the cache had stored the payload, so a payload this server could not read was the thing the day-long cache remembered. The check now runs where the fetcher runs: nothing that was rejected is ever filed.
- **A `details_url` that opens another product is never filed under the id it was asked for.** The id-only probe already compared the answer's id before storing it; a caller-supplied URL is the other caller that can be handed a different product, and the id inside the URL is only compared when the URL carries one. The answer still reaches the caller - the page really was opened - it just cannot be served later as the product it was not.
- **`HEAD /mcp` answers what `GET /mcp` would**, with the headers and no body, on both transports. A proxy or health check that probed with HEAD fell through to 404, which reads as "this is not an MCP endpoint" when it is one.
- **The local `--http` transport has a test at last.** The GET /mcp rule was ported to it in 0.5.7 and the HEAD rule in this release, and neither was exercised: nothing ever started `node dist/index.js --http` and asked it. A local run answering 200 + HTML would put the same reconnect loop on the user's own machine that burned the hosted plan. `PORT` is now read from the environment (3000 when it is not set), so the test binds a port that is actually free rather than hoping 3000 is.

### Changed

- Docs and comments that had drifted: `src/tools.ts` counted fourteen tools (there are fifteen), `wrangler.toml` said "no bindings" six lines above the Durable Object binding, and both READMEs said `GET /mcp` serves the connect page without saying that is now the browser's answer alone - every other client gets `405`.

### Coverage

- Twelve tests: the store-write queue reaching its own context (and nothing left stranded when two calls overlap), the filter shape change reported beside its products, the rename case, an empty result set saying nothing, an unreadable surface not being remembered, an empty province list refused, an unreadable location list not being cached, a `details_url` mismatch answered but not filed, `cached()`'s new accept predicate, `HEAD /mcp`, and the local `--http` transport answering the same rules as the Worker.
- Each new behavioural test was checked against the code *without* its fix: all of them fail, and pass again with it.

## 0.5.7 - 2026-10-12

The hosted copy was burning its Cloudflare plan every day, and none of it was tool calls.

### Fixed

- **`GET /mcp` stops feeding the daily budget.** That one path ran 232,748 requests on 2026-10-08 and 233,327 on 2026-10-10, against a free plan of 100,000 - so every worker on the account answered "error code: 1027". It was not crawlers. The Streamable HTTP transport says a server answers GET with `text/event-stream` or else 405, and answering 200 with HTML does not read as an error to a client: it reads as a stream that opened and immediately ended. The official TypeScript SDK then hands the HTML to an SSE parser that discards every line, and reschedules a reconnect with its attempt counter hard-coded to 0 - so `maxRetries: 2` never applies. One GET a second, for the life of the process; two or three open sessions account for the whole total. The same burn hit digikala-mcp in October with the same root cause; this is that fix, ported.
- **`GET /mcp` now answers 405** unless the client asked for `text/html`, which every known client treats as the expected answer (typescript-sdk: `return`, "This is an expected case that should not trigger an error"). The connect page still ships to a browser, with CORS and a cacheable header it did not have before. The Node transport (`--http`) answers the same way it did, by the same rule.
- **The connect page stopped inlining its four Doran weights as base64.** The Worker already served them from `/doran-*.woff2`, so the same bytes travelled twice: **283 KB -> 29 KB**. The generator source is `landing/torob-mcp-page.html`; `node scripts/gen-landing.mjs` rebuilds `src/landing.ts`.
- A cache header was never going to fix this. `*.workers.dev` has no zone, so there is no edge cache in front of the Worker, the Cache API runs inside it after the invocation is already counted, and even Workers Cache bills a hit as a standard request. Only Workers Static Assets are free, and a page this Worker builds is not one.
- Tests: the 405 for an SSE client and for a client with no Accept header, the connect page still reaching a browser under 60 KB with no embedded font, and the version the three places agree on.

## 0.5.6 - 2026-10-09

The hosted copy is a quick look rather than the thing to depend on, and it now says so exactly where a caller stops: in the message that stops them.

### Changed

- **Every stop on the hosted copy names it as the quick-test copy and points at the main version.** Both the 429 (this service's own twenty-a-minute limit, which answers with `retry-after`) and the wall message (`retry in about N minute(s)`) now end with a note: this is the hosted quick-test copy, rate limited and paused by Torob from time to time because a Cloudflare Worker is a datacenter client; for unrestricted use, run `npx -y github:mmdju/torob-mcp`, with the source link. A visitor who hits the wall on the public URL no longer has to guess whether the tools are broken - they are not.
- **The note is appended by the Worker entry point alone** (`setHostedDemo` in `src/http.ts`, called by `src/worker.ts`). A local run is the unrestricted version and never claims a limit it does not have, in either message.
- **README and README_FA lead with the two versions** instead of calling the hosted one "the free public service": the main version is the one on your machine, and the hosted copy is a demo, with the measurement behind that next to it.
- **The landing page's note line says the same**, in Persian and English, so a visitor knows what the hosted URL is before connecting a client.

### Fixed

- **The landing page's stats card still counted fourteen tools.** The number in the card was hard-coded, so the `product_guide` tool added in 0.5.4 was missing from the page while every other count in the repository said fifteen. Found by looking at the deployed page instead of at the source: the card renders `data-count="14">14` while `STATS_EN`/`STATS_FA` a few lines below already said fifteen.

### Coverage

- `tests/breaker.test.mjs`: the hosted copy's challenge message and the cooldown message behind it both carry the note and the source link, and a local run carries neither.

## 0.5.5 - 2026-10-09

A question turned into a measurement: what is Torob's challenge actually made on? Not the cookies, and not the headers - the connection the call comes from, and nothing a client sends changes that.

### Added

- **`TOROB_API_BASE`** - an optional relay for every upstream call. Torob's edge scores a client by where the call comes from: measured 2026-10-09, an ordinary connection answered five request shapes (this server's headers, a full Chrome header set, the site's own page cookies, and none at all) and twelve searches 1.5s apart, while a Cloudflare Worker drew HTTP 490 with a 274KB arCAPTCHA page on its third call of the minute - and a Worker's subrequests carry Cloudflare's own `Cf-Worker` header, which a header of the same name in the fetch options does not replace. A hosted copy therefore cannot stop being a datacenter client, and the honest cure is a relay on a connection Torob does not score that way. The base is used by every call **and by every `details_url` the server hands out** - a card's details URL is the one path a caller passes straight back, and leaving it on `api.torob.com` would hand the challenge back to the single call the relay was configured for. An absolute https URL is required (a plain-http relay would put every query, price and product id on the wire in the clear) and an unusable value stops the server with the reason rather than quietly falling back to Torob. The local server reads it from the environment, the hosted copy from the Worker's own variables, so a deployment can be pointed at a relay with no code change.

### Changed

- **The challenge message says what was measured, and what to do.** It no longer reads as a generic rate limit: a 490 is the edge scoring the connection, an ordinary connection is not scored that way, a 490 from Cloudflare's network is expected rather than a break, and the two ways out (run the server yourself, or set `TOROB_API_BASE`) are named in the answer the caller sees.
- **A claim that a Worker's egress is not challenged is gone** from `src/worker.ts`, `README.md`, `README_FA.md`, `SECURITY.md` and `docs/architecture.md`. It was measured as false on 2026-10-09: three calls in a minute from Cloudflare's network drew the 274KB challenge page, and the same calls from the machine beside it went through untouched in the same window. What the docs say now is the measurement, including that the Worker's own `Cf-Worker` header cannot be stripped from inside the Worker.

### Coverage

- `tests/relay.test.mjs`: the default base is Torob's own API, a relay takes every call, a `details_url` handed out earlier follows the relay, a URL on some other host is left alone, the switch is reversible, and a value that cannot be used is refused with the variable's name and does not half-apply.

## 0.5.4 - 2026-10-09

A pass over the whole server against the live site and API - not against fixtures - found one shape that spent a fifth of every search answer on the same list twice, a link that was an API redirect where a shop's page belonged, three fields Torob already sends that never reached the caller, and one thing the site shows that this server only mentioned: Torob's own product guide.

### Added

- **`product_guide`** reads Torob's write-up of one product - what the model is, its strengths and weaknesses, what buyers said and who it suits (`/v4/base-product/wiki/`, verified live: HTTP 200 with 9.2KB of HTML for a product the details payload only flagged `has_wiki: true`). The HTML is turned into headings and text - entities decoded, no markup handed out - and capped at 4000 characters by default, 8000 on request, with `text_length` and `truncated` saying what was left. Cached for six hours, because an article does not move like a price. A product Torob has no guide for comes back with no sections and says so, rather than inviting a summary of its own.
- The tool is named in the server's own instructions, counted on the landing page, and checked by `scripts/verify-live.mjs` like every other one.

### Fixed

- **Every filter group was sent twice.** Measured on a live "هدفون" search: 18 groups arrived across `filters1`, `filters2` and `attributes` where only 12 were unique - `brand`, `usage`, `type`, `bluetooth_version`, `shop_type` and `stock_status` each came twice, byte for byte. The projection now keeps one group per slug: `available_filters` fell from 4.5KB to 2.6KB on that search, about a fifth of a 21KB answer, and an agent no longer has to guess which copy means anything.
- **A seller's link was an API redirect.** `offer.url` carried `api.torob.com/v4/product-page/redirect/?...` with roughly 400 characters of tracking around a session id. It is now the shop's stable page on torob.com (`https://torob.com/shop/<shop_id>/`), and Torob's own click-through travels beside it as `buy_url`.
- **The in-person shops' grade was dropped.** Every one of the 84 rows on the product measured carried Torob's own grade (5, 4, 3) with a line under it, which is what the site shows beside the shop's name. `in_person_sellers[]` now carries `score` and `score_note`, and each offer carries Torob's own sentence about the seller as `shop_note`.
- **`location` was always null.** None of those 84 rows carried coordinates at all; they live behind the map endpoint, whose link the server already hands out as `in_person_map_url`. The field promised lat/lon and never delivered, so it is gone instead of staying a lie.
- **Availability was a guess where Torob had an answer.** A card still derives `available` from the price - the search row's `stock_status` is an empty string on every row measured - but the product page's own `availability` boolean now wins when it is sent, and a product Torob marks `is_accessible: false` is reported out of stock with `availability_note` saying why.
- **A renamed filter field would have read as "no filters".** Torob already sends `available_filters` beside the three lists this server reads - empty today. It is read as a fourth source now, and a search carrying groups this server cannot read raises an error instead of reporting an empty filter surface - the same rule the location endpoints already follow.
- **The local-server test's five-second budget.** It timed out under the suite's own load (nineteen files at once) while the same server answered `initialize` instantly by hand and passed three times out of three on its own. That is the flake that would have hidden a real break later, so the budget is fifteen seconds now, with the reason written next to it.
- **The live check's filter round-trip was asserting the one thing the tool promises not to do.** It took whichever `available_filters` group came first with values - on a phone search, `brand` - passed a value back through `filters` and expected `filters_applied` to name it. A brand travels in upstream's own `brand` parameter instead, because Torob filters on the brand's id and ignores its slug, so `filters_applied` deliberately never lists it (that behaviour has its own test in `tests/discovery.test.mjs`, from 2026-10-04). The check therefore failed on every run that reached it, and none had: the scheduled ones died at the handshake, and the rest stopped at the wall before this line. It now round-trips a group that really travels through `filters` (`storage=128` on a phone search) and checks the brand path for what it really promises - the group's id narrows the search, and a wording no brand matches is refused with the brands the search offers rather than sent upstream to be ignored. The `spec tables` check in the same script had the same kind of hole in the other direction: an empty array passed it, so a card whose specs had arrived empty read as a card with a spec table.
- **The hourly live check died on a limit it should have waited out.** Three scheduled runs in a row ended on `Error: HTTP 429` at the MCP handshake, which reads like a broken deployment for a service that was answering. That budget belongs to the caller's address - twenty `/mcp` calls a minute - and a GitHub runner's egress is shared with other jobs, so `scripts/verify-live.mjs` now waits out the window the response names (three attempts) instead of treating this service's own limit as a wrong answer.

### Coverage

- `tests/guide.test.mjs` is the new tool's own suite: headings become sections, entities become characters, no markup reaches the caller, the cap is a real cap, and a missing guide says it is missing rather than being written from scratch.

## 0.5.3 - 2026-10-04

Found by watching the gate answer the live service instead of by reading it: it kept saying "retry in about 5 minutes" when it was supposed to escalate.

### Fixed

- **The long stage could never be reached across processes.** The gate's two stages exist so that one probe per stage replaces one probe per isolate, and both halves of the state that makes that work were being lost:

  - The stored record's lifetime was tied to its own stage, so a first-stage record was gone seven minutes later - right around when the probe that needs its strike count arrives and reads nothing.
  - Even while the record survived, it was only adopted when it was *still blocking*. A stage that had lapsed was discarded the moment it mattered, so the process that reached the probe started from zero strikes and opened another first stage.

  Every challenge therefore counted as the first one and the short stage restarted forever - exactly the wasted probe the gate was built to stop. The record now outlives the longest stage by a margin, and a shared record is adopted for its **recency** rather than for whether it is currently blocking, so a lapsed stage still carries its strikes forward.

## 0.5.2 - 2026-10-04

Two findings from running the local server against Torob for real, instead of against stubs.

### Fixed

- **A Persian query with a نیم‌فاصله returned nothing.** Measured: `لپ‌تاپ ایسر` came back with 0 results while `لپ تاپ ایسر` came back with 1200, and Torob's own suggestion for the empty answer was the spaced form - which is what its index holds. The query went upstream byte for byte, so every compound Persian word typed the correct way failed on its first try and had to be retried with a wording the caller never used. The joiner (and the zero-width joiner) is now replaced with a space on the way out, for the product search and the autocomplete that suggests for it. It is one string, not an extra request, and a query without a joiner is byte-identical afterwards, so the two spellings now also share one cache entry. The answer still echoes the caller's own wording. The directory endpoints are deliberately untouched: a city name may well be stored joined there and a name search is an exact match, so guessing would risk breaking what works.
- **`browse_categories` ignored the `limit` it advertised.** Measured: `limit: 5` came back with 22 rows, because this endpoint does not honour `size` upstream and the tool returned whatever arrived. Every other list in the server slices to its limit; this one was the exception, and a limit nobody enforces is a promise the schema should not make. The cap is now applied to the answer, `count` describes what came back, and `has_more` still says whether it may have been more.

### Changed

- The `query` parameter on `search_products`, `find_best_value` and `torob_suggest` says what happens to a نیم‌فاصله, so an agent does not have to discover it by getting nothing back.

## 0.5.1 - 2026-10-04

### Fixed

- **A retry no longer holds every other call hostage.** The one-call-at-a-time slot that 0.5.0 introduced was released only when an attempt finished - and a retry waits before it starts the next one. A single upstream 5xx therefore kept the slot for its whole backoff, up to twelve seconds, during which no other tool on that isolate could reach Torob: one blip became a global stall. The slot now covers the fetch and nothing else. A caller backs off on its own time, and resolving the slot twice is a no-op, so the guarantee that a challenged burst costs exactly one request is unchanged.

## 0.5.0 - 2026-10-04

The service can now run on a machine of your own, and the bot wall stops costing a request every time something new hears about it.

### Added

- **A local server, installable in one line.** `npx -y github:mmdju/torob-mcp` starts the same fourteen tools over stdio - no endpoint, no rate limit of ours - and `bin/torob-mcp` launches it. A clone runs it with `node dist/index.js`. The package ships `dist/`, `bin/` and the docs and nothing else, and a git checkout builds itself through `prepare`, so the one-line install never meets a `dist/` that is not there yet.
- **What a run learns survives the run.** `src/store.ts` is a single interface with two backends: the per-colo Cache API on a Worker, and - on Node - a file written at `~/.torob-mcp/state.json` (`TOROB_MCP_HOME` moves it, `TOROB_MCP_STORE=off` turns it off). Writes go through synchronously, because a lost write here is either an extra search or a fresh request spent rediscovering a wall that has not lifted. This also fixed a quiet hole: the layer that remembers a product's name and details URL depended on the Cache API, which does not exist in Node, so the local server was blind to everything it had already found.
- **The wall gate is shared, not per-isolate.** The state lives in the store, so another isolate in the same colo - or the next run of the local server - reads it instead of spending a request to rediscover a wall that is still up. Two stages, because two measurements differ by more than an order of magnitude: five minutes for a first challenge, thirty once a repeat has said the short one was not enough, so the probe that discovers a long block is spent once per stage rather than once per isolate. A real answer reopens the gate, but only for a call that started after it shut, so a response already in flight cannot undo a fresh challenge.
- **One upstream call at a time, held to the end of its attempt.** A pacing gap alone let two fetches overlap whenever a response took longer than the gap; the slot is now held until the attempt finishes, which is what makes "a challenged burst costs exactly one request" true when an agent fires several calls at once.

### Changed

- **Cache lifetimes are set against the wall, not against freshness alone.** Measured 2026-10-04: after a long idle Torob answers one call and challenges the next, and a block takes about twenty-seven minutes to clear - so a search that expired after eight minutes held nothing through a block, and every question the user repeated became a fresh request for the second one to wall. Search goes 8 → 30 minutes, a product page 5 → 20, similar/offer/image/catalogue 30, the shop directory and trends 60. An answer can therefore be up to half an hour old, and both `attribution` and the server's own instructions now say exactly that instead of leaving freshness to be assumed.

### Fixed

- **`search_products` and `search_by_image` advertised `max 30` in their schemas while the code stopped at 24.** An agent reads the schema, so asking for 30 returned 24 with nothing saying so - the same quiet wrongness as a silent page clamp. `list_locations` also failed to say that provinces come back whole. A test now walks every tool and compares each advertised maximum against the clamp that enforces it.

### Coverage

- **The MCP protocol layer, which nothing else touched.** Every other test calls a tool's `run()` directly and skips `buildServer` entirely, so the unknown-tool message and the conversion of a thrown error into `isError` could have rotted without a failure. They now run over a real client and server pair, with `fetch` stubbed so no test can spend a request against Torob.
- **The page and limit caps at tool level**, next to the fixtures that already exist for each tool: a search past page 50, a catalogue or image past page 20, a page of categories full at the tool's maximum, a city list cut in half, and a search asked for 100 cards.

## 0.4.1 - 2026-10-04

Answers that were wrong, and promises the docs made that the code did not keep. Everything below is on the hosted service as of this release.

### Fixed

- **`brand` sends the brand id Torob filters on, not its slug.** Torob ignores a slug or display name and answers unfiltered, so a filtered search used to come back as a full list that read as the answer. `available_filters` and `brand_values` now carry the id as `value` with the slug beside it to recognise the brand by, and a name or slug from an earlier answer is mapped onto the id.
- **A different brand or city is a different search.** The response cache left both out of its key, so a repeat search with the same words and a different brand or city came back from the first search's cache.
- **`find_best_value` names the real cheapest, and stops contradicting itself.** With nothing under budget it also sent the search's "Nothing matched" note - two answers that disagree in one response - and it called the *first* row in relevance order "the cheapest in stock". It now reports the actual cheapest and only says "nothing matched" when the search really matched nothing.
- **A torob.com product URL opens `price_history` and `similar_products` too.** Both refused an id the moment there was no memory of it, while `product_details` opened the same id through its last-resort lookup. They share that path now, so the documented input ("a prk from a card, or a torob.com product URL") works on all of them.
- **A product's name is remembered even when its URL is not**, and the name now actually drives a search. That rung of the resolution ladder was unreachable - no query was ever issued from it - so `resolved_by: exact-id` and `name-search` could not be reported at all, and a URL that stopped parsing left the id with no way back.
- **A brand wording the search cannot map is refused with the brands it does offer.** A word Torob ignores was sent anyway and the narrowing silently did not happen. A brand passed inside `filters` is taken over by the `brand` argument instead of being echoed back as an applied filter.
- **The filter groups a brand-bearing search teaches are read back.** The memory was written with the brand in its key and read without it, so a brand search never warmed the path that validates filters before spending a request.
- **An id-only answer for another product is never remembered as this one.** The probe's payload was cached under the id it was probed with *before* the id in it was checked, so a mismatched answer could be served later through the `details_url` path.
- **A 404 is reported at once.** The 4xx fast-fail threw inside the retry's own `try`, so it was retried anyway - four round trips and twelve seconds for a product that does not exist.
- **Lists that cannot be read are errors, not empty answers.** Rows whose fields this server does not recognise used to be dropped one by one until the result was `[]`, which reads as "there are no cities".
- **The caller's `details_url` is used before this server's own memory**, and a URL naming a *different* product than the `prk` is refused instead of opened: the `prk` is what the question is about.

### Changed

- **`search_products` and `search_by_image` cap `limit` at 24.** Upstream returns 24-26 cards a page whatever size is asked, so 30 was a promise the page could not keep.
- **A clamped page says so on all four paged tools.** `find_shops`, `search_by_image` and the `shop_profile` catalogue stop at 20 pages and used to clamp silently; the note now names the real maximum.
- **Provinces come back whole.** The default limit was 30 and Iran has 31, so the last province was dropped while the answer reported 30. Cities keep the smaller default, and a cut city list carries `total`, `truncated` and a `note`.
- **Numbers typed in Persian or Arabic-Indic digits are read**: `limit: ۱۰` is 10 instead of silently falling back to the default.
- **`browse_categories` says a full page means "possibly more"** - upstream sends no total - and no longer tells a caller to raise a limit already at its maximum.

### Documentation and tooling

- **`scripts/verify-live.mjs` takes its gap in seconds in either position**, so the command the architecture doc shows (`node scripts/verify-live.mjs 5`) runs instead of being read as a host name.
- **CI runs the unit suite on every push** (`.github/workflows/test.yml`). The `fa-text-utils` dependency now resolves over https, so a fresh clone and a runner both need no SSH key.
- **`SECURITY.md` says what is actually stored and how arguments are actually checked**: it no longer claims "nothing is persisted" beside its own Durable Object, nor that every argument is validated against a closed schema.
- **README fixes**: the red badge no longer claims to mean "the deployment drifted", the dependency count, the rate-limit wording, and - in the Persian README - a mistranslated bullet and a missing link to `docs/card.d.ts`.
- **`examples/python.py` reports tool errors as sentences** (they are not JSON), explains a 429 with its `retry-after`, and passes the card's `details_url` to `product_details`.
- **`docs/card.d.ts` carries every field the tools emit**, including the truncation signals and the shapes of a partial compare row and a failed delivery lookup.

## 0.4.0 - 2026-10-01

Five tools a shopper asks for and the service could not answer: what this product used to cost, whether the shop behind an offer is any good, which shops sell it in person, what the picture the user sent is, and what people are searching right now. The rest of Torob's product page - spec tables, variant tabs, the full price window - now travels with the details call that already paid for it.

### Added

- **`price_history`** answers "is now a good time to buy?". It returns Torob's own price chart for one product: monthly points going back years, each series with Torob's label (the average price and the lowest price it has charted), the lowest and highest figure in the window, when Torob last changed this product's prices, and - with `include_changes` - the newest price moves across its shops. Measured on a live product: 54 monthly points from شهریور ۱۴۰۱, lowest 689,999 Toman against an average of 1,243,456.
- **`shop_profile`** is the "is this seller any good?" call: the shop's trust seal (enamad) level and validity, its score and percentile, how long it has been active, Torob's own notes about it - including any violation note, sent as Torob words it - plus city, address, website, payment and delivery options, support hours and logo. `shop_id` comes from any offer in `product_details`. With `include_products` it also lists that shop's own catalogue (measured: 412 products for one seller), cheapest first.
- **`find_shops`** searches Torob's shop directory rather than its products: by name, by city id, and narrowed to online or in-person sellers, each row carrying the id `shop_profile` needs. Deliberately separate from `search_products`: "موبایل" there means 11,124 businesses with that word in their name, not products.
- **`search_by_image`** takes a public image URL and returns the products Torob matches to it, as cards. Torob fetches the picture itself, so there is no upload here - and when it recognises the image as one specific product, `matched_product` names it. An empty result says so honestly: it is not proof the product does not exist.
- **`torob_trends`** returns the wordings Torob's shoppers are searching right now, each with one sample product carrying its `prk` and `details_url`. It is a separate surface from `special_offers`, which stays the merchandising feed.
- **`product_details` reports the shops that sell the product in person** (`in_person_sellers`, `in_person_count`, `in_person_map_url`): name, city, address, the shop's own price, whether it is open now, and how long ago that price last moved. It rides along in the same response the call already fetched, so it costs no extra upstream request - and because a shelf price can be months old (measured: "۸ ماه و ۹ روز پیش"), every row carries `last_price_change_date` instead of presenting itself as today's price.
- **`product_details` also reports what the product page shows**: the spec tables (`specs`, with Torob's group headers and its `title` group markers dropped), the variant tabs (`variants`), the category path, `price_range_toman` (Torob's own cheapest and dearest, before the seller list is sliced) and `purchase_options` - Torob's quick filters such as the guarantee and TorobPay offers, with the price each starts at and how many sellers are behind it.
- **`search_products` reports `price_bounds_toman`** - the price group's own floor and ceiling for the result set Torob answered with (measured: 47,985 to 444,480,000 on "هدفون") - and `brand_values`, the brand slugs `brand` accepts, but only when the search offers more brands than the preview group shows.
- **`list_locations` reports `popular_cities`** (تهران، مشهد، اصفهان، تبریز، شیراز) alongside the provinces, so a city id does not have to be guessed.
- **The hosted Worker answers at most 20 `/mcp` calls a minute per client IP.** A real conversation is about four - a whole sweep of the tools, one at a time with a pause between - so nobody talking to it notices; a script looking for an unmetered price API is turned away with HTTP 429, a `retry-after` header and a JSON-RPC error that says the limit belongs to this hosted copy. The limiter (`src/rate-limit.ts`) is imported by `src/worker.ts` alone: the server core has no such rule, so a self-hosted run stays unlimited.
- **The worker now serves a real site.** `GET /` is a Persian, RTL landing page (dark theme, QR hand-off, live status and version) and `GET /mcp` is the page a browser gets instead of a JSON error: the address to paste, the three steps, and a copy button. Both are generated from `landing/*.html` by `scripts/gen-landing.mjs`, so the page has one owner and the two transports cannot drift apart.
- The Doran text face ships inside the worker as `/doran-<weight>.woff2`, so the page looks the same on a machine with no Persian font installed.

## 0.3.0 - 2026-10-01

The filters, the seller list and the sorts, all brought in line with what Torob actually accepts - plus an id resolution path that survives a fresh Worker isolate and a cache that can no longer grow without bound.

### Added

- **`available_filters` now carries the values.** Each group ships the choices it accepts (`options`, each `{name, value}`), a `values_url` for the brand list, and `options_truncated` when the list is a preview. A `filters` value is checked against the search that really ran: a value the search does not offer is refused **with the ones it does**, because Torob ignores an unknown value and answers unfiltered.
- **Filter groups are remembered per query**, so a second call with the same words is validated before any upstream request; the fresh response stays the authority for everything else. A display name from the list (e.g. «۱ ترابایت») is mapped onto the value Torob takes (`1 tb`) when the group is known.
- **`sort` now uses Torob's own vocabulary.** `newest` sent a parameter Torob did not read; the real orderings are `popularity`, `price` (cheapest first), `expensive` (dearest first), `newest` (newest first) and `sellers` (most sellers).
- **The offer list carries what the shop stated**: `postage_text` / `postage_fee_toman`, `delivered_price_toman`, `guarantee`, `installment_providers`, `is_adv`, `last_price_change_date`, `has_public_torob_profile`, `shop_score_percentile`. `product_details` reports `cheapest_delivered_offer` and, when it differs, `cheapest_vs_delivered`.
- **`best_rated_offer` is now the highest score**, not the first scored offer in the cheapest-first list (measured: the old pick could put a 3.0 shop above a 5.0 one). Ties break on votes, then price.
- **`resolved_by` says how a product id was found**: `remembered`, `details-url`, `exact-id`, `name-search` or `id-only`, so a name match is never presented as the same id.
- **`compare_products` accepts `{prk, details_url}`** for each product, and the whole comparison shares one lookup budget, so a cold 5-way compare cannot turn into a dozen paced upstream calls. Anything it cannot open comes back as an error in its own row.
- **`find_best_value` gained `include_delivery`**: it reads the stated postage for the cheapest picks (up to 3) and reports the delivered price.
- Every search and `find_best_value` call reports `total_matches_note`: Torob's count moves between identical requests (measured: 1125 then 1200 seconds apart), so page with `has_next_page` instead of quoting it.
- `GET /mcp` answers with the landing page instead of a bare 404, and the page lists all nine tools.

### Fixed

- **The filter surface is no longer a hard-coded list.** The old snapshot could not keep up with Torob (30 groups on a typical query) and refused filters Torob genuinely applies (`storage=1 tb` narrows ~1200 results to 17).
- **A brand name is mapped onto Torob's brand slug** when the search showed the brand group. A display name like `apple` is not a slug and Torob ignores it; measured: `brand=apple` changed nothing while `brand=apple-اپل` narrowed the list.
- **The response cache has a byte budget** (12MB, 1000 entries) and evicts oldest-first; a single payload larger than the whole budget is not cached at all. One product's raw details payload measures ~1.4MB, and a count-only cap could hold gigabytes on a Worker isolate that gets 128MB.
- Every product card now carries the `details_url` it came from, and `product_details` / `similar_products` accept it back as `details_url`. A caller that keeps both opens the product with no server-side memory involved: the id resolves on a Worker isolate that never saw the search, and no name search is spent on it.
- Writes to the per-colo cache go through the request's `waitUntil`, so a product name and details URL learned from a search are not cut off when the Worker response finishes.
- The id-only details call no longer reports an empty response as a product. It falls through to the honest "search for it first" error, which names the way to recover.
- `torob_suggest` drops the autocomplete entries that carry a `business_profile_query` instead of a search term, and says in `note` that it did, so a shop link is never returned as a suggested query.

## 0.2.0 - 2026-09-24

Torob's search accepts a lot of filters, and a price-comparison source with no way to narrow a search is only half a tool. This release adds the rest of Torob's addressable surface, and fixes two failures where a perfectly good upstream response was reported as an empty one.

- **Search filters became real.** `min_price_toman` / `max_price_toman` are first-class parameters, and a `filters` object takes Torob's own slugs. Every search now returns **`available_filters`** - the filter groups that search actually accepts, with their slugs - so a caller can narrow down without a discovery call. An unknown slug is **refused with the real ones**: Torob ignores a slug it does not know and answers *unfiltered*, so a typo used to hand back a full list that read as a filtered answer. A reversed price window is refused for the same reason.
- **`similar_products`** - products Torob considers comparable to one you pass, for the "that one is too expensive, what else?" question.
- **`browse_categories`** - walks Torob's category tree one level at a time (start with id `1`), with each category's product count.
- **`list_locations`** - provinces, or a province's cities, as ids for the `city` filter.
- **`special_offers`** - the deals Torob is currently featuring. Merchandising, kept clearly separate from any product's seller list.
- **A product id now resolves across Worker isolates.** A Worker spreads requests over many isolates, so a product name learned by one was invisible to the next, and `product_details` / `similar_products` could fail for an id this server had just returned. Names are now shared through the per-colo Cache API, and the details URL the search row already carried is remembered directly.
- **Numeric ids are read correctly.** Torob sends province and city ids as *numbers*, and a string-only coercion silently dropped every row of a valid response - `list_locations` reported "no provinces exist" while upstream had 30. This was the most deceptive bug in the project: a wrong field name returns an empty list rather than an error, so it read as a real answer.
- **A bot challenge now opens a circuit breaker** for that isolate instead of being retried. The rest of a burst fails immediately with a "retry in N minutes" message and spends no upstream request, so the traffic that caused the challenge is not extended by the retries behind it. The upstream pacing gap is 1.5s, and the challenge message now says plainly that an immediate retry will not help.
- Fixed: `short()` overshot its length cap by two characters.

## 0.1.0 - 2026-09-24

First release.

- **Five tools** - `torob_suggest`, `search_products`, `product_details`, `compare_products`, `find_best_value`, plus the Cloudflare Worker itself: stateless Streamable HTTP at `POST /mcp`, CORS, `/health` and a landing page. A Node entry point runs stdio by default and `--http` for Streamable HTTP.
- **The seller list is the reason a Torob MCP exists**, so it is projected into a first-class `offers[]` array - cheapest available first, then by shop score, out-of-stock rows last - rather than flattened into a string. Each offer carries the shop, its city, its grade and vote count, the price, the struck-through price when discounted, free shipping, cash on delivery and same-day delivery.
- **`find_best_value`** ranks what is actually in stock under a Toman budget, and reports how many out-of-stock rows it excluded so an agent cannot quietly recommend something unavailable.
- **An empty search is not proof a product does not exist.** The response carries Torob's own suggestions for the wording, so a caller retries instead of telling the user it is unavailable.
- Read-only and keyless. The server never logs in, never solves bot challenges, and never contacts a shop.
