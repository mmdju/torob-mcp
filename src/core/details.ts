// Opening one product: id resolution, the details cache, the seller summary and
// the optional seller-list filters.

import { ATTRIBUTION, TTL } from "../config.js";
import { cached } from "../cache.js";
import { torobGet, upstreamBaseUrl, UpstreamError } from "../http.js";
import { foldKey, str } from "../normalize.js";
import { toCard, type ProductCard } from "./cards.js";
import { detailsUrlOf, idFrom, prkInUrl } from "./ids.js";
import { inPersonSellersOf, offersOf, summarizeOffers, type InPersonSeller, type Offer } from "./offers.js";
import {
  buyBoxOf,
  categoryPathOf,
  priceWindowOf,
  purchaseOptionsOf,
  specsOf,
  variantsOf,
  type BuyBox,
  type ProductVariant,
  type PurchaseOption,
  type SpecItem,
} from "./product-content.js";
import type { RawProduct } from "./raw.js";
import { searchRaw } from "./search.js";
import { cachePutRaw, cachedRawDetails, rememberDetailUrl, rememberedInfo } from "./state.js";

export interface ProductDetails extends ProductCard {
  offers: Offer[];
  offer_count: number;
  /** Spread between cheapest and dearest available offer, in Toman. */
  price_spread_toman: number | null;
  cheapest_offer: Offer | null;
  best_rated_offer: Offer | null;
  /** Cheapest offer once stated postage is added. */
  cheapest_delivered_offer: Offer | null;
  /** How this id was resolved: exact-id, name-search, details-url, remembered or id-only. */
  resolved_by: string;
  /** Torob's own cheapest and dearest price for this product, before slicing. */
  price_range_toman?: { min: number | null; max: number | null };
  /** How many shops sell this product in person (حضوری), before slicing. */
  in_person_count: number;
  in_person_sellers: InPersonSeller[];
  /** torob.com's own map of those shops, when Torob sent the link. */
  in_person_map_url?: string;
  /** Torob's own buy box at the top of the product page, when sent. */
  buy_box?: BuyBox;
  specs?: SpecItem[];
  specs_truncated?: true;
  specs_available?: number;
  variants?: ProductVariant[];
  category_path?: { id: string; title: string }[];
  purchase_options?: PurchaseOption[];
  is_authentic?: true;
  has_wiki?: true;
  /** Torob's own reason for reporting availability differently than the price. */
  availability_note?: string;
  attribution: string;
}

// Torob's own verdict on availability when it sends a boolean, and the
// price-derived guess otherwise.
function upstreamAvailabilityOf(raw: RawProduct): { available: boolean | null; note: string | null } {
  if (raw.is_accessible === false) {
    return {
      available: false,
      note:
        "Torob marks this product as not accessible (withdrawn or hidden), so it is reported as out of " +
        "stock whatever its price says.",
    };
  }
  if (typeof raw.availability === "boolean") {
    return raw.availability
      ? { available: true, note: null }
      : { available: false, note: "Torob reports this product as unavailable right now." };
  }
  return { available: null, note: null };
}

// The details URL is discovered through a search: Torob only hands out a
// ready-made `more_info_url` on a result row, and it carries the ids needed to
// open the product.
//
// `store: false` reads a cached payload but never writes one. It exists for the
// id-only probe, which is the one caller that may be answered by a *different*
// product.
async function detailsRaw(moreInfoUrl: string, prk: string, store = true): Promise<RawProduct> {
  if (!store) {
    const remembered = cachedRawDetails(prk);
    if (remembered) return remembered;
    return torobGet<RawProduct>(moreInfoUrl);
  }
  return cached(`d:${prk}`, TTL.product, () => torobGet<RawProduct>(moreInfoUrl), {
    accept: (raw) => {
      const answered = str(raw?.random_key).trim();
      return !answered || answered === prk;
    },
  });
}

// A name search can drift onto a similar product ("A57" vs "A37"), and almost
// is a wrong answer when the answer is a price. An exact id match is proof; a
// first row is accepted only when its folded name really is the remembered name.
interface FoundRow {
  row: RawProduct;
  matched_exact: boolean;
}

const NAME_TOKENS_RE = /[^\p{L}\p{N}]+/u;

function nameTokens(s: string): string[] {
  return foldKey(s)
    .split(NAME_TOKENS_RE)
    .filter((t) => t.length > 1);
}

function sameNameTokens(a: string[], b: string[]): boolean {
  if (a.length < 2 || b.length < 2) return false;
  const shared = a.filter((t) => b.includes(t)).length;
  const dice = (2 * shared) / (a.length + b.length);
  if (dice < 0.9) return false;
  const numeric = (ts: string[]) => ts.filter((t) => /\d/.test(t)).sort().join(",");
  return numeric(a) === numeric(b);
}

function nameMatches(knownName: string | null, row: RawProduct): boolean {
  const target = foldKey(knownName ?? "");
  if (!target) return false;
  const targetTokens = nameTokens(target);
  for (const candidate of [row.name1, row.name2]) {
    const folded = foldKey(candidate);
    if (!folded) continue;
    if (folded === target) return true;
    if (sameNameTokens(targetTokens, nameTokens(folded))) return true;
  }
  return false;
}

/** A shared cap on the extra upstream lookups one tool call may make. */
export interface LookupBudget {
  left: number;
}

function spend(budget: LookupBudget | undefined): boolean {
  if (!budget) return true;
  if (budget.left <= 0) return false;
  budget.left -= 1;
  return true;
}

async function rowForId(
  prk: string,
  knownName: string | null,
  budget: LookupBudget | undefined,
  ...queries: (string | null | undefined)[]
): Promise<FoundRow | null> {
  const attempts = [knownName, ...queries]
    .map((q) => str(q).trim())
    .filter((q, i, all) => q.length > 0 && all.indexOf(q) === i);
  for (const q of attempts) {
    if (!spend(budget)) return null;
    const raw = await searchRaw({ q, page: 1, sort: "popularity" });
    const rows = Array.isArray(raw.results) ? (raw.results as RawProduct[]) : [];
    const exact = rows.find((r) => str(r.random_key) === prk);
    if (exact) return { row: exact, matched_exact: true };
    const first = rows[0];
    if (first?.more_info_url && nameMatches(knownName, first)) return { row: first, matched_exact: false };
  }
  return null;
}

export interface ProductDetailsOptions {
  /** The `details_url` a card carried, handed back by the caller. */
  detailsUrl?: unknown;
  /** The words the caller searched with, as a last-resort way back to the row. */
  query?: unknown;
  /**
   * Internal: a shared cap on the extra upstream lookups a batch (compare) may
   * spend resolving ids. Omitted means no cap beyond the normal path.
   */
  lookupBudget?: LookupBudget;
}

interface ResolvedProduct {
  prk: string;
  url: string;
  card: ProductCard | null;
  /** How the id was resolved; surfaced so a fuzzy match is never invisible. */
  resolvedBy: string;
  /** Set only by the last-resort direct call, so it is not paid for twice. */
  raw?: RawProduct;
}

// The details URL for an id, built from the id alone. It is built on the same
// base the calls go out on (http.ts), so a deployment pointed at a relay hands
// out relay URLs.
function prkOnlyDetailsUrl(prk: string): string {
  return `${upstreamBaseUrl()}/v4/base-product/details/?prk=${encodeURIComponent(prk)}`;
}

// A product id is only half an address upstream: the details endpoint also wants
// the `search_id` of the row it was seen on, and that id exists nowhere else.
// Four sources can supply it, tried in this order.
async function detailsUrlForId(wanted: string, opts?: ProductDetailsOptions): Promise<ResolvedProduct> {
  const prk = idFrom(wanted);
  const budget = opts?.lookupBudget;

  // 1. The details_url the caller echoed back.
  const provided = detailsUrlOf(opts?.detailsUrl);
  if (provided) {
    const inUrl = prkInUrl(provided);
    if (!inUrl) {
      throw new UpstreamError(
        `The details_url passed carries no prk. Pass the prk and the details_url from the same search_products card.`,
        "usage"
      );
    }
    if (inUrl.toLowerCase() !== prk.toLowerCase()) {
      throw new UpstreamError(
        `The details_url passed belongs to a different product ('${inUrl}') than the id asked about ('${prk}'). ` +
          `Pass the prk and the details_url from the same search_products card, or leave the details_url out.`,
        "usage"
      );
    }
    rememberDetailUrl({ random_key: prk, more_info_url: provided } as RawProduct);
    return { prk, url: provided, card: null, resolvedBy: "details-url" };
  }

  // 2. Whatever this isolate, or another one in this colo, already learned.
  const known = await rememberedInfo(prk);
  if (known.url) return { prk, url: known.url, card: null, resolvedBy: "remembered" };

  // 3. The name the id was learned under, then the caller's own wording.
  const found = await rowForId(prk, known.name, budget, str(opts?.query));
  if (found?.row.more_info_url) {
    return {
      prk,
      url: str(found.row.more_info_url),
      card: toCard(found.row),
      resolvedBy: found.matched_exact ? "exact-id" : "name-search",
    };
  }

  // 4. Last resort: ask the details endpoint for the id alone.
  if (budget && budget.left <= 0) {
    throw new UpstreamError(
      `This call ran out of its shared lookup budget before it could open '${wanted}'. Open this product with ` +
        `product_details on its own - pass its details_url if you have one - or run search_products for it first.`,
      "usage"
    );
  }
  if (spend(budget)) {
    try {
      const raw = await detailsRaw(prkOnlyDetailsUrl(prk), prk, false);
      const answeredId = str(raw.random_key).trim();
      const card = toCard(raw);
      if (answeredId === prk || (!answeredId && card)) {
        cachePutRaw(prk, raw, TTL.product);
        return { prk, url: prkOnlyDetailsUrl(prk), card, raw, resolvedBy: "id-only" };
      }
    } catch (err) {
      // A bot challenge is not "this product does not exist": surface it as
      // itself instead of turning it into a search-first usage error.
      if (err instanceof UpstreamError && err.kind === "challenged") throw err;
      /* any other failure falls through to the honest error below */
    }
  }

  throw new UpstreamError(
    `No Torob product matched '${wanted}', and this server has no earlier record of it. Product ids expire ` +
      `and are not searchable on their own: call search_products with what the user asked for, then pass both ` +
      `the prk and the details_url from that fresh result.`,
    "usage"
  );
}

export async function productDetails(
  source: { more_info_url?: string; random_key?: string; prk?: string } | string,
  opts?: ProductDetailsOptions
): Promise<ProductDetails> {
  let resolved: ResolvedProduct;

  if (typeof source === "string") {
    const wanted = source.trim();
    if (!wanted) throw new UpstreamError("Empty product id.", "usage");
    resolved = await detailsUrlForId(wanted, opts);
  } else {
    const url = detailsUrlOf(source.more_info_url);
    if (!url) {
      throw new UpstreamError(
        "This product row carries no details URL. Re-run search_products and pass the fresh row.",
        "usage"
      );
    }
    const prk = str(source.random_key ?? source.prk).trim();
    rememberDetailUrl({ random_key: prk, more_info_url: url } as RawProduct);
    resolved = { prk, url, card: null, resolvedBy: "provided-row" };
  }

  const raw = resolved.raw ?? (await detailsRaw(resolved.url, resolved.prk));
  const offers = offersOf(raw);
  const base = resolved.card ?? toCard(raw);
  if (!base) {
    throw new UpstreamError("Torob returned a product page with no product in it.", "http");
  }
  const upstreamAvailability = upstreamAvailabilityOf(raw);
  const summary = summarizeOffers(offers);

  // Everything below rides along in the payload this function already fetched:
  // the in-person shop list, the spec tables, the variant tabs, the category
  // path, the full price window, Torob's quick purchase filters and its buy box.
  const inPerson = inPersonSellersOf(raw);
  const specs = specsOf(raw);
  const priceWindow = priceWindowOf(raw);
  const variants = variantsOf(raw);
  const categoryPath = categoryPathOf(raw);
  const purchaseOptions = purchaseOptionsOf(raw);
  const buyBox = buyBoxOf(raw);

  return {
    ...base,
    ...(upstreamAvailability.available === null ? {} : { available: upstreamAvailability.available }),
    ...(upstreamAvailability.note ? { availability_note: upstreamAvailability.note } : {}),
    offers,
    offer_count: offers.length,
    price_spread_toman: summary.price_spread_toman,
    cheapest_offer: summary.cheapest_offer,
    best_rated_offer: summary.best_rated_offer,
    cheapest_delivered_offer: summary.cheapest_delivered_offer,
    resolved_by: resolved.resolvedBy,
    ...(priceWindow ? { price_range_toman: priceWindow } : {}),
    in_person_count: inPerson.count,
    in_person_sellers: inPerson.sellers,
    ...(inPerson.map_url ? { in_person_map_url: inPerson.map_url } : {}),
    ...(buyBox ? { buy_box: buyBox } : {}),
    ...(specs.items.length
      ? { specs: specs.items, ...(specs.truncated ? { specs_truncated: true, specs_available: specs.available } : {}) }
      : {}),
    ...(variants.length ? { variants } : {}),
    ...(categoryPath.length ? { category_path: categoryPath } : {}),
    ...(purchaseOptions.length ? { purchase_options: purchaseOptions } : {}),
    ...(raw.is_authentic === true ? { is_authentic: true } : {}),
    ...(raw.has_wiki === true ? { has_wiki: true } : {}),
    attribution: ATTRIBUTION,
  };
}

/** Confirm that a product id is one Torob will answer for. */
export async function confirmedPrk(prkInput: string, opts?: ProductDetailsOptions): Promise<string> {
  const wanted = str(prkInput).trim();
  if (!wanted) throw new UpstreamError("Empty product id.", "usage");
  const resolved = await detailsUrlForId(wanted, opts);
  return resolved.prk;
}

/**
 * Products Torob considers comparable to this one. This is the "that one is
 * too expensive - what else?" call, and it needs the same id resolution as
 * product_details.
 */
export async function similarProducts(
  prkInput: string,
  limit: number,
  opts?: ProductDetailsOptions
): Promise<ProductCard[]> {
  const prk = await confirmedPrk(prkInput, opts);
  const raw = await cached(`sim:${prk}`, TTL.similar, () =>
    torobGet<{ results?: unknown }>(
      `/v4/base-product/similar-base-product/?prk=${encodeURIComponent(prk)}&limit=24&source=torob_search`
    )
  );
  const rows = Array.isArray(raw.results) ? (raw.results as RawProduct[]) : [];
  for (const row of rows) rememberDetailUrl(row);
  return rows.map(toCard).filter((c): c is ProductCard => c !== null).slice(0, limit);
}
