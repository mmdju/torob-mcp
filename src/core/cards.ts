// Product cards: the compact record every search, similar, image and catalogue
// response is built from.

import { availableFrom, formatToman, num, productUrl, short, str, tomanFromText } from "../normalize.js";
import { publicDetailsUrl } from "./ids.js";
import type { RawProduct } from "./raw.js";

export interface ProductCard {
  prk: string;
  name_fa: string | null;
  name_en: string | null;
  /** Cheapest available offer in Toman; null when out of stock. */
  price_toman: number | null;
  price_text: string | null;
  available: boolean;
  shop_name: string | null;
  image: string | null;
  image_count: number;
  badges: string[];
  url: string;
  /** Torob's ad flag for this row. */
  is_adv: boolean;
  /**
   * Torob's own details URL for this row. It carries the `search_id` the
   * details endpoint wants, so passing it back to product_details /
   * similar_products lets the server open the product without remembering
   * anything between requests.
   */
  details_url: string | null;
  /** Torob flags a card with a guide, variants, nearby shops or authenticity. */
  has_wiki?: true;
  has_variant?: true;
  has_nearby_shop?: true;
  is_authentic?: true;
}

export function badgesOf(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const b of raw) {
    const text = short((b as { text?: unknown } | null)?.text, 60);
    if (text) out.push(text);
  }
  return out.slice(0, 5);
}

// The one price that matters on a search card: the cheapest offer upstream.
// 0 means out of stock, which is not free and must not read as such.
export function priceOf(row: RawProduct): number | null {
  const n = num(row.price, 0);
  if (n > 0) return Math.round(n);
  // Some rows carry the number only in the Persian text.
  return tomanFromText(row.price_text);
}

// The search row carries `stock_status` (an empty string on every row measured
// on 2026-10-09) while the product page carries `availability` as a real
// boolean, so the boolean is what is trusted and the price stays as the fallback.
export function availabilityOf(row: RawProduct, price: number | null): boolean {
  return typeof row.availability === "boolean" ? row.availability : availableFrom(price);
}

export function toCard(row: RawProduct): ProductCard | null {
  const prk = str(row.random_key).trim();
  if (!prk) return null;
  const price = priceOf(row);
  return {
    prk,
    name_fa: short(row.name1),
    name_en: short(row.name2, 160),
    price_toman: price,
    price_text: short(row.price_text, 80) ?? (price !== null ? `${formatToman(price)} تومان` : null),
    available: availabilityOf(row, price),
    shop_name: short(row.shop_text, 80),
    image: short(row.image_url, 300),
    image_count: Math.max(0, Math.round(num(row.image_count, 0))),
    badges: badgesOf(row.badges),
    url: productUrl(row.web_client_absolute_url, prk) ?? `https://torob.com/p/${prk}/`,
    is_adv: row.is_adv === true,
    details_url: publicDetailsUrl(row.more_info_url),
    ...(row.has_wiki === true ? { has_wiki: true as const } : {}),
    ...(row.has_variant === true ? { has_variant: true as const } : {}),
    ...(row.has_nearby_shop === true ? { has_nearby_shop: true as const } : {}),
    ...(row.is_authentic === true ? { is_authentic: true as const } : {}),
  };
}
