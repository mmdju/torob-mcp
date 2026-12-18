// Torob's own product guide ("راهنمای جامع محصول"), read as headings and text.

import { ATTRIBUTION, TTL } from "../config.js";
import { cached } from "../cache.js";
import { torobGet } from "../http.js";
import { short, str } from "../normalize.js";
import { confirmedPrk, type ProductDetailsOptions } from "./details.js";

export interface GuideSection {
  /** Torob's own heading, e.g. "نقاط قوت"; null for text before the first one. */
  heading: string | null;
  text: string;
}

export interface ProductGuide {
  prk: string;
  /** The product's name as the guide titles it. */
  title: string | null;
  sections: GuideSection[];
  /** How many characters the whole guide holds, before the requested cap. */
  text_length: number;
  truncated: boolean;
  /** The product page, where this guide is rendered. */
  guide_url: string;
  attribution: string;
}

// h1 is the product's name - the same string the payload carries as `name1` -
// so it is read as a title and stripped out, while h2-h4 are the article's own
// sections (measured live: معرفی محصول، مشخصات، نقاط قوت، نقاط ضعف …).
const GUIDE_HEADING_RE = /<(h[2-4])[^>]*>([\s\S]*?)<\/\1>/gi;
const GUIDE_H1_RE = /<h1[^>]*>([\s\S]*?)<\/h1>/i;

// A small, deliberately narrow HTML reader: no dependency, and it never returns
// markup to a caller.
const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  // The joiners are written by code point: a literal one is invisible in an
  // editor and does not survive a copy.
  zwnj: String.fromCharCode(0x200c),
  zwj: String.fromCharCode(0x200d),
  "#39": "'",
  "#x27": "'",
};

function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&([a-z0-9#x]+);/gi, (m, name: string) => HTML_ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function capText(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, Math.max(1, n - 3)).trimEnd()}...` : s;
}

/** Project Torob's guide into headings and text. Markup never reaches the caller. */
export function guideOf(raw: unknown): { title: string | null; sections: GuideSection[]; text_length: number } {
  const json = (raw ?? {}) as { data_html?: unknown; name1?: unknown };
  const html = str(json.data_html);
  const h1 = short(plainText(str(html.match(GUIDE_H1_RE)?.[1])), 160);
  const title = short(json.name1, 160) ?? h1;
  if (!html) return { title, sections: [], text_length: 0 };
  const body = html.replace(/<h1[^>]*>[\s\S]*?<\/h1>/gi, "");
  const found = [...body.matchAll(GUIDE_HEADING_RE)];
  const sections: GuideSection[] = [];
  const before = plainText(found.length ? body.slice(0, found[0].index ?? 0) : body);
  if (before) sections.push({ heading: null, text: before });
  for (let i = 0; i < found.length; i++) {
    const heading = short(plainText(str(found[i][2])), 120);
    const from = (found[i].index ?? 0) + found[i][0].length;
    const to = i + 1 < found.length ? found[i + 1].index ?? body.length : body.length;
    const text = plainText(body.slice(from, to));
    if (!heading && !text) continue;
    sections.push({ heading, text });
  }
  const text_length = sections.reduce((n, s) => n + s.text.length, 0);
  return { title, sections, text_length };
}

/** The guide for one product, in text. */
export async function productGuide(
  prkInput: string,
  maxChars: number,
  opts?: ProductDetailsOptions
): Promise<ProductGuide> {
  const prk = await confirmedPrk(prkInput, opts);
  const raw = await cached(`gd:${prk}`, TTL.guide, () =>
    torobGet<unknown>(`/v4/base-product/wiki/?prk=${encodeURIComponent(prk)}`)
  );
  const { title, sections, text_length } = guideOf(raw);
  const cap = Math.min(Math.max(1, maxChars), 8000);
  const out: GuideSection[] = [];
  let used = 0;
  let truncated = false;
  for (const section of sections) {
    if (used >= cap) {
      truncated = true;
      break;
    }
    const text = capText(section.text, cap - used);
    used += text.length;
    if (text.length < section.text.length) truncated = true;
    out.push({ heading: section.heading, text });
  }
  return {
    prk,
    title,
    sections: out,
    text_length,
    truncated,
    guide_url: `https://torob.com/p/${prk}/`,
    attribution: ATTRIBUTION,
  };
}
