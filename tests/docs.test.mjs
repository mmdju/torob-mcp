// Documentation is part of the product: an agent and a human both read it. These
// gates keep the tool list, the counts and the wording from drifting away from
// the code again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOLS } from "../dist/tools.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const README = read("../README.md");
const README_FA = read("../README_FA.md");
const TOOLS_DOC = read("../docs/tools.md");
const ARCH = read("../docs/architecture.md");
const SECURITY = read("../SECURITY.md");
const CARD_TYPES = read("../docs/card.d.ts");
const SAMPLES = read("../examples/sample-calls.md");
const CHANGELOG = read("../CHANGELOG.md");

test("every tool is documented in both readmes and the tool reference", () => {
  for (const tool of TOOLS) {
    for (const [name, text] of [
      ["README.md", README],
      ["README_FA.md", README_FA],
      ["docs/tools.md", TOOLS_DOC],
    ]) {
      assert.ok(text.includes(tool.name), `${name} does not mention tool '${tool.name}'`);
    }
  }
});

test("the documentation counts sixteen tools, not fourteen", () => {
  assert.match(README, /\b16 tools\b/i);
  assert.match(README_FA, /۱۶ ابزار/);
  assert.match(TOOLS_DOC, /\b16 tools\b/i);
  assert.match(ARCH, /\b16 tools\b/i);
  for (const [name, text] of [
    ["README.md", README],
    ["README_FA.md", README_FA],
    ["docs/tools.md", TOOLS_DOC],
    ["docs/architecture.md", ARCH],
  ]) {
    assert.doesNotMatch(text, /\b14 tools\b|\bfourteen tools\b|چهارده ابزار|۱۴ ابزار/, `${name} still says 14 tools`);
  }
});

test("no merge markers or stale chart wording survive in the docs", () => {
  for (const [name, text] of [
    ["README.md", README],
    ["README_FA.md", README_FA],
    ["docs/tools.md", TOOLS_DOC],
    ["docs/architecture.md", ARCH],
    ["SECURITY.md", SECURITY],
    ["examples/sample-calls.md", SAMPLES],
    ["CHANGELOG.md", CHANGELOG],
  ]) {
    assert.doesNotMatch(text, /^(<{7}|={7}|>{7})/m, `${name} contains a merge conflict marker`);
  }
  for (const [name, text] of [
    ["README.md", README],
    ["README_FA.md", README_FA],
    ["docs/tools.md", TOOLS_DOC],
    ["docs/architecture.md", ARCH],
    ["SECURITY.md", SECURITY],
    ["examples/sample-calls.md", SAMPLES],
  ]) {
    assert.doesNotMatch(text, /month-by-month|monthly points|monthly going back/i, `${name} has stale chart wording`);
  }
});

test("the response types mention the 0.6.0 Torob signals", () => {
  for (const field of ["buy_box", "torobpay_cash_discount_toman", "shipping_methods", "shop_notes", "installment_plans", "SpecialOfferEntry"]) {
    assert.ok(CARD_TYPES.includes(field), `docs/card.d.ts is missing '${field}'`);
  }
});
