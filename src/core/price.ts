// The price tools: Torob's chart, its change feed and the freshness timestamp.

import { TTL } from "../config.js";
import { cached } from "../cache.js";
import { torobGet } from "../http.js";
import { num, short, str } from "../normalize.js";
import { confirmedPrk, type ProductDetailsOptions } from "./details.js";

export interface PricePoint {
  /** Torob's own label for that point, e.g. "۲۶ مرداد ۱۴۰۵". */
  date: string;
  value: number;
}

export interface PriceSeries {
  /** Torob's own series name, e.g. "میانگین قیمت" or "کمترین قیمت". */
  label: string;
  color: string | null;
  points: PricePoint[];
  latest: PricePoint | null;
  lowest: PricePoint | null;
  highest: PricePoint | null;
}

export interface PriceChart {
  series: PriceSeries[];
  /** How many dated points Torob charts in total, before our own window. */
  points_available: number;
  window: { from: string | null; to: string | null; points: number };
}

// A chart point is {val, i}: the index is what ties it to its label, because
// the series is sparse in places. Matching on array position instead of `i`
// would shift every date by however many points are missing.
function pointsOf(entries: unknown, labels: string[]): PricePoint[] {
  const list = Array.isArray(entries) ? entries : [];
  const points: { i: number; point: PricePoint }[] = [];
  for (const entry of list) {
    const i = Math.round(num((entry as { i?: unknown } | null)?.i, NaN));
    const value = num((entry as { val?: unknown } | null)?.val, NaN);
    const label = Number.isFinite(i) ? labels[i] : undefined;
    if (!Number.isFinite(value) || !label) continue;
    points.push({ i, point: { date: label, value: Math.round(value) } });
  }
  points.sort((a, b) => a.i - b.i);
  return points.map((p) => p.point);
}

/** Project Torob's chart, keeping only the last `limit` points. */
export function priceChartOf(raw: unknown, limit: number): PriceChart {
  const labels = Array.isArray((raw as any)?.labels) ? ((raw as any).labels as unknown[]).map((l) => str(l).trim()) : [];
  const dataSets = Array.isArray((raw as any)?.dataSets) ? ((raw as any).dataSets as any[]) : [];
  const series: PriceSeries[] = [];
  let available = 0;
  for (const set of dataSets) {
    const all = pointsOf(set?.entries, labels);
    available = Math.max(available, all.length);
    const points = all.slice(Math.max(0, all.length - limit));
    if (!points.length) continue;
    const byValue = [...points].sort((a, b) => a.value - b.value);
    series.push({
      label: short(set?.label, 60) ?? "series",
      color: short(set?.color, 20),
      points,
      latest: points[points.length - 1] ?? null,
      lowest: byValue[0] ?? null,
      highest: byValue[byValue.length - 1] ?? null,
    });
  }
  const longest = series.reduce<PriceSeries | null>((a, b) => (a && a.points.length >= b.points.length ? a : b), null);
  return {
    series,
    points_available: available,
    window: {
      from: longest?.points[0]?.date ?? null,
      to: longest?.points[longest.points.length - 1]?.date ?? null,
      points: longest?.points.length ?? 0,
    },
  };
}

/** One entry of Torob's own price-change feed for a product. */
export interface PriceChange {
  title: string;
  description: string | null;
  time_ago: string | null;
}

export function priceChangesOf(raw: unknown, limit: number): { count: number; changes: PriceChange[] } {
  const results = Array.isArray((raw as any)?.results) ? ((raw as any).results as any[]) : [];
  const changes: PriceChange[] = [];
  for (const row of results) {
    const title = short(row?.title, 120);
    if (!title) continue;
    changes.push({
      title,
      description: short(row?.description, 200),
      time_ago: short(row?.timeago, 40),
    });
    if (changes.length >= limit) break;
  }
  return { count: Math.max(0, Math.round(num((raw as any)?.count, changes.length))), changes };
}

export interface PriceChangesResult {
  /** How many changes Torob has on record for this product. */
  count: number;
  changes: PriceChange[];
}

/**
 * Torob's own price chart for a product: dated points (denser near today), each
 * series carrying its own label ("میانگین قیمت", "کمترین قیمت"). The upstream
 * call takes only the prk; the site adds a timestamp to defeat its CDN, which
 * this server deliberately does not do.
 */
export async function productPriceChart(
  prkInput: string,
  pointsLimit: number,
  opts?: ProductDetailsOptions
): Promise<PriceChart> {
  const prk = await confirmedPrk(prkInput, opts);
  const raw = await cached(`ch:${prk}`, TTL.chart, () =>
    torobGet<unknown>(`/v4/base-product/price-chart/?prk=${encodeURIComponent(prk)}`)
  );
  return priceChartOf(raw, pointsLimit);
}

/** Torob's own feed of price changes for one product, newest first. */
export async function productPriceChanges(
  prkInput: string,
  limit: number,
  opts?: ProductDetailsOptions
): Promise<PriceChangesResult> {
  const prk = await confirmedPrk(prkInput, opts);
  const raw = await cached(`pc:${prk}:${limit}`, TTL.changes, () =>
    torobGet<unknown>(`/v4/base-product/price-history/?prk=${encodeURIComponent(prk)}&page=0&size=${limit}`)
  );
  return priceChangesOf(raw, limit);
}

/** When Torob last changed this product's prices, as its own timestamp. */
export async function productLastModified(prkInput: string, opts?: ProductDetailsOptions): Promise<string | null> {
  const prk = await confirmedPrk(prkInput, opts);
  const raw = (await cached(`lm:${prk}`, TTL.freshness, () =>
    torobGet<unknown>(`/v4/base-product/last-modified-date/?prk=${encodeURIComponent(prk)}`)
  )) as { last_modified_date?: unknown };
  return short(raw?.last_modified_date, 40);
}
