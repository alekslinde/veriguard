// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, type CheckResult } from "@veriguard/detect/scamDetector";

// A brand mention is deferred: naming the brand is what a genuine text from it
// does, so the row scores only once something ELSE scores. A link counted as
// that something — including a link to the brand's own site, which is exactly
// what the genuine text contains. So a real shipping notice was told to verify
// "not via any link in this message" about a message whose only link was the
// official site, at the same score as a lookalike.
//
// The link still scores as a link (+15). It just may not settle the brand row
// when it is the brand's own site; anything else that scores still does.
//
// Every "main" figure below was probed 2026-12-02 against main at a0acedb.

/** The brand-mention row, under either of its two wordings. */
const brandRow = (r: CheckResult) => r.signals?.find((s) => /well-known company/.test(s.text));
const agencyFlag = (r: CheckResult) => r.flags.find((f) => /government agency/i.test(f));

/** Brand named, own-site link, nothing else: the link may not settle it. */
function expectUncorroborated(r: CheckResult, text: string) {
  expect(brandRow(r)?.points, text).toBe(0);
  expect(brandRow(r)?.text, text).toMatch(/^Mentions a well-known company, and nothing else looks unusual/);
  expect(r.score, text).toBe(15);
  expect(r.verdict, text).toBe("safe");
}

/** Brand row settled by evidence — the lookalike and corroborated cases. */
function expectBrandScored(r: CheckResult, text: string) {
  expect(brandRow(r)?.points, text).toBe(20);
  expect(brandRow(r)?.text, text).toMatch(/^Says it's from a well-known company/);
  expect(r.verdict, text).not.toBe("safe");
}

describe("a brand's own-site link does not corroborate its own mention (SMS)", () => {
  it("leaves genuine own-site texts safe", () => {
    // main: 35/suspicious each — the link (+15) settling the brand row (+20).
    // EasyPark scored 15 until the brand joined the AU list, then 35.
    for (const text of [
      "Amazon: your order has shipped. Track it at https://www.amazon.com.au/orders",
      "DoorDash: your order is on the way. Track it at https://www.doordash.com/orders",
      "EasyPark ANZ: Your receipt for parking in zone 1234 is available at https://easypark.com.au/receipts",
    ]) {
      expectUncorroborated(checkSms(text, undefined, "AU"), text);
    }
  });

  it("accepts the bare domain, a second own-site link, and a fully-qualified root dot", () => {
    // main: 35 each.
    for (const text of [
      "Amazon: your order has shipped. Track it at https://amazon.com.au/orders",
      "Amazon: your order has shipped. Track it at https://www.amazon.com.au/orders or manage it at https://amazon.com/your-account",
      "Amazon: your order has shipped. Track it at https://www.amazon.com.au./orders",
    ]) {
      expectUncorroborated(checkSms(text, undefined, "AU"), text);
    }
  });

  it("keeps the exemption when the brand is named only by the link itself", () => {
    // The brand row fires on the hostname here, so there is no prose name to
    // check the link against — the agency rule makes the same allowance.
    const text = "Your order has shipped. Track it at https://www.amazon.com.au/orders";
    expectUncorroborated(checkSms(text, undefined, "AU"), text);
  });

  it("reads a multi-word name, and a short boundary-matched one, as the label it owns", () => {
    // main: 35 each. "uber eats" owns ubereats.com; "agl" and "ee" are
    // word-list brands, and "ee" is short enough that only its exact label
    // may count.
    for (const [region, text] of [
      ["AU", "Uber Eats: your order is on its way. Track it at https://www.ubereats.com/orders"],
      ["AU", "AGL: your bill is ready. View it at https://www.agl.com.au/bill"],
      ["GB", "EE: your bill is ready. View it at https://ee.co.uk/my-ee"],
    ] as const) {
      expectUncorroborated(checkSms(text, undefined, region), text);
    }
  });

  it("accepts an email address on the brand's own domain", () => {
    // main: 35.
    const text = "Amazon: your order has shipped. Track it at https://www.amazon.com.au/orders or email help@amazon.com.au";
    expectUncorroborated(checkSms(text, undefined, "AU"), text);
  });
});

describe("lookalikes keep scoring", () => {
  it("still flags the brand bolted onto someone else's domain", () => {
    // main: 55, 55, 55 and 35. Caught by the hostname rule, which this change
    // does not touch — pinned so the two rules cannot drift into each other.
    for (const text of [
      "Amazon: your order has shipped. Track it at https://amazon.com.au.evil.tk/orders",
      "Amazon: your order has shipped. Track it at https://amazon-support.tk/orders",
      "Amazon: your order has shipped. Track it at https://myamazon.net/orders",
      "EasyPark ANZ: Your receipt for parking in zone 1234 is available at https://easypark-au-billing.com/receipts",
    ]) {
      expectBrandScored(checkSms(text, undefined, "AU"), text);
    }
  });

  it("is stricter about 'own site' than the hostname rule's regex", () => {
    // The hostname rule's own-domain regex reads both of these as Amazon's
    // site: it takes any one or two labels after the brand as a suffix. The
    // exemption asks the Public Suffix List instead (evil.tk is the registrable
    // domain of the second) and holds the suffix to the ones the region's
    // brands register on (.tk is not one of them).
    //
    // main: 35 for amazon.tk, held there by its link alone — nothing else in
    // the message scores, and the link check stays under its own threshold —
    // and 55 for amazon.evil.tk.
    for (const text of [
      "Amazon: your order has shipped. Track it at https://amazon.tk/orders",
      "Amazon: your order has shipped. Track it at https://amazon.evil.tk/orders",
    ]) {
      expectBrandScored(checkSms(text, undefined, "AU"), text);
    }
  });

  it("parses the host rather than reading the text before it", () => {
    // main: 35. The host here is evil.tk; "www.amazon.com.au" is a userinfo
    // prefix.
    const text = "Amazon: your order has shipped. Track it at https://www.amazon.com.au@evil.tk/orders";
    expectBrandScored(checkSms(text, undefined, "AU"), text);
  });

  it("refuses an open redirect on the brand's own host", () => {
    // main: 35. The destination is the parameter, not the host.
    const text = "Amazon: your order has shipped. Track it at https://www.amazon.com.au/redirect?url=https://evil.tk/x";
    expectBrandScored(checkSms(text, undefined, "AU"), text);
  });

  it("requires EVERY link to be the brand's own, not just one", () => {
    // main: 35. The padding evasion: a real link beside the payload.
    const text = "Amazon: your order has shipped. Track it at https://www.amazon.com.au/orders or https://amazon-track.top/x";
    expectBrandScored(checkSms(text, undefined, "AU"), text);
  });

  it("counts a link without a scheme, and an email address, as a link", () => {
    // main: 35 each, held there by the link alone. The hostname rule tests the
    // whole message, so the real host anywhere in it disarms that rule for
    // every other host — the link was the only thing still scoring these.
    for (const text of [
      "Amazon: your order has shipped. Track it at https://www.amazon.com.au/orders or amazon-track.top/x",
      "Amazon: your order has shipped. Track it at https://www.amazon.com.au/orders or secure-verify.top/login",
      "Amazon: your order has shipped. Questions? Email support@amazon-help.tk or see https://www.amazon.com.au/orders",
      "Amazon: refund ready at https://www.amazon.com.au/orders - reply to amazonrefunds.au@gmail.com",
    ]) {
      expectBrandScored(checkSms(text, undefined, "AU"), text);
    }
  });

  it("does not let one brand's text launder through another brand's site", () => {
    // main: 35. The link must not contradict the brand the prose names.
    const text = "DoorDash: your order is on the way. Track it at https://www.amazon.com.au/orders";
    expectBrandScored(checkSms(text, undefined, "AU"), text);
  });
});

describe("other evidence still corroborates on an own-site text", () => {
  it("still flags urgency or a credential request beside the brand's own link", () => {
    // main: 65, 50 and 65 — unchanged, because urgency and the ask score on
    // their own and settle the brand row without the link.
    for (const text of [
      "Amazon: your account has been suspended. Act now to restore it at https://www.amazon.com.au/account",
      "Amazon: confirm your password and card details at https://www.amazon.com.au/account",
      "EasyPark ANZ: your account will be suspended within 24 hours. Confirm your card details at https://easypark.com.au/account",
    ]) {
      const r = checkSms(text, undefined, "AU");
      expectBrandScored(r, text);
      expect(r.verdict, text).toBe("likely_scam");
    }
  });

  it("still flags a call-back prompt beside the brand's own link", () => {
    // main: 65.
    const text = "Amazon: we noticed unusual activity. Call us now on 1800 123 456 or visit https://www.amazon.com.au/account";
    const r = checkSms(text, undefined, "AU");
    expectBrandScored(r, text);
    expect(r.verdict).toBe("likely_scam");
  });

  it("keeps the link as corroboration when the text also gives a number to call", () => {
    // main: 35 each. The callback composite stands down for any message with a
    // link, and "call 1800 … to cancel" is not a call-back prompt in the
    // generic rule's wording — so the link is all that holds the first lure.
    // A real site vouches for nothing about the number beside it.
    for (const text of [
      "Amazon: An order of $499.00 has been placed on your account. If this wasn't you, call 1800 123 456 to cancel. Details: https://www.amazon.com.au/orders",
      "Amazon: your order has shipped. Track it at https://www.amazon.com.au/orders or ring 1800 123 456",
    ]) {
      expectBrandScored(checkSms(text, undefined, "AU"), text);
    }
  });
});

describe("postal operators, which GB, US, NZ and IE list as brand AND agency", () => {
  const ownSite = [
    ["GB", "Royal Mail: your parcel is out for delivery today. Track it at https://www.royalmail.com/track-your-item"],
    ["US", "USPS: your package is out for delivery today. Track it at https://tools.usps.com/go/TrackConfirmAction"],
    ["NZ", "NZ Post: your parcel is out for delivery today. Track it at https://www.nzpost.co.nz/tools/tracking"],
    ["IE", "An Post: your parcel is out for delivery today. Track it at https://www.anpost.com/tracking"],
  ] as const;

  it("leaves a genuine tracking text safe in all four packs", () => {
    // main: 35 in each. The agency row already stood down — the site is on
    // legitDomains — so the brand row settled by the link was the whole flag.
    for (const [region, text] of ownSite) {
      const r = checkSms(text, undefined, region);
      expect(agencyFlag(r), text).toBeFalsy();
      expectUncorroborated(r, text);
    }
  });

  it("still flags a postal lookalike in all four packs", () => {
    // main: 95, 75, 95 and 95.
    for (const [region, text] of [
      ["GB", "Royal Mail: your parcel is out for delivery today. Track it at https://www.royalmail-redelivery.com/track"],
      ["US", "USPS: your package is out for delivery today. Track it at https://usps.com.track-parcel.top/go"],
      ["NZ", "NZ Post: your parcel is out for delivery today. Track it at https://nzpost-redelivery.co.nz/track"],
      ["IE", "An Post: your parcel is out for delivery today. Track it at https://anpost-ie.com/tracking"],
    ] as const) {
      const r = checkSms(text, undefined, region);
      expect(brandRow(r)?.points, text).toBe(20);
      expect(r.verdict, text).toBe("likely_scam");
    }
  });

  it("still flags a fee or a deadline on the postal operator's own site", () => {
    // main: 65 and 45.
    for (const [region, text] of [
      ["GB", "Royal Mail: your parcel is on hold. Pay the redelivery fee of £1.99 now at https://www.royalmail.com/track-your-item"],
      ["US", "USPS: your package is on hold. Update your address within 24 hours at https://tools.usps.com/go/TrackConfirmAction"],
    ] as const) {
      const r = checkSms(text, undefined, region);
      expectBrandScored(r, text);
      expect(r.verdict, text).toBe("likely_scam");
    }
  });
});
