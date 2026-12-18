// Response shapes for torob-mcp. Kept in step with docs/tools.md by hand.
//
// Read-only: these are the types an agent can rely on. Optional fields are
// present only when they carry information - see docs/tools.md for when.

/** All prices are Toman. `null` means "not available", never 0. */
export type Toman = number;

/** One instalment provider Torob lists on an offer. */
export interface InstallmentPlan {
  provider: string | null;
  title: string | null;
  description: string | null;
  url: string | null;
}

/** One seller offer for a product (`products_info.result[]`, "فروشنده‌ها"). */
export interface Offer {
  /** Torob's listing id for this offer row (its own `prk`). */
  offer_id: string | null;
  listing_title: string | null;
  /** Whether Torob stated stock explicitly, rather than inferring it from price. */
  availability_confirmed: boolean;
  shop_name: string;
  shop_city: string | null;
  shop_id: string | null;
  /** 0-5, or null only when Torob sends no score. */
  shop_score: number | null;
  /** Torob's own label for the score, e.g. "★۵ (۶ سال در ترب)". */
  shop_score_text: string | null;
  /** Torob sends 0 for many offers even when it sends a score. */
  shop_votes: number;
  price_toman: Toman | null;
  price_text: string | null;
  /** Struck-through price when the shop had a discount. */
  was_price_text: string | null;
  available: boolean;
  /** Torob's own warning that this price cannot be trusted. */
  price_unreliable: boolean;
  free_shipping: boolean | null;
  payment_on_delivery: boolean | null;
  same_day_delivery: string | null;
  /** The shop's page on torob.com, e.g. https://torob.com/shop/392309/. */
  url: string | null;
  /**
   * Torob's own click-through (the site's "خرید اینترنتی" button): an
   * api.torob.com redirect carrying tracking and a session id. Hand the user
   * `url`; this one is for when they are about to click through.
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
  postage_fee_toman: Toman | null;
  /** price_toman + stated postage; equals the price when postage is free. */
  delivered_price_toman: Toman | null;
  /** Extra fee line Torob shows beside the postage, when any. */
  extra_fee_text: string | null;
  /** Shipping methods Torob lists, e.g. ["پست", "تیپاکس"]. */
  shipping_methods: string[];
  /** Per-method postage lines Torob sends, e.g. "پست: ۸۰۰٫۰۰۰ تومان". */
  shipping_details: string[];
  /** "enabled" / "disabled" from Torob's guarantee_info. */
  guarantee: string | null;
  /** Instalment (BNPL) providers Torob lists for this offer, by name. */
  installment_providers: string[];
  /** The same providers with Torob's own title, description and link. */
  installment_plans: InstallmentPlan[];
  /** True when Torob flags the offer under the TorobPay credit filter. */
  accepts_torobpay: boolean;
  /** True when Torob flags the offer as buyable in instalments. */
  supports_installment: boolean;
  /** Torob's cash discount with the TorobPay credit, in Toman. */
  torobpay_cash_discount_toman: Toman | null;
  torobpay_cash_discount_text: string | null;
  /** Persian relative time, e.g. "۲ ساعت پیش". */
  last_price_change_date: string | null;
  /** Whether the shop has a public Torob profile page. */
  has_public_torob_profile: boolean | null;
  /** The shop's percentile on Torob, 0-100, when sent. */
  shop_score_percentile: number | null;
}

/** Torob's own top-of-page pick for a product. Not always the cheapest offer. */
export interface BuyBox {
  shop_name: string | null;
  price_toman: Toman | null;
  price_text: string | null;
  /** Torob's badge, e.g. "ضمانت ترب". */
  badge: string | null;
  badge_style: string | null;
  button_text: string | null;
  is_guaranteed: boolean;
  more_sellers_text: string | null;
  buy_url: string | null;
  offer_id: string | null;
  source_type: string | null;
}

export interface ShoppingListComparison {
  comparison_complete: boolean;
  items: {
    prk: string;
    url: string;
    quantity: number;
    status: "ok" | "error";
    name?: string | null;
    eligible_shop_count?: number;
    excluded_offers?: number;
    error?: string | null;
  }[];
  shops: {
    shop_id: string;
    shop_name: string;
    url: string;
    covered_items: number;
    total_items: number;
    complete: boolean;
    subtotal_toman: Toman;
    shipping_included: false;
    missing_prks: string[];
    lines: {
      prk: string;
      quantity: number;
      unit_price_toman: Toman;
      line_total_toman: Toman;
      listing_title: string | null;
      buy_url: string | null;
      shop_score: number | null;
      shop_votes: number;
      is_adv: boolean;
      price_updated: string | null;
    }[];
  }[];
  shop_count: number;
  page: number;
  has_next_page: boolean;
  favorites_url: string;
  note: string;
  attribution: string;
}

/** A product as it appears in search results: the cheapest offer only. */
export interface ProductCard {
  prk: string;
  name_fa: string | null;
  name_en: string | null;
  price_toman: Toman | null;
  /** May start with «از» ("from") when the price is a floor, not a fixed price. */
  price_text: string | null;
  available: boolean;
  shop_name: string | null;
  image: string | null;
  image_count: number;
  badges: string[];
  url: string;
  /** Torob's ad flag for this row. */
  is_adv: boolean;
  /** Torob's own details URL for this row; pass it back as `details_url`. */
  details_url: string | null;
  /** Present only when Torob marks the card with the flag. */
  has_wiki?: true;
  has_variant?: true;
  has_nearby_shop?: true;
  is_authentic?: true;
}

/** One product plus its full seller list and product-page data. */
export interface ProductDetails {
  prk: string;
  name_fa: string | null;
  name_en: string | null;
  /** Cheapest available offer (among matching offers when filters are passed), or null. */
  cheapest_price_toman: Toman | null;
  available: boolean;
  availability_note?: string;
  image: string | null;
  badges: string[];
  url: string;
  offers: Offer[];
  offer_count: number;
  /** Present with seller filters. */
  offer_filters_applied?: Record<string, true>;
  offers_matching?: number;
  offers_filter_note?: string;
  /** Cheapest minus dearest available offer (among matching offers when filtered). */
  price_spread_toman: Toman | null;
  /** Torob's own cheapest and dearest price, before the seller list is sliced. */
  price_range_toman?: { min: Toman | null; max: Toman | null };
  cheapest_offer: Offer | null;
  /** The highest shop_score among available offers; ties break on votes. */
  best_rated_offer: Offer | null;
  /** Cheapest once stated postage is added. */
  cheapest_delivered_offer: Offer | null;
  /** Torob's own buy box at the top of the product page, when sent. */
  buy_box?: BuyBox;
  /** How the id was found: remembered, details-url, exact-id, name-search, id-only. */
  resolved_by: string;
  in_person_count: number;
  in_person_sellers: InPersonSeller[];
  in_person_note?: string;
  in_person_map_url?: string;
  in_person_truncated?: boolean;
  in_person_returned?: number;
  in_person_truncated_note?: string;
  specs?: SpecItem[];
  specs_truncated?: boolean;
  specs_available?: number;
  variants?: ProductVariant[];
  category_path?: { id: string; title: string }[];
  purchase_options?: PurchaseOption[];
  is_authentic?: boolean;
  has_wiki?: boolean;
  attribution: string;
}

/**
 * One shop selling this product in person. The price is the shop's own and can
 * be months old, which is why `last_price_change_date` travels beside it.
 */
export interface InPersonSeller {
  shop_name: string;
  /** Numeric; what shop_profile takes. */
  shop_id: string | null;
  city: string | null;
  address: string | null;
  /** The shop's own note, e.g. "تست و تحویل در حضور مشتری". */
  note: string | null;
  price_toman: Toman | null;
  price_text: string | null;
  price_unreliable: boolean;
  is_open: boolean | null;
  /** Torob's own line for today, e.g. "تا ۰۹:۰۰ امروز". */
  hours_today: string | null;
  /** Torob's own status word, e.g. "بسته". */
  hours_status: string | null;
  /** Torob's wording, e.g. "۸ ماه و ۹ روز پیش". */
  last_price_change_date: string | null;
  fast_delivery: boolean;
  /**
   * Torob's own grade for this shop in the in-person list (5, 4, 3 ...) - the
   * badge the site shows beside its name. Torob's trust grade, not the 0-5
   * shopper score an offer carries.
   */
  score: number | null;
  /** Torob's own line for that grade, e.g. "خرید حضوری". */
  score_note: string | null;
  /** The shop's page on torob.com. */
  url: string;
}

/** One spec line, with Torob's own table header when it sends one. */
export interface SpecItem {
  group: string | null;
  key: string;
  value: string;
}

/** A variant tab on the product page, e.g. "اصالت کالا". */
export interface ProductVariant {
  title: string;
  count: number;
  items: ProductCard[];
}

/** Torob's own quick purchase filter for this product. */
export interface PurchaseOption {
  title: string;
  price_from_text: string | null;
  online_sellers: number | null;
  offline_sellers: number | null;
}

/** A filter group this search accepts. Read the slugs and options off these. */
export interface FilterGroup {
  title: string;
  /** Pass this back in search_products' `filters` object. */
  slug: string;
  type: string;
  /** How many values the group has. */
  values: number;
  /**
   * The values to pass back; absent when the group takes none (a range). A
   * brand option's value is the brand id `brand` takes, and its slug is only
   * there to recognise it by.
   */
  options?: { name: string; value: string; slug?: string }[];
  /** True when `options` is a preview rather than the whole list. */
  options_truncated?: boolean;
  /** For grouped filters like brand, the endpoint that lists every value. */
  values_url?: string;
}

export interface SearchResponse {
  query: string;
  sort: "popularity" | "price" | "expensive" | "newest" | "sellers";
  sort_meaning: string;
  /** Present only when a filter was actually applied. */
  filters_applied?: Record<string, string>;
  total_matches: number;
  /** Torob's own count is approximate; page with has_next_page. */
  total_matches_note: string;
  page: number;
  /** How many cards the upstream page held, before `limit` trimmed it - not how many pages exist. */
  page_count: number;
  has_next_page: boolean;
  price_range_toman: { min: Toman | null; max: Toman | null };
  /** The price group's own floor and ceiling for this result set. */
  price_bounds_toman?: { min: Toman | null; max: Toman | null };
  products: ProductCard[];
  /** The filter groups this search really accepts - around 30 on a typical query. */
  available_filters: FilterGroup[];
  available_filters_note?: string;
  /** Present only when the search offers more brands than the preview shows. */
  brand_values?: { name: string; value: string; slug: string }[];
  brand_values_note?: string;
  attribution: string;
  truncated?: boolean;
  returned?: number;
  note?: string;
  /** Torob read the query differently and shows what it used instead. */
  query_corrected?: string;
  suggested_categories?: { id: string; title: string }[];
  category_note?: string;
  /** Present when nothing matched: an empty result is not proof of absence. */
  query_note?: string;
  suggested_queries?: string[];
  page_clamped?: boolean;
  page_requested?: number;
  page_note?: string;
}

export interface DetailsResponse extends ProductDetails {
  cheapest_vs_best_rated?: string;
  cheapest_vs_delivered?: string;
  offers_truncated?: boolean;
  offers_returned?: number;
  note?: string;
}

/** One section of Torob's own guide for a product. */
export interface GuideSection {
  /** Torob's own heading, e.g. "نقاط قوت"; null for text before the first one. */
  heading: string | null;
  /** The section's text, with markup removed and entities decoded. */
  text: string;
}

/** The answer of product_guide: Torob's write-up, as text. */
export interface ProductGuide {
  prk: string;
  title: string | null;
  sections: GuideSection[];
  text_length: number;
  truncated?: boolean;
  note?: string;
  guide_url: string;
  attribution: string;
}

export interface CompareRow {
  prk: string;
  name_fa?: string | null;
  name_en?: string | null;
  available?: boolean;
  cheapest_price_toman?: Toman | null;
  seller_count?: number;
  price_spread_toman?: Toman | null;
  cheapest_shop?: string | null;
  cheapest_shop_score?: number | null;
  best_rated_shop?: string | null;
  best_rated_score?: number | null;
  url?: string;
  /** Always present: null when this row was read, the reason when it was not. */
  error: string | null;
}

export interface CompareResponse {
  compared: number;
  requested: number;
  products: CompareRow[];
  cheapest_overall?: { name: string; price: Toman };
  price_difference_toman?: Toman;
  partial_failure?: boolean;
  failed_note?: string;
}

export interface BestValueResponse {
  query: string;
  budget_toman: Toman | null;
  total_matches: number;
  total_matches_note: string;
  out_of_stock_excluded: number;
  matches_in_budget: number;
  best_value: ProductCard | null;
  picks: ProductCard[];
  delivered?: {
    prk: string;
    name_fa?: string | null;
    cheapest_price_toman?: Toman | null;
    cheapest_delivered_offer?: Offer | null;
    delivery_error?: string;
  }[];
  delivery_note?: string;
  attribution: string;
  budget_note?: string;
  suggested_queries?: string[];
}

export interface SuggestResponse {
  query: string;
  suggestions: string[];
  next: string;
  note?: string;
}

export interface SimilarResponse {
  prk: string;
  found: number;
  products: ProductCard[];
  note: string;
}

export interface CategoryNode {
  id: string;
  title: string;
  slug: string | null;
  image: string | null;
  url: string | null;
  product_count: number;
  has_children: boolean;
  parent_id: string | null;
}

export interface CategoriesResponse {
  parent_id: string;
  count: number;
  categories: CategoryNode[];
  next: string;
  has_more?: boolean;
  note?: string;
}

export interface LocationsResponse {
  mode: "provinces" | "cities";
  count: number;
  provinces?: { id: string; name: string }[];
  cities?: { id: string; name: string; province_id: string | null }[];
  popular_cities?: { id: string; name: string; province_id: string | null }[];
  province_id?: string;
  search?: string;
  next?: string;
  total?: number;
  truncated?: boolean;
  note?: string;
}

/** One entry on Torob's featured-offers page: a product collection or a banner. */
export interface SpecialOfferEntry {
  title: string | null;
  description: string | null;
  image: string | null;
  /** Only browser-openable http(s) URLs; api.torob.com endpoints are omitted. */
  url: string | null;
  /** Sample cards for a product collection (each with prk and details_url). */
  products?: ProductCard[];
  /** How many products Torob lists in this collection before the cap. */
  products_total?: number;
}

export interface SpecialOffersResponse {
  count: number;
  total_groups: number;
  groups: SpecialOfferEntry[];
  note: string;
  attribution: string;
}

/** One dated point on Torob's chart. `date` is Torob's own label, as sent. */
export interface PricePoint {
  date: string;
  value: Toman;
}

/** One series of the chart, e.g. "میانگین قیمت" (average) or "کمترین قیمت". */
export interface PriceSeries {
  label: string;
  color: string | null;
  points: PricePoint[];
  latest: PricePoint | null;
  lowest: PricePoint | null;
  highest: PricePoint | null;
}

export interface PriceChange {
  title: string;
  description: string | null;
  time_ago: string | null;
}

export interface PriceHistoryResponse {
  prk: string;
  window: { from: string | null; to: string | null; points: number };
  /** How many dated points Torob charts in total, before `months`. */
  points_available: number;
  series: PriceSeries[];
  reading: string | null;
  last_modified: string | null;
  last_modified_note: string;
  changes_count?: number;
  changes?: PriceChange[];
  changes_note?: string;
  window_note?: string;
  note?: string;
  attribution: string;
}

export interface ShopProfileResponse {
  shop_id: string;
  name: string | null;
  shop_type: string | null;
  city: string | null;
  province: string | null;
  address: string | null;
  website: string | null;
  logo: string | null;
  is_marketplace: boolean;
  status: string | null;
  active_since: string | null;
  active_time: string | null;
  last_updated: string | null;
  score: number | null;
  score_percentile: number | null;
  votes: { up: number | null; down: number | null };
  score_notes: string[];
  trust_seal: { level: string | null; valid_until: string | null; notes: string[] };
  support: { schedule: string | null; badges: string[] } | null;
  payment: string[];
  delivery: string[];
  about: { title: string; text: string; link: string | null }[];
  guarantee: string | null;
  url: string;
  catalogue_count?: number;
  catalogue_page?: number;
  catalogue_has_next_page?: boolean;
  catalogue_price_range_toman?: { min: Toman | null; max: Toman | null };
  catalogue_products?: ProductCard[];
  catalogue_truncated?: boolean;
  catalogue_note?: string;
  next: string;
  attribution: string;
}

export interface ShopSummary {
  id: string;
  name: string;
  city: string | null;
  shop_type: string | null;
  is_marketplace: boolean;
  logo: string | null;
  url: string;
  guarantee: string | null;
  accepts_torobpay: boolean | null;
}

export interface FindShopsResponse {
  query: string | null;
  city?: string;
  shop_type?: string;
  total_shops: number;
  page: number;
  has_next_page: boolean;
  shops: ShopSummary[];
  note: string;
  page_clamped?: boolean;
  page_requested?: number;
  page_note?: string;
}

export interface SearchByImageResponse {
  image_url: string;
  page: number;
  has_next_page: boolean;
  matched_product?: ProductCard;
  detected_objects?: string[];
  products: ProductCard[];
  note: string;
  attribution: string;
}

export interface TrendsResponse {
  count: number;
  trends: {
    query: string;
    category_id: string | null;
    sample: ProductCard | null;
  }[];
  note: string;
}
