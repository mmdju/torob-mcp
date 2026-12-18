// Search filter discovery and per-query filter memory. Torob ignores a slug or
// value it does not know and answers unfiltered, so the only safe source for
// what a search accepts is the search response itself.

import { UpstreamError } from "../http.js";
import { foldKey, short, str, toman } from "../normalize.js";
import type { RawSearch } from "./raw.js";
import { cacheGet, cacheSet, keepAlive } from "./state.js";

export interface FilterOption {
  /** The label the search UI shows. */
  name: string;
  /** The value to pass back in `filters` (or, for a brand, in `brand`). */
  value: string;
  /** A brand's readable slug, for recognising it; Torob filters on `value`. */
  slug?: string;
}

export interface FilterGroup {
  title: string;
  slug: string;
  type: string;
  /** How many values this group advertises. */
  values: number;
  /** The values to pass back in `filters`; absent when the group takes none. */
  options?: FilterOption[];
  /** True when `options` is a preview rather than the whole list. */
  options_truncated?: boolean;
  /** For a brand group, the endpoint that lists all its values. */
  values_url?: string;
}

// Groups whose items are a fixed set of choices ship their option list, so a
// caller can pass one back without a second call. Brand groups are a preview
// plus their own values endpoint (their full list is not inlined), and price
// groups are a range, not choices: they compile to price__gt / price__lt.
export const OPTION_PREVIEW = 10;
const OPTION_CAP = 60;

function optionValueOf(item: unknown): string {
  if (item && typeof item === "object" && "value" in (item as object)) return str((item as any).value);
  return str((item as any)?.slug);
}

// Torob filters a search on a brand's numeric id and ignores its slug, the same
// way it ignores an unknown brand (measured 2026-10-02 on routers, category
// 1248: brand=17418 returned 26 of 26 MikroTik rows, brand=mikrotik-میکروتیک
// came back unfiltered). Brand items arrive as {id, slug, name1, name2} with the
// slug already percent-encoded, so the slug is decoded once, here, and kept only
// to recognise the brand by.
export function canonicalSlug(slug: string): string {
  try {
    return decodeURIComponent(slug.trim());
  } catch {
    return slug.trim();
  }
}

function brandOf(item: unknown): { value: string; slug: string } {
  const slug = canonicalSlug(str((item as any)?.slug));
  return { value: str((item as any)?.id).trim() || slug, slug };
}

export function filterGroupsOf(raw: RawSearch): FilterGroup[] {
  const out = new Map<string, FilterGroup>();
  const brief = (g: any) => {
    const slug = str(g?.slug).trim();
    if (!slug) return null;
    const type = str(g?.type, "unknown");
    const items = Array.isArray(g?.items) ? g.items : [];
    const options: FilterOption[] = [];
    if (type !== "price") {
      for (const item of items) {
        const brand = type === "brand" ? brandOf(item) : null;
        const value = brand ? brand.value : optionValueOf(item);
        const name =
          short((item as any)?.name ?? (item as any)?.name1 ?? (item as any)?.title ?? (item as any)?.name2, 80) ?? value;
        if (name || value) options.push({ name, value, ...(brand?.slug ? { slug: brand.slug } : {}) });
        if (options.length >= OPTION_CAP) break;
      }
    }
    // A brand group's list is a preview (values_url has the rest), so it is
    // never treated as the complete set when a caller's value is checked.
    const truncated = type === "brand" ? true : items.length > options.length;
    return {
      title: str(g?.title, slug),
      slug,
      type,
      values: items.length,
      ...(options.length ? { options: type === "brand" ? options.slice(0, OPTION_PREVIEW) : options } : {}),
      ...(options.length && truncated ? { options_truncated: true } : {}),
      ...(str(g?.url) ? { values_url: str(g.url) } : {}),
    } satisfies FilterGroup;
  };
  // Every source this response carries the groups in. Torob sends the same
  // groups more than once (measured on a live search 2026-10-09: 18 groups
  // arrived across these lists and only 12 were unique). One group per slug
  // survives, so the caller is not handed the same list twice.
  const sources = [
    ...(raw.filters1 ?? []),
    ...(raw.filters2 ?? []),
    ...(raw.attributes ?? []),
    ...(raw.available_filters ?? []),
  ];
  let rows = 0;
  for (const group of sources) {
    if (!group || typeof group !== "object") continue;
    rows += 1;
    const b = brief(group);
    if (!b) continue;
    const kept = out.get(b.slug);
    if (!kept) {
      out.set(b.slug, b);
      continue;
    }
    out.set(b.slug, {
      ...kept,
      title: kept.title || b.title,
      type: kept.type === "unknown" ? b.type : kept.type,
      values: Math.max(kept.values, b.values),
      ...(b.options && !kept.options ? { options: b.options } : {}),
      ...((kept.options_truncated || b.options_truncated) && (kept.options || b.options)
        ? { options_truncated: true }
        : {}),
      ...(kept.values_url || b.values_url ? { values_url: kept.values_url ?? b.values_url } : {}),
    });
  }
  // Rows that exist and cannot be read are not "this search takes no filters".
  // The second half of the check catches a rename: a search with products and
  // no filter surface at all cannot be "this search takes no filters".
  const hadProducts = Array.isArray(raw.results) && raw.results.length > 0;
  if (out.size === 0 && (rows > 0 || hadProducts)) {
    const unreadable =
      rows > 0
        ? `${rows} filter group(s) this server could not read`
        : "no filter surface at all, though the search returned products";
    throw new UpstreamError(
      `Torob answered this search with ${unreadable}. The API shape may have changed, so this is reported ` +
        `instead of an empty filter list - "this search takes no filters" would be a different answer.`,
      "http"
    );
  }
  return [...out.values()];
}

// The filter keys a response says it accepts: each group's own slug, plus the
// price group's price__gt / price__lt. `q` is the query itself and `sort` has
// its own argument, so neither is a filter key.
export function filterKeyMap(groups: FilterGroup[]): Map<string, FilterGroup> {
  const map = new Map<string, FilterGroup>();
  for (const g of groups) {
    if (g.slug === "q") continue;
    if (g.type === "price") {
      map.set("price__gt", g);
      map.set("price__lt", g);
      continue;
    }
    map.set(g.slug, g);
  }
  return map;
}

// The price group's own bounds: items are [{value, slug: "price__gt"}, {value,
// slug: "price__lt"}], which is Torob telling the UI where its slider ends.
export function priceBoundsOf(raw: RawSearch): { min: number | null; max: number | null } | null {
  const groups = [...(raw.filters1 ?? []), ...(raw.filters2 ?? []), ...(raw.available_filters ?? [])];
  let min: number | null = null;
  let max: number | null = null;
  for (const group of groups) {
    if (!group || typeof group !== "object") continue;
    const items = Array.isArray((group as any).items) ? (group as any).items : [];
    for (const item of items) {
      const slug = str((item as any)?.slug).trim();
      const value = toman((item as any)?.value);
      if (value === null) continue;
      if (slug === "price__gt") min = value;
      if (slug === "price__lt") max = value;
    }
  }
  return min === null && max === null ? null : { min, max };
}

// The brand chips of a search: {id, slug, name1, name2}. This is the complete
// list the search offers, whereas the brand group inside available_filters is a
// preview whose full list lives behind values_url.
const BRAND_VALUE_CAP = 30;

export function brandValuesOf(raw: RawSearch): {
  values: { name: string; value: string; slug: string }[];
  truncated: boolean;
} {
  const groups = [
    ...(Array.isArray(raw.attributes) ? raw.attributes : []),
    ...(Array.isArray(raw.available_filters) ? raw.available_filters : []),
  ];
  const values: { name: string; value: string; slug: string }[] = [];
  let total = 0;
  for (const group of groups) {
    if (str((group as any)?.type).trim() !== "brand") continue;
    const items = Array.isArray((group as any)?.items) ? (group as any).items : [];
    for (const item of items) {
      const { value, slug } = brandOf(item);
      const name = short((item as any)?.name1 ?? (item as any)?.name2, 80);
      if (!value || !name) continue;
      total += 1;
      if (values.length < BRAND_VALUE_CAP) values.push({ name, value, slug });
    }
    break;
  }
  return { values, truncated: total > values.length };
}

// The filter groups a search taught us, remembered for the same query and the
// same narrowing (category/city/shop type). A later call in that exact context
// can be validated before spending an upstream request; any other context falls
// back to the fresh response, which is always the authority.
const filterGroupsMemory = new Map<string, FilterGroup[]>();
const FILTER_MEMORY_ENTRIES = 200;
const FILTER_MEMORY_PREFIX = "filters/";
const FILTER_MEMORY_TTL_SECONDS = 30 * 60;

// A short non-cryptographic hash (cyrb53 style) for the shared store key: the
// filter groups are cached for 30 minutes, but the query wording itself is not
// written to state.json or the per-colo cache. The in-process map still uses
// the plain key because it never leaves memory.
function filterStorageKey(key: string): string {
  let h1 = 0xdeadbeef ^ key.length;
  let h2 = 0x41c6ce57 ^ key.length;
  for (let i = 0; i < key.length; i += 1) {
    const ch = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

// The narrowing that changes which filter groups a search advertises. `brand`
// is deliberately not part of it: the reader knows the brand only as the caller
// worded it while the writer knows the id it sent, so a key built from the
// brand could never be read back.
export function filterMemoryKey(q: string, opts?: { category?: string; city?: string; shopType?: string }): string {
  return [foldKey(q), opts?.category ?? "", opts?.city ?? "", opts?.shopType ?? ""].join("|");
}

export function rememberFilterGroups(key: string, groups: FilterGroup[]): void {
  if (filterGroupsMemory.size >= FILTER_MEMORY_ENTRIES) {
    const oldest = filterGroupsMemory.keys().next();
    if (!oldest.done) filterGroupsMemory.delete(oldest.value);
  }
  filterGroupsMemory.set(key, groups);
  keepAlive(cacheSet(`${FILTER_MEMORY_PREFIX}${filterStorageKey(key)}`, groups, FILTER_MEMORY_TTL_SECONDS));
}

export async function rememberedFilterGroups(key: string): Promise<FilterGroup[] | null> {
  const local = filterGroupsMemory.get(key);
  if (local) return local;
  const shared = await cacheGet(`${FILTER_MEMORY_PREFIX}${filterStorageKey(key)}`);
  return Array.isArray(shared) ? (shared as FilterGroup[]) : null;
}
