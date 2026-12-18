// The per-isolate product memory and the Worker's waitUntil queue.
//
// Two different lifetimes live here:
//   - detailUrls: what this isolate learned from a search row (fast path only).
//   - the shared store (store.ts): what another isolate or the next local run
//     can read (product name + details URL, and the wall marker).
//
// Writes that have to outlive a Worker response are queued and drained by the
// request dispatch through its own ExecutionContext. A global "current context"
// would be overwritten by a concurrent request and drop the first call's writes.

import { cacheSet as cachePut, cachedGet } from "../cache.js";
import { short, str } from "../normalize.js";
import { storeGet, storeSet } from "../store.js";
import { detailsUrlOf } from "./ids.js";
import type { RawProduct } from "./raw.js";

export interface WaitUntil {
  waitUntil(promise: Promise<unknown>): void;
}

const detailUrls = new Map<string, { url: string; name: string | null }>();
const DETAIL_URL_MEMORY = 500;

let waitUntilEnabled = false;

export function setWaitUntilEnabled(value: boolean): void {
  waitUntilEnabled = value;
}

const pendingWrites = new Set<Promise<unknown>>();

/** Everything queued since the last drain, and nothing after it. */
export function takePendingWrites(): Promise<unknown>[] {
  const out = [...pendingWrites];
  pendingWrites.clear();
  return out;
}

export function keepAlive(promise: Promise<unknown>): void {
  // A rejected write must never become an unhandled rejection: this layer can
  // only ever save or cost one extra upstream request.
  const guarded = promise.catch(() => undefined);
  if (!waitUntilEnabled) return;
  pendingWrites.add(guarded);
}

function rememberResolved(prk: string, url: string, name: string | null): void {
  if (detailUrls.size >= DETAIL_URL_MEMORY) {
    const oldest = detailUrls.keys().next();
    if (!oldest.done) detailUrls.delete(oldest.value);
  }
  detailUrls.set(prk, { url, name });
}

export function rememberDetailUrl(row: RawProduct): void {
  const prk = str(row.random_key).trim();
  if (!prk) return;
  const name = short(row.name1, 160);
  const url = detailsUrlOf(row.more_info_url);
  // A row that carries only half of the name-and-URL pair must not wipe the
  // half this isolate already knows: the synthetic row a caller's details_url
  // becomes has no name, and a search row with a broken link has no usable URL.
  const known = detailUrls.get(prk);
  const mergedName = name ?? known?.name ?? null;
  const mergedUrl = url ?? known?.url ?? "";
  rememberResolved(prk, mergedUrl, mergedName);
  if (mergedName) {
    keepAlive(cacheSet(prk, { name: mergedName, ...(mergedUrl ? { url: mergedUrl } : {}) }, REMEMBERED_TTL_SECONDS));
  }
}

export const REMEMBERED_TTL_SECONDS = 24 * 60 * 60;

export async function cacheGet(key: string): Promise<unknown | undefined> {
  return storeGet<unknown>(`product/${key}`);
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  await storeSet(`product/${key}`, value, ttlSeconds);
}

// Kept for callers that need to file a validated payload directly (the id-only
// probe stores after checking the id in the answer).
export function cachePutRaw(key: string, value: unknown, ttlMs: number): void {
  cachePut(`d:${key}`, value, ttlMs);
}

export function cachedRawDetails(prk: string): RawProduct | undefined {
  return cachedGet<RawProduct>(`d:${prk}`);
}

// What one isolate learned from a search row, read back: the product's name and
// the details URL that row came with. The in-process map is the fast path; the
// per-colo cache is what a *different* isolate can still read.
export async function rememberedInfo(prk: string): Promise<{ name: string | null; url: string | null }> {
  const local = detailUrls.get(prk);
  if (local) return { name: local.name, url: local.url || null };
  const shared = (await cacheGet(prk)) as { name?: string; url?: string } | undefined;
  if (!shared) return { name: null, url: null };
  const name = short(shared.name, 160);
  const url = detailsUrlOf(shared.url);
  if (url || name) {
    rememberResolved(prk, url ?? "", name);
  }
  return { name, url };
}
