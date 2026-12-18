// Category tree and location lists.

import { TTL } from "../config.js";
import { cached } from "../cache.js";
import { torobGet, UpstreamError } from "../http.js";
import { num, short, str } from "../normalize.js";

export interface CategoryNode {
  id: string;
  title: string;
  slug: string | null;
  image: string | null;
  url: string | null;
  /** How many products Torob has under this category. */
  product_count: number;
  has_children: boolean;
  parent_id: string | null;
}

/**
 * Torob's category tree, one level at a time. There is no "list all
 * categories" endpoint - the tree is walked through this one, which is why a
 * parent id is required.
 */
export async function categoryChildren(id: string): Promise<{ parent: string; categories: CategoryNode[] }> {
  const parent = str(id).trim();
  if (!parent) throw new UpstreamError("browse_categories needs a category id. Use id '1' for the top level.", "usage");
  // Upstream ignores `size` on this endpoint, so cache by parent alone and let
  // the tool apply the caller's limit and decide has_more from the full list.
  const raw = (await cached(`cat:${parent}`, TTL.category, () =>
    torobGet<any>(`/v4/category/price-list-nested/?id=${encodeURIComponent(parent)}&page=0&size=30`)
  )) as { categories?: unknown; categories_count?: unknown };
  const list = Array.isArray(raw?.categories) ? raw.categories : [];
  const categories: CategoryNode[] = [];
  for (const c of list) {
    const cid = str(c?.id ?? c?.cat_id).trim();
    const title = short(c?.title ?? c?.name, 80);
    if (!cid || !title) continue;
    const count = num(c?.count, 0);
    categories.push({
      id: cid,
      title,
      slug: short(c?.slug, 120),
      image: short(c?.image, 300),
      url: str(c?.absolute_url).startsWith("/") ? `https://torob.com${str(c.absolute_url)}` : short(c?.absolute_url, 300),
      product_count: Math.max(0, Math.round(count)),
      has_children: count > 0,
      parent_id: parent,
    });
  }
  return { parent, categories };
}

export interface Province {
  id: string;
  name: string;
}

export interface City {
  id: string;
  name: string;
  province_id: string | null;
}

// Both location endpoints answer {count, next, previous, results:[{id, name}]}
// - verified live. The first attempt guessed `title` and silently returned an
// empty list.
function nameOf(row: any): string | null {
  return short(row?.name ?? row?.title, 80);
}

// Rows that all fail to parse are not an empty list.
function assertReadable(list: unknown[], raw: { results?: unknown }, what: string): void {
  const rows = Array.isArray(raw?.results) ? raw.results : [];
  if (list.length === 0 && rows.length > 0) {
    throw new UpstreamError(
      `Torob answered the ${what} endpoint with ${rows.length} row(s) this server could not read. ` +
        `The API shape may have changed, so this is reported instead of an empty list - "none found" ` +
        `would be a different answer.`,
      "http"
    );
  }
}

export async function provinces(): Promise<Province[]> {
  // Read and checked inside the cached fetch, on purpose: the cache stores
  // whatever the fetcher returns, so an unreadable payload must not be filed
  // under a day-long key.
  return cached("prov", TTL.locations, async () => {
    const raw = (await torobGet<any>("/v4/province/list/?size=200")) as { results?: unknown };
    const out: Province[] = [];
    for (const p of Array.isArray(raw?.results) ? raw.results : []) {
      const id = str(p?.id ?? p?.province_id).trim();
      const name = nameOf(p);
      if (id && name) out.push({ id, name });
    }
    assertReadable(out, raw, "province list");
    // The rows-exist check above cannot see a rename. Iran always has 31
    // provinces, so an empty list cannot be an answer.
    if (out.length === 0) {
      throw new UpstreamError(
        `Torob answered the province list with no provinces this server could read (it always has 31). ` +
          `The API shape may have changed, so this is reported instead of an empty list.`,
        "http"
      );
    }
    return out;
  });
}

export async function cities(provinceId?: string, search?: string): Promise<City[]> {
  const params = new URLSearchParams({ size: "200" });
  if (provinceId) params.set("province", provinceId);
  if (search) params.set("search", search);
  const key = `city:${provinceId ?? ""}:${search ?? ""}`;
  // Read inside the cached fetch for the same reason as the province list.
  // (An empty city list, unlike an empty province list, is a real answer - a
  // name that matches nothing - so only the unreadable case is refused here.)
  return cached(key, TTL.locations, async () => {
    const raw = (await torobGet<any>(`/v4/city/list/?${params.toString()}`)) as { results?: unknown };
    const out: City[] = [];
    for (const c of Array.isArray(raw?.results) ? raw.results : []) {
      const id = str(c?.id ?? c?.city_id).trim();
      const name = nameOf(c);
      if (!id || !name) continue;
      out.push({ id, name, province_id: str(c?.province_id ?? c?.province) || null });
    }
    assertReadable(out, raw, "city list");
    return out;
  });
}
