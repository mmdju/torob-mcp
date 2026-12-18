// Product search: the upstream payload, its cache key and its compact
// projection (cards, price window, filter surface, brand list).

import { ATTRIBUTION, SOURCE, SORT_PARAMS, TTL, type Sort } from "../config.js";
import { cached } from "../cache.js";
import { torobGet, UpstreamError } from "../http.js";
import { foldKey, num, searchTerm, short, str, toman } from "../normalize.js";
import { toCard, type ProductCard } from "./cards.js";
import {
  brandValuesOf,
  filterGroupsOf,
  filterMemoryKey,
  priceBoundsOf,
  rememberFilterGroups,
  type FilterGroup,
} from "./filters.js";
import type { RawProduct, RawSearch } from "./raw.js";
import { rememberDetailUrl } from "./state.js";

function searchKey(
  q: string,
  page: number,
  sort: string,
  category: string,
  shopType: string,
  filters: string,
  brand: string,
  city: string
): string {
  // Folded so two spellings of one query share one cache entry and one upstream
  // call ("آيفون" / "آیفون"). Every input that changes the upstream URL belongs
  // in the key: brand and city used to be left out.
  return `s:${foldKey(q)}|${page}|${sort}|${category}|${shopType}|${filters}|${brand}|${city}`;
}

function stableFilters(filters: Record<string, string> | undefined): string {
  if (!filters) return "{}";
  const entries = Object.entries(filters).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(Object.fromEntries(entries));
}

export interface SearchOptions {
  q: string;
  page: number; // 1-based here, 0-based upstream
  sort: string;
  category?: string;
  brand?: string;
  city?: string;
  shopType?: string;
  /** Upstream filter params, already validated by the tool layer. */
  filters?: Record<string, string>;
}

export interface SearchResult {
  products: ProductCard[];
  total: number;
  page: number;
  page_count: number;
  has_next_page: boolean;
  next_url: string | null;
  min_price_toman: number | null;
  max_price_toman: number | null;
  /**
   * The price group's own bounds for this result set (Torob sends the real
   * minimum and maximum as a filter). It is the range of the result set, not
   * of this page.
   */
  price_bounds_toman: { min: number | null; max: number | null } | null;
  /**
   * Every brand this search offers, with the value (the brand id) a `brand`
   * filter needs and the slug to recognise it by.
   */
  brand_values: { name: string; value: string; slug: string }[];
  brand_values_truncated?: true;
  /** Categories Torob suggested for this wording, so an agent can narrow down. */
  suggested_categories: { id: string; title: string }[];
  /** Every filter group this search accepts, with its slug. */
  available_filters: FilterGroup[];
  /**
   * Set when the groups above could not be read. The products are still a
   * complete answer - only the narrowing surface is missing.
   */
  available_filters_note?: string;
  spellcheck: { corrected: string | null; original: string } | null;
  attribution: string;
}

function categoriesOf(raw: unknown): { id: string; title: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { id: string; title: string }[] = [];
  for (const c of raw) {
    const id = str((c as any)?.id ?? (c as any)?.category_id).trim();
    const title = short((c as any)?.title ?? (c as any)?.name, 80);
    if (id && title) out.push({ id, title });
  }
  return out.slice(0, 8);
}

// The upstream payload, cached. Kept separate from the projection so the
// details path can reuse a search it already paid for instead of asking again.
export async function searchRaw(opts: SearchOptions): Promise<RawSearch> {
  const filters = opts.filters ?? {};
  // The one place every search goes through - the tool's own query and the
  // name-search rung alike - so the joined form is what is both keyed and sent.
  const q = searchTerm(opts.q);
  const key = searchKey(
    q,
    opts.page,
    opts.sort,
    opts.category ?? "",
    opts.shopType ?? "",
    stableFilters(filters),
    opts.brand ?? "",
    opts.city ?? ""
  );
  return cached(key, TTL.search, () => {
    const params = new URLSearchParams({
      q,
      // Torob pages upstream are 0-based; this server takes 1-based pages.
      page: String(Math.max(0, opts.page - 1)),
      size: "24",
      // Upstream's own sort vocabulary; the tool-facing names are stable.
      sort: SORT_PARAMS[opts.sort as Sort] ?? "",
    });
    if (opts.category) params.set("category", opts.category);
    if (opts.brand) params.set("brand", opts.brand);
    if (opts.city) params.set("city", opts.city);
    // Validated slugs, passed through as upstream expects them.
    for (const [k, v] of Object.entries(filters)) params.set(k, v);
    if (opts.shopType) params.set("shop_type", opts.shopType);
    return torobGet<RawSearch>(`/v4/base-product/search/?${params.toString()}`);
  });
}

function projectSearch(raw: RawSearch, opts: SearchOptions): SearchResult {
  const rows = Array.isArray(raw.results) ? (raw.results as RawProduct[]) : [];
  const products = rows.map(toCard).filter((c): c is ProductCard => c !== null);
  // Every row we hand out becomes resolvable by its id alone.
  for (const row of rows) rememberDetailUrl(row);
  const total = Math.max(0, Math.round(num(raw.count, 0)));
  const spell = raw.spellcheck as { corrected_query?: unknown; initial_query?: unknown } | undefined;
  const brands = brandValuesOf(raw);
  // The filter surface is a report about one part of the payload, so a change
  // upstream must not take the products down with it.
  let availableFilters: FilterGroup[] = [];
  let availableFiltersNote: string | null = null;
  try {
    availableFilters = filterGroupsOf(raw);
  } catch (err) {
    availableFiltersNote = err instanceof Error ? err.message : String(err);
  }

  return {
    products,
    total,
    page: opts.page,
    // Upstream returns 24-26 rows regardless of size, so the real per-page
    // count is what we actually got, not what we asked for.
    page_count: rows.length,
    has_next_page: typeof raw.next === "string" && raw.next.length > 0,
    next_url: typeof raw.next === "string" ? raw.next : null,
    min_price_toman: toman(raw.min_price),
    max_price_toman: toman(raw.max_price),
    price_bounds_toman: priceBoundsOf(raw),
    brand_values: brands.values,
    ...(brands.truncated ? { brand_values_truncated: true as const } : {}),
    suggested_categories: categoriesOf(raw.categories),
    available_filters: availableFilters,
    ...(availableFiltersNote ? { available_filters_note: availableFiltersNote } : {}),
    spellcheck: spell
      ? {
          corrected: str(spell.corrected_query).trim() || null,
          original: str(spell.initial_query, opts.q),
        }
      : null,
    attribution: ATTRIBUTION,
  };
}

export async function searchProducts(opts: SearchOptions): Promise<SearchResult> {
  const raw = await searchRaw(opts);
  const result = projectSearch(raw, opts);
  // Only a surface that was actually read teaches the next call.
  if (result.available_filters.length) {
    rememberFilterGroups(
      filterMemoryKey(opts.q, { category: opts.category, city: opts.city, shopType: opts.shopType }),
      result.available_filters
    );
  }
  return result;
}

// Torob's image search takes a URL, not a file: the page's own upload path is
// for pictures a browser picked, while this endpoint is what the result page
// asks with. A card the agent already has an image URL for is therefore enough.
export interface ImageSearchResult {
  page: number;
  page_count: number;
  has_next_page: boolean;
  /** Torob's echo of the image it looked at. */
  uploaded_image_url: string | null;
  /** Set when Torob recognised the image as one specific product. */
  matched_product: ProductCard | null;
  /** What Torob says it saw in the picture, when it says anything. */
  detected_objects: string[];
  products: ProductCard[];
}

function detectedObjectsOf(raw: any): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    const text = short(v, 60);
    if (text && !out.includes(text)) out.push(text);
  };
  const sorted = raw?.detected_objects?.sorted;
  if (Array.isArray(sorted)) {
    for (const item of sorted) {
      if (typeof item === "string") push(item);
      else push(item?.name ?? item?.label ?? item?.title ?? item?.text ?? item?.class_name);
    }
  }
  if (typeof raw?.detected_objects?.initial === "string") push(raw.detected_objects.initial);
  return out.slice(0, 8);
}

export async function searchByImage(imageUrl: string, page: number, limit: number): Promise<ImageSearchResult> {
  const wanted = imageUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(wanted);
  } catch {
    throw new UpstreamError(
      `search_by_image needs an http(s) image URL - '${wanted}' is not a URL. Torob fetches the image itself, ` +
        `so the link has to be reachable from the internet.`,
      "usage"
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UpstreamError(
      `search_by_image only accepts http(s) image URLs; '${parsed.protocol}' is not one.`,
      "usage"
    );
  }
  const params = new URLSearchParams({ image_url: parsed.toString(), page: String(Math.max(0, page - 1)), size: "24", source: SOURCE });
  const raw = (await cached(`img:${page}:${parsed.toString()}`, TTL.image, () =>
    torobGet<unknown>(`/v4/base-product/search-by-image/?${params.toString()}`)
  )) as any;
  const rows = Array.isArray(raw?.results) ? (raw.results as RawProduct[]) : [];
  for (const row of rows) rememberDetailUrl(row);
  return {
    page,
    page_count: rows.length,
    has_next_page: typeof raw?.next === "string" && raw.next.length > 0,
    uploaded_image_url: short(raw?.uploaded_image_url, 300),
    matched_product: raw?.searched_product_info ? toCard(raw.searched_product_info) : null,
    detected_objects: detectedObjectsOf(raw),
    products: rows.map(toCard).filter((c): c is ProductCard => c !== null).slice(0, limit),
  };
}
