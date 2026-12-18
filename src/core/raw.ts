// Loose shapes of the Torob payloads this server reads. Only fields that are
// actually projected are typed; the upstream response is much larger and changes
// without notice, so treating it as a closed schema would give a false sense of
// safety.

export interface RawOffer {
  prk?: unknown;
  name1?: unknown;
  shop_name?: unknown;
  shop_name2?: unknown;
  shop_id?: unknown;
  shop_score?: unknown;
  shop_votes_count?: unknown;
  price?: unknown;
  price_text?: unknown;
  price_string?: unknown;
  price_text_striked?: unknown;
  availability?: unknown;
  is_price_unreliable?: unknown;
  page_url?: unknown;
  is_adv?: unknown;
  is_recommended?: unknown;
  postage_fee?: unknown;
  guarantee_info?: unknown;
  installment?: unknown;
  last_price_change_date?: unknown;
  has_public_torob_profile?: unknown;
  shop_score_percentile?: unknown;
  is_filtered_by_city?: unknown;
  is_filtered_by_warranty?: unknown;
  is_filtered_by_bnpl?: unknown;
  is_filtered_by_torobpay?: unknown;
  show_torobpay_badge?: unknown;
  torobpay_cash_discount?: {
    amount?: unknown;
    amount_text?: unknown;
  } | null;
  score_info?: {
    score?: unknown;
    score_text?: unknown;
    complaints_info?: {
      title?: unknown;
      summary?: unknown;
    };
  } | null;
  shipping_badge?: {
    lead?: { text?: unknown; free?: unknown } | null;
    postage_fee?: unknown;
    extra_fee?: unknown;
    details?: unknown;
    methods?: unknown;
  } | null;
  badges?: unknown;
  more_info?: {
    payment_on_delivery?: unknown;
    free_shipping?: unknown;
    // payment_on_delivery and free_shipping can arrive as a sentence or null
    // rather than a boolean; both are coerced in toOffer.
    same_day_delivery?: unknown;
    shipping_types?: unknown;
  } | null;
}

export interface RawProduct {
  random_key?: unknown;
  name1?: unknown;
  name2?: unknown;
  price?: unknown;
  price_text?: unknown;
  stock_status?: unknown;
  availability?: unknown;
  is_accessible?: unknown;
  image_url?: unknown;
  image_count?: unknown;
  web_client_absolute_url?: unknown;
  more_info_url?: unknown;
  shop_text?: unknown;
  badges?: unknown;
  is_adv?: unknown;
  product_page_url?: unknown;
  has_wiki?: unknown;
  has_variant?: unknown;
  has_nearby_shop?: unknown;
  is_authentic?: unknown;
  products_info?: {
    title?: unknown;
    count?: unknown;
    result?: unknown;
    sellers_url?: unknown;
  };
  // The details payload is the same one the product page renders, so it carries
  // the in-person shop list, the spec tables and the variant tabs as well.
  products_in_store_info?: {
    count?: unknown;
    result?: unknown;
    is_visible?: unknown;
    map_sellers_url?: unknown;
  };
  key_specs?: unknown;
  structural_specs?: unknown;
  variants?: unknown;
  breadcrumbs?: unknown;
  filters?: { items?: unknown };
  min_price?: unknown;
  max_price?: unknown;
  torob_category?: unknown;
  new_buy_box_button_text?: unknown;
  new_buy_box_button_text2?: unknown;
  new_buy_box_button_badge?: unknown;
  new_buy_box_button_badge_style?: unknown;
  new_buy_box_button_link?: unknown;
  new_buy_box_chevron_text?: unknown;
  new_buy_box_source_prk?: unknown;
  new_buy_box_source_type?: unknown;
  buy_box_button_text?: unknown;
  buy_box_price_text?: unknown;
  buy_box_button_link?: unknown;
}

export interface RawSearch {
  results?: unknown;
  count?: unknown;
  min_price?: unknown;
  max_price?: unknown;
  next?: unknown;
  categories?: unknown;
  filters1?: unknown[];
  filters2?: unknown[];
  attributes?: unknown[];
  /**
   * The modern name for the same list, sent beside the three above and empty on
   * every live search measured (2026-10-09). Read as a fourth source so a
   * rename upstream cannot quietly turn the whole filter surface into "this
   * search takes no filters".
   */
  available_filters?: unknown[];
  spellcheck?: unknown;
  has_visible_result?: unknown;
}
