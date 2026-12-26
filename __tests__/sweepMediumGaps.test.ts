// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkEmail, checkSms, checkUrl } from "@veriguard/detect/scamDetector";

// Gaps the November and December 2026 sweeps rated MEDIUM or LOW and never
// filed. Each lure is paired with the genuine message nearest to it, because
// several of the entries as proposed would have flagged that one too.

const sms = (text: string, region: string) => checkSms(text, undefined, region);
const url = (link: string, region: string) => checkUrl(link, undefined, region);
const email = (body: string, region: string, from = "billing@mail-invoices.com") =>
  checkEmail(`From: Billing <${from}>\nSubject: Invoice\n\n${body}`, undefined, region);

describe("brands and agencies", () => {
  it.each([
    ["GB", "RingGo: your parking charge is unpaid. Pay at https://ringgo-fines.com", 55],
    ["GB", "ParkingEye: you have an unpaid parking charge. Pay at https://parkingeye-pay.com", 55],
    ["NZ", "NZ Couriers: your parcel is held. Pay the fee at https://nzcouriers-fee.com", 55],
    ["NZ", "New Zealand Couriers: your parcel is held. Pay the fee at https://parcel-fee.com", 35],
    ["NZ", "New Zealand Post: your parcel is held. Pay the fee at https://nzpost-redelivery.top/track", 95],
    ["FR", "ANTAI: vous avez une amende impayee. Payez ici: https://amende-antai-fr.net", 40],
    ["SE", "Trafikpolisen: du har en obetald bot. Betala på https://trafik-bot.com", 40],
  ])("scores the lure: %s %s", (region, text, score) => {
    expect(sms(text, region).score).toBe(score);
  });

  it.each([
    ["GB", "RingGo: your parking session has started at zone 5512. https://www.ringgo.co.uk"],
    ["GB", "RingGo: your session ends at 4pm. https://myringgo.co.uk/x"],
    ["GB", "ParkingEye: your appeal was received. https://www.parkingeye.co.uk/appeal"],
    ["NZ", "NZ Couriers: your parcel is out for delivery. Track at https://www.nzcouriers.co.nz/track"],
    ["NZ", "New Zealand Couriers: your parcel is out for delivery. Track at https://www.nzcouriers.co.nz/track"],
    ["NZ", "New Zealand Post: your parcel is out for delivery. Track at https://www.nzpost.co.nz/track"],
    ["FR", "ANTAI: votre avis est disponible sur https://www.antai.gouv.fr"],
  ])("leaves the real sender below suspicious: %s %s", (region, text) => {
    expect(sms(text, region).score).toBeLessThan(20);
  });

  it.each(["https://ringgo-fines.com", "https://myringgo-login.com", "https://parkingeye-pay.com"])("reads %s as a squat", (link) => {
    expect(url(link, "GB").verdict).toBe("likely_scam");
  });

  it.each(["https://www.ringgold.com", "https://ringgold-books.com", "https://www.ringgo.co.uk", "https://myringgo.co.uk", "https://myringgo.com", "https://www.parkingeye.co.uk"])(
    "leaves %s alone",
    (link) => expect(url(link, "GB").score).toBe(0),
  );

  it("does not list PagoPA, which every genuine Italian public bill names", () => {
    const r = sms("Comune di Milano: avviso di pagamento pagoPA disponibile su https://www.comune.milano.it", "IT");
    expect(r.score).toBeLessThan(20);
  });
});

describe("PayPal and QuickBooks as callback-invoice cover", () => {
  const COVER = /^Looks like a fake bill that wants you to call/;
  const covered = (r: { flags: string[] }) => r.flags.some((f) => COVER.test(f));

  it.each([
    "Your QuickBooks subscription has been renewed for $499.99. To cancel this subscription call 1-800-555-0199.",
    "Your PayPal subscription has been renewed for $499.99. To cancel this subscription call 1-800-555-0199.",
    "PayPal account notice: $649.00 was charged. Call 1-800-555-0199 to dispute.",
  ])("flags: %s", (body) => {
    const r = email(body, "US");
    expect(covered(r)).toBe(true);
    expect(r.verdict).toBe("likely_scam");
  });

  it.each([
    ["paid with PayPal", "Seaview Hotel: your booking for $450.00 was paid with PayPal. Call 1300 123 456 to cancel your booking."],
    ["from your PayPal account", "Seaview Hotel: $450.00 was taken from your PayPal account. Call 1300 123 456 to cancel your booking."],
    ["powered by QuickBooks", "Smith Plumbing invoice $450.00, powered by QuickBooks. Call 1300 123 456 to cancel this appointment."],
    ["no number to ring", "Your PayPal account sent $450.00 to Acme. To cancel this payment, open the app."],
  ])("does not flag another company's mail: %s", (_, body) => {
    expect(covered(email(body, "AU", "stay@seaviewhotel.com.au"))).toBe(false);
  });
});

describe("an SVG carried whole in a data: link", () => {
  const SVG = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0i";

  it.each([`View your secure document: ${SVG}`, `<a href="${SVG}">Open statement</a>`])("flags %s", (body) => {
    expect(email(body, "US").score).toBe(20);
  });

  it.each([
    `<img src="${SVG}" alt="logo"> Your newsletter`,
    `<img src=3D"${SVG}" alt="logo"> Your newsletter`,
    `<image xlink:href="${SVG}"/> Your newsletter`,
    `<td style="background:url(${SVG})">Your newsletter</td>`,
    `<td style="background:url('${SVG}')">Your newsletter</td>`,
  ])("leaves an embedded image alone: %s", (body) => {
    expect(email(body, "US").score).toBe(0);
  });
});

describe("Google's unpublished share redirect", () => {
  it.each(["https://www.google.com/share.google?q=AbC123", "https://google.com.au/share.google?q=AbC123"])("scores %s", (link) => {
    expect(url(link, "US").score).toBe(15);
  });

  it.each(["https://share.google/AbC123", "https://www.google.com/search?q=share.google", "https://example.com/share.google"])("leaves %s alone", (link) => {
    expect(url(link, "US").score).toBe(0);
  });
});
