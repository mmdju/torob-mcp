// Seller offers and the in-person shop list. Torob's `products_info.result[]`
// is the reason this server exists, so it gets a first-class shape.

import { MIN_SHOP_VOTES } from "../config.js";
import { availableFrom, formatToman, num, short, str, tomanFromText, torobBuyUrl } from "../normalize.js";
import type { RawOffer, RawProduct } from "./raw.js";

export interface InstallmentPlan {
  provider: string | null;
  title: string | null;
  description: string | null;
  url: string | null;
}

/** One seller offer for a product. */
export interface Offer {
  /** Torob's id for this listing row (its `prk` on the offer). */
  offer_id: string | null;
  /** Listing wording to check against the exact variant before buying. */
  listing_title: string | null;
  /** False when availability was inferred from price rather than stated. */
  availability_confirmed: boolean;
  shop_name: string;
  shop_city: string | null;
  shop_id: string | null;
  /** 0-5, or null when Torob sends no score. */
  shop_score: number | null;
  /** Torob's own label for the score, e.g. "★۵ (۶ سال در ترب)". */
  shop_score_text: string | null;
  shop_votes: number;
  price_toman: number | null;
  price_text: string | null;
  /** Struck-through price when the shop had a discount. */
  was_price_text: string | null;
  available: boolean;
  /** Torob itself flags some prices as untrustworthy; surfaced, never hidden. */
  price_unreliable: boolean;
  free_shipping: boolean | null;
  payment_on_delivery: boolean | null;
  same_day_delivery: string | null;
  /** The shop's page on torob.com, e.g. https://torob.com/shop/392309/. */
  url: string | null;
  /**
   * Torob's own click-through link (the site's "خرید اینترنتی" button). It is an
   * api.torob.com redirect carrying tracking parameters and a session id, so it
   * is kept apart from `url` instead of being handed over as the shop's address.
   */
  buy_url: string | null;
  /** Torob's own first sentence about this seller, when it sent one. */
  shop_note: string | null;
  /** Every line of Torob's seller summary (orders, tracked orders, ...). */
  shop_notes: string[];
  /** Torob's own ad flag for this offer. */
  is_adv: boolean;
  /** Torob's own «پیشنهادی» flag - the site's recommended-seller badge, as sent. */
  is_recommended: boolean;
  /** Torob's postage line as sent, e.g. "هزینه ارسال ۷۰٫۰۰۰ تومان". */
  postage_text: string | null;
  /** Postage parsed from that line; null when it is free or unstated. */
  postage_fee_toman: number | null;
  /** price_toman + stated postage; equals price when postage is free/unstated. */
  delivered_price_toman: number | null;
  /** Extra fee line Torob shows beside the postage, when any. */
  extra_fee_text: string | null;
  /** Shipping methods Torob lists, e.g. ["پست", "تیپاکس"]. */
  shipping_methods: string[];
  /** Per-method postage lines Torob sends, e.g. "پست: ۸۰۰٫۰۰۰ تومان". */
  shipping_details: string[];
  /** "enabled" / "disabled" from Torob's guarantee_info. */
  guarantee: string | null;
  /** BNPL / instalment providers Torob lists for this offer, by name. */
  installment_providers: string[];
  /** The providers with Torob's own title, description and link. */
  installment_plans: InstallmentPlan[];
  /** True when Torob flags the offer as part of the TorobPay credit filter. */
  accepts_torobpay: boolean;
  /** True when Torob flags the offer as buyable in instalments. */
  supports_installment: boolean;
  /** Torob's cash discount with the TorobPay credit, in Toman. */
  torobpay_cash_discount_toman: number | null;
  torobpay_cash_discount_text: string | null;
  /** Persian relative time, e.g. "۲ ساعت پیش". */
  last_price_change_date: string | null;
  /** Whether the shop has a public Torob profile page. */
  has_public_torob_profile: boolean | null;
  /** The shop's percentile on Torob, 0-100, when sent. */
  shop_score_percentile: number | null;
}

export interface InPersonSeller {
  shop_name: string;
  shop_id: string | null;
  city: string | null;
  address: string | null;
  note: string | null;
  price_toman: number | null;
  price_text: string | null;
  price_unreliable: boolean;
  is_open: boolean | null;
  hours_today: string | null;
  hours_status: string | null;
  last_price_change_date: string | null;
  fast_delivery: boolean;
  score: number | null;
  score_note: string | null;
  url: string;
}

// Torob's own grade for an in-person shop (measured live: 5, 4, 3) - the badge
// the site shows beside the shop's name in its "فروشگاه‌های حضوری" list. It is a
// trust grade from Torob and not the 0-5 shopper score an offer carries.
function trustGradeOf(score: unknown): number | null {
  const s = num(score, NaN);
  return Number.isFinite(s) && s > 0 ? Math.round(s * 10) / 10 : null;
}

function summaryLinesOf(raw: unknown): string[] {
  const info = (raw as RawOffer | null)?.score_info;
  const summary = info?.complaints_info?.summary;
  const list = Array.isArray(summary) ? summary : summary === undefined || summary === null ? [] : [summary];
  const out: string[] = [];
  for (const line of list) {
    const text = short(line, 200);
    if (text) out.push(text);
  }
  return out.slice(0, 6);
}

function scoreNoteOf(raw: unknown): string | null {
  const info = (raw as { score_info?: { score_text?: unknown } } | null)?.score_info;
  return summaryLinesOf(raw)[0] ?? short(info?.score_text, 200);
}

function shopScore(score: unknown, votes: unknown): number | null {
  const v = Math.max(0, Math.round(num(votes, 0)));
  const s = num(score, 0);
  if (v < MIN_SHOP_VOTES || s <= 0) return null;
  return Math.round(s * 10) / 10;
}

function stringList(value: unknown, cap: number, n = 120): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const text = short(item, n);
    if (text && !out.includes(text)) out.push(text);
    if (out.length >= cap) break;
  }
  return out;
}

// Torob sends the postage as a Persian line ("هزینه ارسال ۷۰٫۰۰۰ تومان",
// "هزینه ارسال رایگان") rather than a number. Keep the text and parse the
// number out of it; an unreadable fee stays null and never blocks the offer.
function postageFeeFrom(text: string): number | null {
  // A number in a threshold phrase ("ارسال رایگان از ۱۵٬۰۰۰٬۰۰۰ تومان") is the
  // order total that unlocks free shipping, not a postage fee. The same goes
  // for unknown/post-paid lines ("محاسبه هنگام خرید", "پس‌کرایه طبق تعرفه").
  if (/رایگان|محاسبه|اعلام نشده|طبق تعرفه|پس.?کرایه|هنگام خرید|متغیر/.test(text)) return null;
  return tomanFromText(text);
}

function postageOf(raw: RawOffer, shipping: RawOffer["shipping_badge"]): { text: string | null; fee: number | null } {
  const text = short(raw.postage_fee, 60) ?? short(shipping?.postage_fee, 60);
  if (!text) return { text: null, fee: null };
  return { text, fee: postageFeeFrom(text) };
}

function installmentPlansOf(raw: RawOffer): InstallmentPlan[] {
  const providers = (raw.installment as { providers?: unknown } | null | undefined)?.providers;
  if (!Array.isArray(providers)) return [];
  const out: InstallmentPlan[] = [];
  for (const p of providers) {
    const item = p as Record<string, unknown>;
    const provider = short(item?.name ?? item?.short_title, 60);
    const title = short(item?.title, 120);
    const description = short(item?.description, 160);
    const link = str(item?.more_info_url).trim();
    const url = /^https:\/\//.test(link) ? link : null;
    if (!provider && !title) continue;
    out.push({ provider, title, description, url });
    if (out.length >= 5) break;
  }
  return out;
}

function toOffer(raw: RawOffer): Offer | null {
  const shop = short(raw.shop_name, 80);
  if (!shop) return null;
  const price = num(raw.price, 0) > 0 ? Math.round(num(raw.price, 0)) : tomanFromText(raw.price_text ?? raw.price_string);
  const more = raw.more_info ?? {};
  const shipping = raw.shipping_badge ?? null;
  const postage = postageOf(raw, shipping);
  const guarantee = short((raw.guarantee_info as { status?: unknown } | null | undefined)?.status, 20);
  const percentile = num(raw.shop_score_percentile, NaN);
  const rawShopId = str(raw.shop_id).trim();
  const shopId = /^\d+$/.test(rawShopId) ? rawShopId : "";
  const buyUrl = torobBuyUrl(raw.page_url);
  const offerId = str(raw.prk).trim() || null;
  const plans = installmentPlansOf(raw);
  const providers = [...new Set(plans.map((p) => p.provider).filter((p): p is string => Boolean(p)))];
  const discountRaw = raw.torobpay_cash_discount;
  const discountAmount = num(discountRaw?.amount, 0);
  const discountToman = discountAmount > 0 ? Math.round(discountAmount) : null;
  const shippingMethods = stringList(shipping?.methods, 8, 60);
  const fallbackMethods = shippingMethods.length ? shippingMethods : stringList(more.shipping_types, 8, 60);
  const badge = raw.show_torobpay_badge === true;
  const shopNotes = summaryLinesOf(raw);
  // Torob sends payment_on_delivery either as a boolean or as a sentence
  // ("امکان پرداخت در محل در ..."). A present, non-negative sentence means the
  // option exists; null/absence must stay null instead of becoming false.
  const codRaw = more.payment_on_delivery;
  const codText = typeof codRaw === "string" ? short(codRaw, 160) : null;
  const codValue =
    typeof codRaw === "boolean"
      ? codRaw
      : codText
        ? !/ندارد|نیست|ناممکن|غیر ?فعال|بدون پرداخت/.test(codText)
        : null;
  return {
    offer_id: offerId,
    shop_name: shop,
    listing_title: short(raw.name1, 160),
    availability_confirmed: typeof raw.availability === "boolean",
    shop_city: short(raw.shop_name2, 60),
    shop_id: shopId || null,
    shop_score: shopScore(raw.shop_score, raw.shop_votes_count),
    shop_score_text: short(raw.score_info?.score_text, 80),
    shop_votes: Math.max(0, Math.round(num(raw.shop_votes_count, 0))),
    price_toman: price,
    price_text: short(raw.price_text ?? raw.price_string, 80) ?? (price !== null ? `${formatToman(price)} تومان` : null),
    was_price_text: short(raw.price_text_striked, 60),
    available: raw.availability === undefined ? availableFrom(price) : raw.availability === true,
    price_unreliable: raw.is_price_unreliable === true,
    // Only more_info.free_shipping is trusted: shipping_badge.lead.free can be
    // true for threshold-based free shipping ("ارسال رایگان از ۱۵٬۰۰۰٬۰۰۰ تومان")
    // while the same offer still charges postage below that threshold.
    free_shipping: typeof more.free_shipping === "boolean" ? more.free_shipping : null,
    payment_on_delivery: codValue,
    same_day_delivery: short(more.same_day_delivery, 120),
    // A stable, human address: the shop on torob.com. The link Torob's own buy
    // button uses is an api.torob.com redirect with ~400 characters of tracking
    // around its session id, so it travels as `buy_url` and never as the shop's
    // address.
    url: shopId ? `https://torob.com/shop/${shopId}/` : buyUrl,
    buy_url: buyUrl,
    shop_note: scoreNoteOf(raw),
    shop_notes: shopNotes,
    is_adv: raw.is_adv === true,
    is_recommended: raw.is_recommended === true,
    postage_text: postage.text,
    postage_fee_toman: postage.fee,
    delivered_price_toman: price === null ? null : price + (postage.fee ?? 0),
    extra_fee_text: short(shipping?.extra_fee, 120),
    shipping_methods: fallbackMethods,
    shipping_details: stringList(shipping?.details, 8, 120),
    guarantee,
    installment_providers: providers,
    installment_plans: plans,
    accepts_torobpay: raw.is_filtered_by_torobpay === true || badge,
    supports_installment: raw.is_filtered_by_bnpl === true || plans.length > 0,
    torobpay_cash_discount_toman: discountToman,
    torobpay_cash_discount_text: discountToman === null ? null : short(discountRaw?.amount_text, 40),
    last_price_change_date: short(raw.last_price_change_date, 60),
    has_public_torob_profile: typeof raw.has_public_torob_profile === "boolean" ? raw.has_public_torob_profile : null,
    shop_score_percentile: Number.isFinite(percentile) ? Math.round(percentile) : null,
  };
}

export function offersOf(row: RawProduct): Offer[] {
  const list = (row.products_info?.result ?? []) as RawOffer[];
  if (!Array.isArray(list)) return [];
  const out: Offer[] = [];
  for (const raw of list) {
    const offer = toOffer(raw);
    if (offer) out.push(offer);
  }
  // Cheapest available first, then best rated. An out-of-stock offer is kept
  // (it is real supply information) but sorts after everything buyable.
  out.sort((a, b) => {
    if (a.available !== b.available) return a.available ? -1 : 1;
    if (a.price_toman !== b.price_toman) {
      if (a.price_toman === null) return 1;
      if (b.price_toman === null) return -1;
      return a.price_toman - b.price_toman;
    }
    return (b.shop_score ?? -1) - (a.shop_score ?? -1);
  });
  return out;
}

export interface OfferSummary {
  cheapest_offer: Offer | null;
  best_rated_offer: Offer | null;
  cheapest_delivered_offer: Offer | null;
  price_spread_toman: number | null;
}

/**
 * The three summary picks and the price spread for a set of offers. Shared by
 * product_details (all offers) and its optional seller filters so both compute
 * the same numbers by the same rules.
 */
export function summarizeOffers(offers: Offer[]): OfferSummary {
  const buyable = offers.filter((o) => o.available && o.price_toman !== null);
  const cheapest =
    buyable.length > 0
      ? [...buyable].sort(
          (a, b) =>
            (a.price_toman as number) - (b.price_toman as number) ||
            (b.shop_score ?? -1) - (a.shop_score ?? -1)
        )[0]
      : null;
  const bestRated =
    offers
      .filter((o) => o.available && o.shop_score !== null)
      .sort(
        (a, b) =>
          (b.shop_score as number) - (a.shop_score as number) ||
          b.shop_votes - a.shop_votes ||
          (a.price_toman ?? Number.POSITIVE_INFINITY) - (b.price_toman ?? Number.POSITIVE_INFINITY)
      )[0] ?? null;
  // Cheapest once stated postage is added. Free and unstated postage both cost
  // nothing extra here, which is why the note next to it says what it includes.
  const delivered =
    offers
      .filter((o) => o.available && o.delivered_price_toman !== null)
      .sort(
        (a, b) =>
          (a.delivered_price_toman as number) - (b.delivered_price_toman as number) ||
          (a.price_toman ?? Number.POSITIVE_INFINITY) - (b.price_toman ?? Number.POSITIVE_INFINITY)
      )[0] ?? null;
  const prices = buyable.map((o) => o.price_toman as number);
  return {
    cheapest_offer: cheapest,
    best_rated_offer: bestRated,
    cheapest_delivered_offer: delivered,
    price_spread_toman: prices.length > 1 ? Math.max(...prices) - Math.min(...prices) : null,
  };
}

function toInPersonSeller(raw: any): InPersonSeller | null {
  const shop_name = short(raw?.shop_name, 80);
  if (!shop_name) return null;
  const price = num(raw?.price, 0) > 0 ? Math.round(num(raw.price, 0)) : tomanFromText(raw?.price_string ?? raw?.price_text);
  const shopId = str(raw?.shop_id).trim();
  return {
    shop_name,
    shop_id: shopId || null,
    city: short(raw?.shop_name2, 60),
    address: short(raw?.name1, 160),
    note: short(raw?.name2, 120),
    price_toman: price,
    price_text: short(raw?.price_string ?? raw?.price_text, 80) ?? (price !== null ? `${formatToman(price)} تومان` : null),
    price_unreliable: raw?.is_price_unreliable === true,
    is_open: typeof raw?.is_open === "boolean" ? raw.is_open : null,
    hours_today: short(raw?.working_hours?.title?.text, 60),
    hours_status: short(raw?.working_hours?.title?.status, 20),
    last_price_change_date: short(raw?.last_price_change_date, 60),
    fast_delivery: raw?.supports_fast_delivery === true,
    // No coordinates here: measured on a live product, none of the 84 in-person
    // rows carried a `location` at all - the coordinates live behind the map
    // endpoint, whose link this projection hands out as `in_person_map_url`.
    score: trustGradeOf(raw?.score_info?.score),
    score_note: scoreNoteOf(raw),
    url: shopId
      ? `https://torob.com/shop/${shopId}/`
      : `https://torob.com/p/${str(raw?.prk).trim()}/`,
  };
}

/** The in-person seller list a product's own details payload carries. */
export function inPersonSellersOf(raw: RawProduct): {
  count: number;
  sellers: InPersonSeller[];
  map_url: string | null;
} {
  const block = raw.products_in_store_info;
  const rows = Array.isArray(block?.result) ? block.result : [];
  const sellers: InPersonSeller[] = [];
  for (const row of rows) {
    const seller = toInPersonSeller(row);
    if (seller) sellers.push(seller);
  }
  // Cheapest first, the same way the online offers are ordered.
  sellers.sort((a, b) => {
    if (a.price_toman === b.price_toman) return 0;
    if (a.price_toman === null) return 1;
    if (b.price_toman === null) return -1;
    return a.price_toman - b.price_toman;
  });
  const link = str(block?.map_sellers_url).trim();
  return {
    count: sellers.length,
    sellers,
    map_url: /^https:\/\/torob\.com\//.test(link) ? link : null,
  };
}
