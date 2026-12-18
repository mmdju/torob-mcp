// Everything the product page carries besides the seller list: spec tables,
// variant tabs, category path, purchase options, the price window and Torob's
// new buy box.

import { num, short, str, toman, tomanFromText, torobBuyUrl } from "../normalize.js";
import { toCard, type ProductCard } from "./cards.js";
import type { RawProduct } from "./raw.js";

export interface SpecItem {
  group: string | null;
  key: string;
  value: string;
}

// Torob marks a table section by sending the literal string "title" as the
// value of the row that names it (measured: {بدنه: "title", وزن: "۱۶۰ گرم",
// پلتفرم: "title"}). Keeping those would hand an agent a spec whose value is
// the word "title", so they are dropped - but only that exact marker, never a
// real value that happens to be short.
const SPEC_GROUP_MARKER = "title";
const SPEC_CAP = 24;

function specValue(v: unknown): string | null {
  if (Array.isArray(v)) {
    const parts = v.map((x) => short(x, 120)).filter((x): x is string => Boolean(x));
    return parts.length ? parts.join("، ") : null;
  }
  if (typeof v === "string" || typeof v === "number") {
    const text = short(v, 160);
    return text && text !== SPEC_GROUP_MARKER ? text : null;
  }
  return null;
}

/** The spec tables a product page shows, flattened into one capped list. */
export function specsOf(raw: RawProduct): { items: SpecItem[]; available: number; truncated: boolean } {
  const all: SpecItem[] = [];
  const keySpecs = Array.isArray(raw.key_specs) ? raw.key_specs : [];
  for (const block of keySpecs) {
    const header = short((block as any)?.header, 80);
    const items = Array.isArray((block as any)?.items) ? (block as any).items : [];
    for (const item of items) {
      const key = short((item as any)?.key ?? (item as any)?.title, 80);
      const value = specValue((item as any)?.value);
      if (key && value) all.push({ group: header, key, value });
    }
  }
  const structural = raw.structural_specs as { headers?: unknown } | undefined;
  const headers = Array.isArray(structural?.headers) ? (structural.headers as any[]) : [];
  for (const block of headers) {
    const header = short(block?.header, 80);
    const specs = block?.specs && typeof block.specs === "object" ? (block.specs as Record<string, unknown>) : {};
    for (const [key, value] of Object.entries(specs)) {
      const text = specValue(value);
      if (text) all.push({ group: header, key: short(key, 80) ?? key, value: text });
    }
  }
  return {
    items: all.slice(0, SPEC_CAP),
    available: all.length,
    truncated: all.length > SPEC_CAP,
  };
}

/** The variant tabs a product page shows (e.g. "اصالت کالا"), as cards. */
export interface ProductVariant {
  title: string;
  count: number;
  items: ProductCard[];
}

const VARIANT_GROUPS = 3;
const VARIANT_ITEMS = 5;

export function variantsOf(raw: RawProduct): ProductVariant[] {
  const list = Array.isArray(raw.variants) ? raw.variants : [];
  const out: ProductVariant[] = [];
  for (const group of list) {
    const title = short((group as any)?.title, 80);
    const items = Array.isArray((group as any)?.items) ? (group as any).items : [];
    if (!title || !items.length) continue;
    const cards: ProductCard[] = [];
    for (const item of items) {
      const card = toCard(item as RawProduct);
      if (card) cards.push(card);
      if (cards.length >= VARIANT_ITEMS) break;
    }
    if (cards.length) out.push({ title, count: items.length, items: cards });
    if (out.length >= VARIANT_GROUPS) break;
  }
  return out;
}

/** The category path Torob shows above the product, without its root. */
export function categoryPathOf(raw: RawProduct): { id: string; title: string }[] {
  const list = Array.isArray(raw.breadcrumbs) ? raw.breadcrumbs : [];
  const out: { id: string; title: string }[] = [];
  for (const step of list) {
    const id = str((step as any)?.cat_id ?? (step as any)?.id).trim();
    const title = short((step as any)?.title, 80);
    // The first crumb is always Torob itself (cat_id 0).
    if (!title || id === "0") continue;
    out.push({ id, title });
  }
  return out.slice(0, 6);
}

/**
 * Torob's own quick purchase filters for this product ("دارای ضمانت ترب",
 * "با اعتبار ترب‌پی"): the price it starts at and how many sellers behind it.
 */
export interface PurchaseOption {
  title: string;
  price_from_text: string | null;
  online_sellers: number | null;
  offline_sellers: number | null;
}

const PURCHASE_OPTION_CAP = 6;

export function purchaseOptionsOf(raw: RawProduct): PurchaseOption[] {
  const items = Array.isArray(raw.filters?.items) ? (raw.filters?.items as any[]) : [];
  const out: PurchaseOption[] = [];
  for (const item of items) {
    const title = short(item?.title, 80);
    if (!title) continue;
    const online = num(item?.online_shop_display_count, NaN);
    const offline = num(item?.offline_shop_display_count, NaN);
    out.push({
      title,
      price_from_text: short(item?.price_str, 60),
      online_sellers: Number.isFinite(online) ? Math.max(0, Math.round(online)) : null,
      offline_sellers: Number.isFinite(offline) ? Math.max(0, Math.round(offline)) : null,
    });
    if (out.length >= PURCHASE_OPTION_CAP) break;
  }
  return out;
}

/**
 * The full price window Torob knows for this product: its own cheapest and
 * dearest offer, straight from the details payload rather than from the
 * (partially truncated) seller list this server hands back.
 */
export function priceWindowOf(raw: RawProduct): { min: number | null; max: number | null } | null {
  const min = toman(raw.min_price);
  const max = toman(raw.max_price);
  if (min === null && max === null) return null;
  return { min, max };
}

/**
 * Torob's own buy box: the seller it puts at the top of the product page,
 * often one with the «ضمانت ترب» badge rather than the absolute cheapest.
 * The badge and wording travel as Torob sent them.
 */
export interface BuyBox {
  /** The seller's name, parsed from "خرید از <name>". */
  shop_name: string | null;
  price_toman: number | null;
  price_text: string | null;
  /** Torob's badge, e.g. "ضمانت ترب". */
  badge: string | null;
  badge_style: string | null;
  button_text: string | null;
  /** True when Torob marks this buy box as guaranteed. */
  is_guaranteed: boolean;
  /** The "N more sellers" wording Torob shows under the box. */
  more_sellers_text: string | null;
  buy_url: string | null;
  /** The listing id of the offer the buy box points at, when sent. */
  offer_id: string | null;
  source_type: string | null;
}

export function buyBoxOf(raw: RawProduct): BuyBox | null {
  const newText = short(raw.new_buy_box_button_text, 100);
  const buttonText = newText ?? short(raw.buy_box_button_text, 100);
  const priceText = short(raw.new_buy_box_button_text2, 80) ?? short(raw.buy_box_price_text, 80);
  const badge = short(raw.new_buy_box_button_badge, 60);
  const style = short(raw.new_buy_box_button_badge_style, 40);
  const buyUrl = torobBuyUrl(raw.new_buy_box_button_link) ?? torobBuyUrl(raw.buy_box_button_link);
  const more = short(raw.new_buy_box_chevron_text, 80);
  const offerId = str(raw.new_buy_box_source_prk).trim() || null;
  const sourceType = short(raw.new_buy_box_source_type, 20);
  if (!buttonText && !priceText && !buyUrl) return null;
  // Only the new buy-box wording names a real seller ("خرید از کالامیک"). The
  // old button text ("خرید از ارزان‌ترین فروشنده") describes a price, not a shop.
  const match = newText?.match(/^خرید از\s+(.+)$/u);
  const shopName = match ? short(match[1], 80) : null;
  return {
    shop_name: shopName,
    price_toman: tomanFromText(priceText),
    price_text: priceText,
    badge,
    badge_style: style,
    button_text: buttonText,
    is_guaranteed: style?.toLowerCase() === "guaranteed" || /ضمانت/.test(badge ?? ""),
    more_sellers_text: more,
    buy_url: buyUrl,
    offer_id: offerId,
    source_type: sourceType,
  };
}
