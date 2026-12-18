// The Torob signals added in 0.6.0, measured live on 2026-12-18: the buy box,
// TorobPay cash discount, shipping methods/details, seller summary lines, the
// card flags and the product_details seller filters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOLS } from "../dist/tools.js";
import { clearCacheForTests } from "../dist/cache.js";
import { buyBoxOf, offersOf, popularCitiesOf, purchaseOptionsOf, toCard } from "../dist/project.js";
import { resetBreakerForTests, setPaceForTests, setRetryDelayForTests } from "../dist/http.js";

setPaceForTests(0);
setRetryDelayForTests(0);

const originalFetch = globalThis.fetch;
function stub(handler) {
  globalThis.fetch = async (url) => {
    const res = handler(String(url));
    if (res instanceof Response) return res;
    return new Response(typeof res === "string" ? res : JSON.stringify(res), {
      headers: { "content-type": "application/json" },
    });
  };
}
test.afterEach(async () => {
  globalThis.fetch = originalFetch;
  clearCacheForTests();
  await resetBreakerForTests();
});
const run = (name, args) => TOOLS.find((t) => t.name === name).run(args);

const BUY_URL = "https://api.torob.com/v4/product-page/redirect/?prk=offer-a&btn=buy_box";

test("search cards carry Torob's flags only when they are true", () => {
  const base = {
    random_key: "2ee0949f-e7de-4cd8-a45a-ea5bad3eff95",
    name1: "گوشی آزمایشی",
    price: 1000000,
  };
  const plain = toCard(base);
  assert.equal("has_wiki" in plain, false);
  assert.equal("has_variant" in plain, false);
  const flagged = toCard({ ...base, has_wiki: true, has_variant: true, has_nearby_shop: true, is_authentic: true });
  assert.equal(flagged.has_wiki, true);
  assert.equal(flagged.has_variant, true);
  assert.equal(flagged.has_nearby_shop, true);
  assert.equal(flagged.is_authentic, true);
});

const liveOffer = {
  prk: "offer-a",
  shop_name: "کالامیک",
  shop_name2: "تهران",
  shop_id: 111,
  shop_score: 5,
  shop_votes_count: 0,
  price: 152700000,
  price_text: "۱۵۲٫۷۰۰٫۰۰۰ تومان",
  availability: true,
  guarantee_info: { status: "enabled" },
  is_filtered_by_warranty: true,
  is_filtered_by_torobpay: true,
  is_filtered_by_bnpl: true,
  show_torobpay_badge: true,
  torobpay_cash_discount: { amount: 6130000, amount_text: "۶.۱ میلیون" },
  installment: {
    providers: [
      {
        name: "ترب‌پی",
        title: "امکان پرداخت قسطی بخشی از مبلغ در ۴ قسط",
        description: "دریافت اعتبار ترب‌پی",
        more_info_url: "https://torobpay.com?utm_source=torob&utm_medium=pdp_badge",
      },
    ],
  },
  score_info: {
    score: 5,
    score_text: "★۵ (۶ سال در ترب)",
    complaints_info: {
      summary: ["حدود بیش از ۱۰۰۰۰ سفارش در ۹۰ روز اخیر فعالیت در ترب", "۵۷ کاربر از طریق ترب سفارش خود را پیگیری کرده اند."],
    },
  },
  postage_fee: "",
  shipping_badge: {
    lead: { text: "ارسال با پست و ۲ روش دیگر", free: false },
    postage_fee: "ارسال ۸۰۰٫۰۰۰ تومان",
    extra_fee: "۸۰٫۰۰۰ تومان هزینه‌ی جانبی",
    details: ["پست: ۸۰۰٫۰۰۰ تومان", "تیپاکس: پس‌کرایه طبق تعرفه"],
    methods: ["پست", "تیپاکس"],
  },
  more_info: { shipping_types: ["پست", "تیپاکس"] },
};

const plainOffer = {
  prk: "offer-b",
  shop_name: "نگاتل",
  shop_name2: "تهران",
  shop_id: 222,
  shop_score: 4,
  shop_votes_count: 12,
  price: 152440000,
  price_text: "۱۵۲٫۴۴۰٫۰۰۰ تومان",
  availability: true,
  guarantee_info: { status: "disabled" },
  is_filtered_by_warranty: false,
  is_filtered_by_torobpay: false,
  is_filtered_by_bnpl: false,
  shipping_badge: { lead: null, postage_fee: "", extra_fee: "", details: [], methods: [] },
  more_info: null,
};

test("offers carry Torob's newer trust, payment and shipping signals", () => {
  const offers = offersOf({ products_info: { result: [liveOffer, plainOffer] } });
  // Sorted cheapest first: the plain offer is cheaper.
  assert.equal(offers[0].shop_name, "نگاتل");
  const a = offers.find((o) => o.shop_name === "کالامیک");
  assert.equal(a.offer_id, "offer-a");
  assert.equal(a.shop_score_text, "★۵ (۶ سال در ترب)");
  assert.equal(a.shop_note, "حدود بیش از ۱۰۰۰۰ سفارش در ۹۰ روز اخیر فعالیت در ترب");
  assert.equal(a.shop_notes.length, 2);
  assert.match(a.shop_notes[1], /۵۷ کاربر/);
  assert.equal(a.guarantee, "enabled");
  assert.equal(a.accepts_torobpay, true);
  assert.equal(a.supports_installment, true);
  assert.equal(a.torobpay_cash_discount_toman, 6130000);
  assert.equal(a.torobpay_cash_discount_text, "۶.۱ میلیون");
  assert.deepEqual(a.installment_providers, ["ترب‌پی"]);
  assert.equal(a.installment_plans[0].provider, "ترب‌پی");
  assert.match(a.installment_plans[0].title, /۴ قسط/);
  assert.equal(a.installment_plans[0].url, "https://torobpay.com?utm_source=torob&utm_medium=pdp_badge");
  // The empty top-level postage falls back to the shipping badge line.
  assert.equal(a.postage_text, "ارسال ۸۰۰٫۰۰۰ تومان");
  assert.equal(a.postage_fee_toman, 800000);
  assert.equal(a.delivered_price_toman, 153500000);
  assert.equal(a.extra_fee_text, "۸۰٫۰۰۰ تومان هزینه‌ی جانبی");
  assert.deepEqual(a.shipping_methods, ["پست", "تیپاکس"]);
  assert.deepEqual(a.shipping_details, ["پست: ۸۰۰٫۰۰۰ تومان", "تیپاکس: پس‌کرایه طبق تعرفه"]);
  assert.equal(a.free_shipping, null, "shipping_badge.lead.free is not trusted as unconditional free shipping");

  const b = offers.find((o) => o.shop_name === "نگاتل");
  assert.equal(b.offer_id, "offer-b");
  assert.equal(b.shop_notes.length, 0);
  assert.equal(b.accepts_torobpay, false);
  assert.equal(b.supports_installment, false);
  assert.equal(b.torobpay_cash_discount_toman, null);
  assert.deepEqual(b.installment_plans, []);
  assert.equal(b.free_shipping, null);
});

test("buy box is projected as Torob sent it, and only Torob's buy redirect is kept", () => {
  const box = buyBoxOf({
    new_buy_box_button_text: "خرید از کالامیک",
    new_buy_box_button_text2: "۱۵۲٫۷۰۰٫۰۰۰ تومان",
    new_buy_box_button_badge: "ضمانت ترب",
    new_buy_box_button_badge_style: "guaranteed",
    new_buy_box_button_link: BUY_URL,
    new_buy_box_chevron_text: "۱۱۷ فروشنده دیگر",
    new_buy_box_source_prk: "offer-a",
    new_buy_box_source_type: "online",
  });
  assert.equal(box.shop_name, "کالامیک");
  assert.equal(box.price_toman, 152700000);
  assert.equal(box.badge, "ضمانت ترب");
  assert.equal(box.is_guaranteed, true);
  assert.equal(box.more_sellers_text, "۱۱۷ فروشنده دیگر");
  assert.equal(box.offer_id, "offer-a");
  assert.equal(box.buy_url, BUY_URL);

  const unsafe = buyBoxOf({ new_buy_box_button_text: "خرید از کالامیک", new_buy_box_button_link: "https://attacker.example/" });
  assert.equal(unsafe.buy_url, null);
  assert.equal(buyBoxOf({}), null);
});

const detailsPayload = {
  random_key: "11111111-1111-4111-8111-111111111111",
  name1: "گوشی آزمایشی",
  name2: "Test Phone",
  price: 152440000,
  price_text: "از ۱۵۲٫۴۴۰٫۰۰۰ تومان",
  has_wiki: true,
  availability: true,
  new_buy_box_button_text: "خرید از کالامیک",
  new_buy_box_button_text2: "۱۵۲٫۷۰۰٫۰۰۰ تومان",
  new_buy_box_button_badge: "ضمانت ترب",
  new_buy_box_button_badge_style: "guaranteed",
  new_buy_box_button_link: BUY_URL,
  new_buy_box_chevron_text: "۱ فروشنده دیگر",
  new_buy_box_source_prk: "offer-a",
  new_buy_box_source_type: "online",
  products_info: { title: "فروشنده‌ها", result: [liveOffer, plainOffer] },
};

const detailsUrlFor = (id) => `https://api.torob.com/v4/base-product/details/?search_id=s1&prk=${id}`;

test("product_details carries the buy box and can narrow sellers to guaranteed or TorobPay offers", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  stub((url) => (url.includes("/details/") ? detailsPayload : { results: [], count: 0, next: "" }));

  const all = await run("product_details", { prk: id, details_url: detailsUrlFor(id) });
  assert.equal(all.offer_count, 2);
  assert.equal(all.cheapest_offer.shop_name, "نگاتل");
  assert.equal(all.buy_box.shop_name, "کالامیک");
  assert.equal(all.buy_box.price_toman, 152700000);
  assert.equal(all.buy_box.badge, "ضمانت ترب");
  assert.equal(all.offers[0].shop_notes.length, 0);

  const guaranteed = await run("product_details", { prk: id, details_url: detailsUrlFor(id), guarantee_only: true });
  assert.equal(guaranteed.offer_count, 2, "offer_count still reports every seller Torob sent");
  assert.equal(guaranteed.offers_matching, 1);
  assert.deepEqual(guaranteed.offer_filters_applied, { guarantee_only: true });
  assert.equal(guaranteed.offers.length, 1);
  assert.equal(guaranteed.offers[0].shop_name, "کالامیک");
  assert.equal(guaranteed.cheapest_price_toman, 152700000, "the headline price follows the filtered offers");
  assert.equal(guaranteed.cheapest_offer.shop_name, "کالامیک");
  assert.equal(guaranteed.best_rated_offer.shop_name, "کالامیک");

  const torobpay = await run("product_details", { prk: id, details_url: detailsUrlFor(id), torobpay_only: true });
  assert.equal(torobpay.offers_matching, 1);
  assert.equal(torobpay.offers[0].torobpay_cash_discount_toman, 6130000);

  const installment = await run("product_details", { prk: id, details_url: detailsUrlFor(id), installment_only: true });
  assert.equal(installment.offers_matching, 1);
  assert.equal(installment.offers[0].supports_installment, true);
});

test("a seller filter that matches nothing says so instead of inventing a cheapest offer", async () => {
  const id = "22222222-2222-4222-8222-222222222222";
  stub((url) =>
    url.includes("/details/")
      ? {
          random_key: id,
          name1: "هدفون",
          price: 100000,
          products_info: { result: [{ ...plainOffer }] },
        }
      : { results: [], count: 0, next: "" }
  );
  const out = await run("product_details", { prk: id, details_url: detailsUrlFor(id), guarantee_only: true });
  assert.equal(out.offers_matching, 0);
  assert.deepEqual(out.offers, []);
  assert.equal(out.cheapest_price_toman, null);
  assert.equal(out.cheapest_offer, null);
  assert.equal(out.best_rated_offer, null);
  assert.equal(out.price_spread_toman, null);
  assert.match(out.offers_filter_note, /No seller offer matched/);
});

test("purchase options keep null seller counts null instead of turning them into zero", () => {
  const options = purchaseOptionsOf({
    filters: {
      items: [
        { title: "بدون شمارش", price_str: "از ۱۰۰ تومان", online_shop_display_count: null, offline_shop_display_count: "" },
        { title: "با شمارش", price_str: null, online_shop_display_count: 5, offline_shop_display_count: "۲" },
      ],
    },
  });
  assert.equal(options[0].online_sellers, null);
  assert.equal(options[0].offline_sellers, null);
  assert.equal(options[1].online_sellers, 5);
  assert.equal(options[1].offline_sellers, 2);
});

test("popular cities keep their province id", () => {
  assert.deepEqual(popularCitiesOf([{ id: 392, name: "تهران", province: 8 }]), [
    { id: "392", name: "تهران", province_id: "8" },
  ]);
});

test("threshold free-shipping wording is not unconditional free shipping or a postage fee", () => {
  const [offer] = offersOf({
    products_info: {
      result: [
        {
          shop_name: "فروشگاه شرطی",
          shop_id: 7,
          price: 1000000,
          availability: true,
          postage_fee: "ارسال رایگان از ۱۵٬۰۰۰٬۰۰۰ تومان",
          shipping_badge: { lead: { text: "ارسال رایگان از ۱۵٬۰۰۰٬۰۰۰ تومان", free: true } },
          more_info: { free_shipping: null },
        },
        {
          shop_name: "فروشگاه پرداخت در محل",
          shop_id: 8,
          price: 1100000,
          availability: true,
          more_info: { payment_on_delivery: "امکان پرداخت در محل در آمل با هماهنگی", free_shipping: true },
        },
        {
          shop_name: "فروشگاه بدون اطلاع",
          shop_id: 9,
          price: 1200000,
          availability: true,
          more_info: { payment_on_delivery: "امکان پرداخت در محل ندارد" },
        },
      ],
    },
  });
  // offers are sorted cheapest first
  assert.equal(offer.free_shipping, null);
  assert.equal(offer.postage_fee_toman, null);
  assert.equal(offer.delivered_price_toman, 1000000);
  const cod = offersOf({
    products_info: { result: [{ shop_name: "x", price: 10, availability: true, more_info: { payment_on_delivery: "امکان پرداخت در محل در آمل" } }] },
  })[0];
  assert.equal(cod.payment_on_delivery, true);
  const noCod = offersOf({
    products_info: { result: [{ shop_name: "y", price: 10, availability: true, more_info: { payment_on_delivery: "امکان پرداخت در محل ندارد" } }] },
  })[0];
  assert.equal(noCod.payment_on_delivery, false);
});

test("legacy buy-box strings are used only when the new fields are empty", () => {
  const box = buyBoxOf({
    new_buy_box_button_text: "",
    new_buy_box_button_text2: "",
    new_buy_box_button_link: "",
    buy_box_button_text: "خرید از ارزان‌ترین فروشنده",
    buy_box_price_text: "از ۱۰۰ تا ۲۰۰ تومان",
    buy_box_button_link: BUY_URL,
  });
  // The old wording describes a price, not a shop, so no shop is invented.
  assert.equal(box.shop_name, null);
  assert.equal(box.button_text, "خرید از ارزان‌ترین فروشنده");
  assert.equal(box.buy_url, BUY_URL);
  assert.equal(box.price_toman, 100, "the first number in a range is read as before");
});

test("special_offers remembers its sampler cards and keeps extra banners beside a collection", async () => {
  const collectionId = "44444444-4444-4444-8444-444444444444";
  const extraId = "55555555-5555-4555-8555-555555555555";
  stub((url) => {
    if (url.includes("/special-offers/")) {
      return {
        results: [
          {
            type: 0,
            data: [
              { title: "گروه محصول", description: "توضیح" },
              { title: "بنر کنار گروه", more_info_url: "https://torob.com/special-offers/extra" },
              { title: "بنر بدون لینک", api_url: "https://api.torob.com/v4/ignored" },
            ],
            base_products: [
              {
                random_key: collectionId,
                name1: "محصول نمونه",
                price: 1000,
                web_client_absolute_url: `/p/${collectionId}/`,
                more_info_url: `https://api.torob.com/v4/base-product/details/?search_id=s1&prk=${collectionId}`,
              },
            ],
          },
        ],
      };
    }
    if (url.includes(`/details/`) && url.includes(extraId)) {
      return { random_key: extraId, name1: "محصول از حافظه", price: 5000, products_info: { result: [] } };
    }
    return { random_key: collectionId, name1: "محصول نمونه", price: 1000, products_info: { result: [] } };
  });
  const offers = await run("special_offers", { limit: 5 });
  assert.equal(offers.groups.length, 2, "the extra banner with a torob.com link travels; the api-only one is skipped");
  assert.equal(offers.groups[1].title, "بنر کنار گروه");
  assert.equal(offers.groups[0].products[0].prk, collectionId);
  // The card was remembered, so product_details on the bare prk resolves it
  // without the caller echoing details_url back.
  const details = await run("product_details", { prk: collectionId });
  assert.equal(details.prk, collectionId);
  assert.equal(details.name_fa, "محصول نمونه");

  const boxDetails = await run("product_details", { prk: extraId });
  // The details stub also answered the alias id, proving the prk-only path was used.
  assert.equal(boxDetails.prk, extraId);
});

test("a challenge on the id-only probe stays a challenge, not a missing-product error", async () => {
  const id = "33333333-3333-4333-8333-333333333333";
  stub(() => new Response("<html>arcaptcha</html>", { status: 490, headers: { "content-type": "text/html" } }));
  await assert.rejects(() => run("product_details", { prk: id }), /bot challenge/i);
});
