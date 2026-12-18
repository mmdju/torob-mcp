// Product-id and details-URL helpers shared by the projection layer.

import { upstreamBaseUrl, upstreamUrlFor } from "../http.js";
import { str } from "../normalize.js";

// Torob's details endpoint, and nothing else: the tool layer accepts a URL from
// the caller, so this is the gate that keeps a caller-supplied string from
// pointing a fetch somewhere else.
const DETAILS_HOST = "api.torob.com";
const DETAILS_PATH = "/v4/base-product/details/";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * A URL only when it is one of Torob's exact details URLs, otherwise null.
 * A relay-hosted details URL handed out by this server (when TOROB_API_BASE is
 * set) is accepted too and normalised back to the canonical api.torob.com URL;
 * the fetch layer maps it onto the relay again.
 */
export function detailsUrlOf(v: unknown): string | null {
  const raw = str(v).trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.port || parsed.username || parsed.password) return null;
  if (parsed.hostname === DETAILS_HOST) {
    return parsed.pathname === DETAILS_PATH ? parsed.toString() : null;
  }
  try {
    const base = new URL(upstreamBaseUrl());
    const basePath = base.pathname.replace(/\/+$/, "");
    if (parsed.origin === base.origin && parsed.pathname === `${basePath}${DETAILS_PATH}`) {
      const canonical = new URL(`https://${DETAILS_HOST}${DETAILS_PATH}`);
      canonical.search = parsed.search;
      return canonical.toString();
    }
  } catch {
    /* not a relay URL */
  }
  return null;
}

/** The details URL a caller receives: canonical, or on the configured relay. */
export function publicDetailsUrl(v: unknown): string | null {
  const canonical = detailsUrlOf(v);
  return canonical ? upstreamUrlFor(canonical) : null;
}

// The id inside a details URL, when the URL carries one. A caller passes a prk
// and a details_url together, and the two have to name the same product: the
// prk is what the question is about, so a URL that belongs to another id is
// refused instead of being opened.
export function prkInUrl(url: string): string | null {
  try {
    const value = new URL(url).searchParams.get("prk");
    return value ? value.trim() : null;
  } catch {
    return null;
  }
}

// The caller may hand us a bare id, a /p/<id>/ path, or a full torob.com URL.
// An agent that read an id out of a link should not have to parse it out.
export function idFrom(source: string): string {
  const wanted = source.trim();
  const m = wanted.match(new RegExp(`/p/(${UUID_RE.source})`)) ?? wanted.match(UUID_RE);
  return (m?.[1] ?? wanted).trim();
}
