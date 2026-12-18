// Projection layer public API.
//
// The implementation is split under ./core/ by concern (cards, offers, search,
// details, filters, price, shops, guide, places, content). This file re-exports
// the same surface the server and the test suite import from "./project.js".

export type { RawOffer, RawProduct, RawSearch } from "./core/raw.js";
export * from "./core/ids.js";
export * from "./core/state.js";
export * from "./core/cards.js";
export * from "./core/offers.js";
export * from "./core/product-content.js";
export * from "./core/filters.js";
export * from "./core/search.js";
export * from "./core/details.js";
export * from "./core/content.js";
export * from "./core/price.js";
export * from "./core/shops.js";
export * from "./core/guide.js";
export * from "./core/places.js";
