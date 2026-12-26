// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, type CheckResult } from "@veriguard/detect/scamDetector";

// The brand-in-hostname rule scores +20 by itself when a listed brand appears
// glued into a hostname ("amazonsupport.tk"). It judges each entry alone, so a
// short entry inside a longer entry's label read that brand's real site as a
// squat of the short one: "nbn" inside nbnco.com.au (NBN Co), "esb" inside
// esbnetworks.ie (ESB Networks), "dunnes" inside dunnesstores.com (Dunnes
// Stores). A genuine text giving the brand's real address scored
// 20/suspicious on that row alone.
//
// These texts give the address without a scheme, so no "Contains link" row
// scores and the hostname row is the only thing that can: 20 when the rule
// fires, 0 when it does not. Written out as a link, the address scores +15,
// which also settles the brand mention, so a scheme would blur what is being
// tested here.
//
// Every "main" figure below was probed 2026-12-02 against main at 360c518.

/** The brand-mention row, under either of its two wordings. */
const brandRow = (r: CheckResult) => r.signals?.find((s) => /well-known company/.test(s.text));

/** The hostname rule did not fire: the mention is the unscored note. */
function expectNoSquat(r: CheckResult, text: string) {
  expect(brandRow(r)?.points, text).toBe(0);
  expect(brandRow(r)?.text, text).toMatch(/^Mentions a well-known company, and nothing else looks unusual/);
  expect(r.score, text).toBe(0);
  expect(r.verdict, text).toBe("safe");
}

/** The hostname rule fired, and nothing else in the text scores. */
function expectSquat(r: CheckResult, text: string) {
  expect(brandRow(r)?.points, text).toBe(20);
  expect(brandRow(r)?.text, text).toMatch(/^Says it's from a well-known company/);
  expect(r.score, text).toBe(20);
}

describe("a short brand entry does not read a longer entry's own site as a squat", () => {
  it("leaves genuine NBN Co texts safe", () => {
    // main: 20/suspicious each. "nbn" is a word-list entry, "nbn co" and
    // "nbnco" own the nbnco label.
    for (const text of [
      "NBN Co: your new service is ready. Details at www.nbnco.com.au/connect",
      "nbn: your connection is ready. See nbnco.com.au for setup help.",
      "NBN Co: a technician will visit on 12 December. Questions? Email support@nbnco.com.au",
      "NBN Co: your new service is ready. Details at www.nbnco.com.au.",
      "NBN Co: check your address at nbn-check.nbnco.com.au/address",
    ]) {
      expectNoSquat(checkSms(text, undefined, "AU"), text);
    }
  });

  it("leaves the two IE pairs safe as well", () => {
    // main: 20/suspicious each — "esb" inside esbnetworks.ie, "dunnes" inside
    // dunnesstores.com.
    for (const text of [
      "ESB Networks: a planned power outage is scheduled for your area on 12 December. Details at www.esbnetworks.ie",
      "Dunnes Stores: your order is ready for collection. Details at www.dunnesstores.com",
    ]) {
      expectNoSquat(checkSms(text, undefined, "IE"), text);
    }
  });
});

describe("lookalikes keep the hostname row", () => {
  it("still flags a brand bolted onto someone else's domain", () => {
    // main: 20 each, unchanged. Each host's registrable label is the
    // squatter's — "nbn-billing", "mynbn", "secure-pay", "nbnco-support" —
    // not an entry.
    for (const [region, text] of [
      ["AU", "NBN Co: your new service is ready. Details at nbn-connect.com/setup"],
      ["AU", "NBN Co: your new service is ready. Details at nbn-billing.com"],
      ["AU", "NBN Co: your new service is ready. Details at mynbn.net/setup"],
      ["AU", "NBN Co: your new service is ready. Details at nbnco.com.au.secure-pay.net"],
      ["AU", "NBN Co: your new service is ready. Details at nbnco-support.net"],
      ["IE", "ESB Networks: a planned power outage is scheduled for your area on 12 December. Details at esb-outages.com"],
      ["IE", "Dunnes Stores: your order is ready for collection. Details at dunnes-orders.com"],
    ] as const) {
      expectSquat(checkSms(text, undefined, region), text);
    }
  });

  it("holds the own site to the suffixes the region's brands register on", () => {
    // main: 20. The label is an entry, but .tk is not an AU brand suffix.
    const text = "NBN Co: your new service is ready. Details at nbnco.tk";
    expectSquat(checkSms(text, undefined, "AU"), text);
  });

  it("reads the host, not text that only looks like one", () => {
    // main: 20 each. The real domain appears in each, but as a path, a query
    // value, the start of a longer host behind an encoded dot, a userinfo
    // prefix, or an email's local part — never as the site itself.
    for (const text of [
      "NBN Co: your new service is ready. Details at secure-pay.net/nbnco.com.au",
      "NBN Co: your new service is ready. Details at secure-pay.net/r?u=nbnco.com.au",
      "NBN Co: your new service is ready. Details at nbnco.com.au%2esecure-pay.net",
      "NBN Co: your new service is ready. Details at www.nbnco.com.au@secure-pay.net",
      "NBN Co: your new service is ready. Questions? Email nbnco.com.au@gmail.com",
    ]) {
      expectSquat(checkSms(text, undefined, "AU"), text);
    }
  });

  it("reads past the real domain when the host carries on in another script", () => {
    // main: 45. The Cyrillic "а" makes the host longer than the ASCII run read
    // out of it; other rules score the mixed script too.
    const text = "NBN Co: your new service is ready. Details at nbnco.com.auа.net";
    const r = checkSms(text, undefined, "AU");
    expect(brandRow(r)?.points).toBe(20);
    expect(brandRow(r)?.text).toMatch(/^Says it's from a well-known company/);
    expect(r.verdict).toBe("likely_scam");
  });

  it("needs every occurrence on an own site, not just one", () => {
    // main: 20 each. The real host does not excuse a squat beside it.
    for (const text of [
      "NBN Co: your new service is ready. Details at www.nbnco.com.au or nbn-connect.com",
      "NBN Co: details at www.nbnco.com.au or pay at nbn-billing.com",
    ]) {
      expectSquat(checkSms(text, undefined, "AU"), text);
    }
  });

  it("keeps scoring the same lookalikes written out as links", () => {
    // main: 35 each. The link also scores here, so this pins the outcome
    // rather than the rule.
    for (const text of [
      "NBN Co: your service will be disconnected today. Pay at https://nbn-billing.com/pay",
      "NBN Co: your service will be disconnected today. Pay at https://mynbn.net/pay",
      "NBN Co: your service will be disconnected today. Pay at https://nbnco.com.au.evil.tk/pay",
      "NBN Co: your service will be disconnected today. Pay at https://nbnco-support.top/pay",
    ]) {
      const r = checkSms(text, undefined, "AU");
      expect(brandRow(r)?.points, text).toBe(20);
      expect(r.score, text).toBe(35);
    }
  });
});
