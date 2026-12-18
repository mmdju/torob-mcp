// Small content surfaces: autocomplete, trending searches, popular cities and
// Torob's featured-offers page.

import { TTL } from "../config.js";
import { cached } from "../cache.js";
import { torobGet } from "../http.js";
import { foldKey, searchTerm, short, str } from "../normalize.js";
import { toCard, type ProductCard } from "./cards.js";
import type { RawProduct } from "./raw.js";
import { rememberDetailUrl } from "./state.js";

// Types Torob sends that name a business listing rather than a wording for a
// product search (measured live: "phone" suggested phoneino.com and
// phonex1.ir with suggestion_type business_profile_query). They are dropped.
const NON_PRODUCT_SUGGESTION_TYPES = new Set(["business_profile_query"]);

export async function suggestTerms(q: string): Promise<{ query: string; suggestions: string[]; dropped: number }> {
  const raw = await cached(`sg:${foldKey(q)}`, TTL.suggest, () =>
    torobGet<unknown>(`/suggestion2/?q=${encodeURIComponent(searchTerm(q))}&source=next_desktop`)
  );
  const out: string[] = [];
  let dropped = 0;
  if (Array.isArray(raw)) {
    for (const s of raw) {
      const text = short((s as any)?.text, 80);
      if (!text) continue;
      if (NON_PRODUCT_SUGGESTION_TYPES.has(str((s as any)?.suggestion_type))) {
        dropped += 1;
        continue;
      }
      out.push(text);
    }
  }
  return { query: q, suggestions: [...new Set(out)].slice(0, 10), dropped };
}

/** One trending search, with a sample product when Torob sends one. */
export interface TrendItem {
  query: string;
  category_id: string | null;
  sample: ProductCard | null;
}

export function trendsOf(raw: unknown, limit: number): TrendItem[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: TrendItem[] = [];
  for (const row of list) {
    const query = short((row as any)?.query, 100);
    if (!query) continue;
    const sample = (row as any)?.partial_info ? toCard((row as any).partial_info) : null;
    out.push({ query, category_id: str((row as any)?.category_id).trim() || null, sample });
    if (out.length >= limit) break;
  }
  return out;
}

export async function trendingSearches(limit: number): Promise<TrendItem[]> {
  const bucket = Math.floor(Date.now() / TTL.trends);
  const raw = await cached(`tr:${bucket}`, TTL.trends, () => torobGet<unknown>(`/v4/search-trends/?t=${bucket}`));
  return trendsOf(raw, limit);
}

/** Project Torob's most-visited city list (the province id travels with it). */
export function popularCitiesOf(raw: unknown): { id: string; name: string; province_id: string | null }[] {
  const out: { id: string; name: string; province_id: string | null }[] = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    const id = str((row as any)?.id ?? (row as any)?.city_id).trim();
    const name = short((row as any)?.name ?? (row as any)?.title, 80);
    if (id && name) {
      out.push({ id, name, province_id: str((row as any)?.province_id ?? (row as any)?.province).trim() || null });
    }
  }
  return out;
}

/** The cities Torob's own users pick most, for a sensible default. */
export async function popularCities(): Promise<{ id: string; name: string; province_id: string | null }[]> {
  const raw = await cached("citypop", TTL.locations, () => torobGet<unknown>("/v4/city/most-visited/list/"));
  return popularCitiesOf(raw);
}

/**
 * One entry on Torob's featured-offers page. Product collections carry cards
 * (the `base_products` Torob sends beside the group), and banner tiles carry a
 * link and an image. Banners can point off torob.com (TorobPay); the
 * destination is reported as-is.
 */
export interface SpecialOfferEntry {
  title: string | null;
  description: string | null;
  image: string | null;
  url: string | null;
  products?: ProductCard[];
  products_total?: number;
}

export interface SpecialOffersResult {
  total_groups: number;
  groups: SpecialOfferEntry[];
}

function httpUrl(value: unknown): string | null {
  const text = str(value).trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

// A link a caller can open in a browser: http(s), never the internal
// api.torob.com JSON endpoints that the payload uses for its own fetches.
function browserUrl(value: unknown): string | null {
  const url = httpUrl(value);
  if (!url) return null;
  return new URL(url).hostname === "api.torob.com" ? null : url;
}

/**
 * Torob's featured-offers page. The upstream payload is a list of groups:
 * product collections (`base_products` cards beside one group item) and banner
 * tiles (several links, no products); the nearby-shops widget has neither a
 * link nor products and is skipped rather than handed out as empty data.
 */
export async function specialOffers(limit: number, productsPerGroup: number): Promise<SpecialOffersResult> {
  const raw = (await cached("so", TTL.offers, () => torobGet<any>("/v4/special-offers/?page=0"))) as {
    results?: unknown;
  };
  const source = Array.isArray(raw?.results) ? raw.results : [];
  const entries: SpecialOfferEntry[] = [];
  for (const group of source) {
    const data = Array.isArray((group as any)?.data) ? ((group as any).data as any[]) : [];
    const baseProducts = Array.isArray((group as any)?.base_products) ? ((group as any).base_products as RawProduct[]) : [];
    if (!data.length && !baseProducts.length) continue;
    if (baseProducts.length && data.length) {
      const meta = data[0];
      const cards: ProductCard[] = [];
      for (const row of baseProducts) {
        rememberDetailUrl(row);
        const card = toCard(row);
        if (card) cards.push(card);
        if (cards.length >= productsPerGroup) break;
      }
      entries.push({
        title: short(meta?.title ?? meta?.name1, 120),
        description: short(meta?.description, 240),
        image: httpUrl(meta?.desktop_image_url ?? meta?.image_url),
        url: browserUrl(meta?.more_info_url) ?? browserUrl(meta?.api_url),
        ...(cards.length ? { products: cards, products_total: baseProducts.length } : {}),
      });
      // Any extra data items in the same group are banner tiles.
      for (const item of data.slice(1)) {
        const url = browserUrl(item?.more_info_url) ?? browserUrl(item?.api_url);
        const title = short(item?.title ?? item?.name1 ?? item?.text, 120);
        if (!url) continue;
        entries.push({
          title,
          description: short(item?.description ?? item?.subtitle, 240),
          image: httpUrl(item?.desktop_image_url ?? item?.image_url),
          url,
        });
      }
      continue;
    }
    for (const item of data) {
      const url = browserUrl(item?.more_info_url) ?? browserUrl(item?.api_url);
      const title = short(item?.title ?? item?.name1 ?? item?.text, 120);
      if (!url) continue;
      entries.push({
        title,
        description: short(item?.description ?? item?.subtitle, 240),
        image: httpUrl(item?.desktop_image_url ?? item?.image_url),
        url,
      });
    }
  }
  return { total_groups: entries.length, groups: entries.slice(0, limit) };
}
