// Shops: the profile page, a shop's catalogue, and the shop directory.

import { TTL } from "../config.js";
import { cached } from "../cache.js";
import { torobGet, UpstreamError } from "../http.js";
import { num, short, str, toman } from "../normalize.js";
import { toCard, type ProductCard } from "./cards.js";
import type { RawProduct } from "./raw.js";
import { rememberDetailUrl } from "./state.js";

export interface ShopProfile {
  shop_id: string;
  name: string | null;
  shop_type: string | null;
  city: string | null;
  province: string | null;
  address: string | null;
  website: string | null;
  logo: string | null;
  is_marketplace: boolean;
  /** Torob's own word for the shop's state, e.g. "فعال". */
  status: string | null;
  active_since: string | null;
  active_time: string | null;
  last_updated: string | null;
  score: number | null;
  score_percentile: number | null;
  /** Up/down votes shoppers left on the shop's Torob profile; null when absent. */
  votes: { up: number | null; down: number | null };
  /** Torob's own sentences about this shop, including any violation note. */
  score_notes: string[];
  trust_seal: { level: string | null; valid_until: string | null; notes: string[] };
  support: { schedule: string | null; badges: string[] } | null;
  payment: string[];
  delivery: string[];
  about: { title: string; text: string; link: string | null }[];
  guarantee: string | null;
  url: string;
}

function stringsOf(raw: unknown, cap = 5, n = 200): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const text = typeof item === "string" ? short(item, n) : short((item as any)?.title ?? (item as any)?.text, n);
    if (text) out.push(text);
    if (out.length >= cap) break;
  }
  return out;
}

/** A Torob shop page's own data, projected. */
export function shopProfileOf(raw: unknown, shopId: string): ShopProfile {
  const j = (raw ?? {}) as any;
  const domain = str(j.domain).trim();
  const redirect = str(j.website_redirect_url).trim();
  const website = /^https?:\/\//.test(redirect)
    ? redirect
    : /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)
      ? `https://${domain}`
      : null;
  const licenses = Array.isArray(j.licenses) ? (j.licenses as any[]) : [];
  const sealNotes: string[] = [];
  for (const license of licenses) {
    for (const part of [license?.title, license?.description_1, license?.description_2]) {
      const text = short(part, 160);
      if (text) sealNotes.push(text);
    }
  }
  const support = j.customer_support_info ?? null;
  return {
    shop_id: str(j.id, shopId),
    name: short(j.name, 100),
    shop_type: short(j.shop_type, 20),
    city: short(j.city, 60),
    province: short(j.province, 60),
    address: short(j.address, 300),
    website,
    logo: short(j.logo_512 ?? j.shop_logo, 300),
    is_marketplace: j.is_marketplace === true,
    status: short(j.block_description, 60),
    active_since: short(j.date_added, 60),
    active_time: short(j.active_time, 60),
    last_updated: short(j.last_updated, 80),
    score: num(j.shop_score, 0) > 0 ? Math.round(num(j.shop_score, 0) * 10) / 10 : null,
    score_percentile: Number.isFinite(num(j.score_percentile, NaN)) ? Math.round(num(j.score_percentile, 0)) : null,
    votes: {
      up: num(j.upvotes, -1) >= 0 ? Math.round(num(j.upvotes, 0)) : null,
      down: num(j.downvotes, -1) >= 0 ? Math.round(num(j.downvotes, 0)) : null,
    },
    score_notes: stringsOf(j.score_info, 5, 200),
    trust_seal: {
      level: short(j.enamad_level, 60),
      valid_until: short(j.enamad_expire_date, 80),
      notes: sealNotes.slice(0, 4),
    },
    support: support
      ? { schedule: short(support.schedule, 120), badges: stringsOf(support.badges, 5, 80) }
      : null,
    payment: stringsOf(j.payment_info?.items, 5, 240),
    delivery: stringsOf(j.delivery_info?.items, 5, 240),
    about: (Array.isArray(j.additional_infos) ? j.additional_infos : [])
      .slice(0, 4)
      .map((info: any) => ({
        title: short(info?.title, 80) ?? "",
        text: short(info?.text, 320) ?? "",
        link: short(info?.link, 300),
      }))
      .filter((info: any) => info.title || info.text),
    guarantee: short(j.guarantee_info?.status, 20),
    url: `https://torob.com/shop/${str(j.id, shopId)}/`,
  };
}

/** A row of Torob's shop directory (its own search over shops). */
export interface ShopSummary {
  id: string;
  name: string;
  city: string | null;
  shop_type: string | null;
  is_marketplace: boolean;
  logo: string | null;
  url: string;
  /** Torob's guarantee status for this shop ("enabled" / "disabled"), when sent. */
  guarantee: string | null;
  /** Whether Torob marks the shop as accepting TorobPay credit. */
  accepts_torobpay: boolean | null;
}

export function shopsOf(raw: unknown, limit: number): { count: number; shops: ShopSummary[] } {
  const results = Array.isArray((raw as any)?.results) ? ((raw as any).results as any[]) : [];
  const shops: ShopSummary[] = [];
  for (const row of results) {
    const id = str(row?.id).trim();
    const name = short(row?.name, 120);
    if (!id || !name) continue;
    const guarantee = short(row?.guarantee_info?.status, 20);
    const torobpay = typeof row?.has_active_torobpay === "boolean" ? row.has_active_torobpay : null;
    shops.push({
      id,
      name,
      city: short(row?.city, 60),
      shop_type: short(row?.shop_type, 20),
      is_marketplace: row?.is_marketplace === true,
      logo: short(row?.shop_logo, 300),
      url: `https://torob.com/shop/${id}/`,
      guarantee,
      accepts_torobpay: torobpay,
    });
    if (shops.length >= limit) break;
  }
  return { count: Math.max(0, Math.round(num((raw as any)?.count, shops.length))), shops };
}

// Shop ids are numeric upstream. Checking the shape here means a mistyped id
// gets a sentence about ids instead of a 404 from Torob.
function shopIdOf(v: unknown): string {
  const id = str(v).trim();
  if (!/^\d{1,12}$/.test(id)) {
    throw new UpstreamError(
      `'${id}' is not a Torob shop id. A shop id is the numeric shop_id on a product_details offer, ` +
        `or an id from find_shops.`,
      "usage"
    );
  }
  return id;
}

/** One shop's Torob profile page, projected. */
export async function shopProfile(shopIdInput: unknown): Promise<ShopProfile> {
  const id = shopIdOf(shopIdInput);
  const raw = await cached(`sh:${id}`, TTL.shop, () =>
    torobGet<unknown>(`/v4/internet-shop/details/?id=${encodeURIComponent(id)}`)
  );
  return shopProfileOf(raw, id);
}

export interface ShopCatalog {
  shop_id: string;
  /** How many products this shop has listed on Torob. */
  count: number;
  min_price_toman: number | null;
  max_price_toman: number | null;
  page: number;
  /** How many cards this upstream page held, before our own `limit`. */
  page_count: number;
  has_next_page: boolean;
  products: ProductCard[];
}

/** A shop's own catalogue, as search-style cards. */
export async function shopProducts(shopIdInput: unknown, page: number, limit: number): Promise<ShopCatalog> {
  const id = shopIdOf(shopIdInput);
  const raw = (await cached(`spl:${id}:${page}`, TTL.shopProducts, () =>
    torobGet<unknown>(`/v4/internet-shop/base-product/list/?shop_id=${encodeURIComponent(id)}&page=${Math.max(0, page - 1)}`)
  )) as any;
  const rows = Array.isArray(raw?.results) ? (raw.results as RawProduct[]) : [];
  // The same rule as a search: every card we hand out stays resolvable.
  for (const row of rows) rememberDetailUrl(row);
  return {
    shop_id: id,
    count: Math.max(0, Math.round(num(raw?.count, rows.length))),
    min_price_toman: toman(raw?.min_price),
    max_price_toman: toman(raw?.max_price),
    page,
    page_count: rows.length,
    has_next_page: typeof raw?.next === "string" && raw.next.length > 0,
    products: rows.map(toCard).filter((c): c is ProductCard => c !== null).slice(0, limit),
  };
}

export interface ShopSearchResult {
  count: number;
  page: number;
  has_next_page: boolean;
  shops: ShopSummary[];
}

/**
 * Torob's shop directory: a search over SHOPS, not products. Kept apart from
 * search_products on purpose - "موبایل" here means businesses with that word in
 * their name, not products.
 */
export async function findShops(opts: {
  q?: string;
  city?: string;
  shopType?: string;
  page: number;
  limit: number;
}): Promise<ShopSearchResult> {
  const params = new URLSearchParams({
    page: String(Math.max(0, opts.page - 1)),
    size: "24",
    shop_type: opts.shopType ?? "all",
    show_blocks: "true",
    has_payment: "false",
  });
  if (opts.q) params.set("q", opts.q);
  if (opts.city) params.set("city", opts.city);
  const raw = (await cached(`shs:${params.toString()}`, TTL.shops, () =>
    torobGet<unknown>(`/v4/internet-shop/list/?${params.toString()}`)
  )) as { count?: unknown; next?: unknown };
  const { count, shops } = shopsOf(raw, opts.limit);
  return {
    count,
    page: opts.page,
    has_next_page: typeof raw?.next === "string" && raw.next.length > 0,
    shops,
  };
}
