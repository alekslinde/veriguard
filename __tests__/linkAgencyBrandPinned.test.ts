// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail, checkCustom } from "@veriguard/detect/scamDetector";

// What the link, agency and brand rules score today, pinned before they move into
// the signal registry. Read off the running engine, not derived from the code.
//
// Naming an agency or a brand proves nothing, because their genuine messages do it
// too. So those two rows wait: they show at no points until something else in the
// message scores. Each case pairs the name with one thing that should settle it,
// or that shouldn't, such as the brand's own link.
//
// None of these rules runs on free text, so the last column has scores and no rows.

type Row = [start: string, points: number];

const LINK = "Contains link: ";
const BAD_LINK = "...and that link looks suspicious too";
const AGENCY = "Says it's from a government agency — check with the agency yourself";
const AGENCY_ALONE = "Mentions a government agency, and nothing else looks unusual";
const NO_LINKS = "Has a link, but this sender";
const APP_AU = "Says it's from an Australian agency and asks you to move to WhatsApp";
const APP_GB = "Says it's from a UK agency and asks you to move to WhatsApp";
const BRAND = "Says it's from a well-known company";
const BRAND_ALONE = "Mentions a well-known company, and nothing else looks unusual";
const PINNED = [LINK, BAD_LINK, AGENCY, AGENCY_ALONE, NO_LINKS, APP_AU, APP_GB, BRAND, BRAND_ALONE];

const asEmail = (body: string, from = "Notices <notices.9912@gmail.com>") =>
  `From: ${from}\nSubject: hi\n\n${body}`;

/** Scores are the whole message's; rows are only the ones named above. */
const cases: Array<{
  label: string;
  text: string;
  region?: string;
  /** The email's sender, where it matters. */
  from?: string;
  sms: { score: number; rows: Row[] };
  email: { score: number; rows: Row[] };
  custom: { score: number; rows: Row[] };
}> = [
  // ── A link, and a link that looks bad by itself ──
  {
    label: "a harmless link",
    text: "Photos from Saturday: https://example.com/a",
    sms: { score: 15, rows: [[LINK, 15]] },
    email: { score: 10, rows: [[LINK, 10]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "a bad link",
    text: "Photos from Saturday: http://203.0.113.9/login",
    sms: { score: 35, rows: [[LINK, 15], [BAD_LINK, 20]] },
    email: { score: 24, rows: [[LINK, 10], [BAD_LINK, 14]] },
    custom: { score: 30, rows: [] },
  },
  {
    label: "a bad link after a harmless one",
    text: "See https://example.com/a and http://203.0.113.9/login",
    sms: { score: 35, rows: [[LINK, 15], [BAD_LINK, 20]] },
    email: { score: 24, rows: [[LINK, 10], [BAD_LINK, 14]] },
    custom: { score: 30, rows: [] },
  },
  {
    label: "a long link is shortened in the row",
    text: "See https://example.com/a/very/long/path/that/keeps/going/on/and/on/for/ever",
    sms: { score: 15, rows: [[LINK, 15]] },
    email: { score: 10, rows: [[LINK, 10]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "a site without https",
    text: "Photos from Saturday are at example.com/a",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an unsubscribe header is not a link",
    text: "Our news this week.",
    from: "News <news@example.com>\nList-Unsubscribe: <https://example.com/u>",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  // ── An agency is named: scores only beside something else ──
  {
    label: "named alone",
    text: "ATO: your statement is ready.",
    sms: { score: 0, rows: [[AGENCY_ALONE, 0]] },
    email: { score: 65, rows: [[AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "with a deadline",
    text: "ATO: your statement is ready. Act now, this is urgent.",
    sms: { score: 45, rows: [[AGENCY, 25]] },
    email: { score: 79, rows: [[AGENCY, 25]] },
    custom: { score: 24, rows: [] },
  },
  {
    label: "with a call-back prompt, found later",
    text: "ATO: your statement is ready. Call us on 1800 123 456.",
    sms: { score: 45, rows: [[AGENCY, 25]] },
    email: { score: 79, rows: [[AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "with another country's police",
    text: "ATO: your statement is ready. The Chinese police have a warrant.",
    sms: { score: 60, rows: [[AGENCY, 25]] },
    email: { score: 89, rows: [[AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "only inside a link",
    text: "Your statement is ready at https://ato-refunds.example.com/a",
    sms: { score: 55, rows: [[LINK, 15], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a short name in capitals",
    text: "SEC NOTICE: your statement is ready. Act now, this is urgent.",
    region: "US",
    sms: { score: 45, rows: [[AGENCY, 25]] },
    email: { score: 39, rows: [[AGENCY, 25]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "the same letters in lower case",
    text: "Back in a sec. Act now, this is urgent.",
    region: "US",
    sms: { score: 20, rows: [] },
    email: { score: 14, rows: [] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "a name that counts only as the speaker",
    text: "This is Agent Smith from CISA. Act now, this is urgent.",
    region: "US",
    sms: { score: 45, rows: [[AGENCY, 25]] },
    email: { score: 39, rows: [[AGENCY, 25]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "the same name as a course",
    text: "I passed my CISA exam. Act now, this is urgent.",
    region: "US",
    sms: { score: 20, rows: [] },
    email: { score: 14, rows: [] },
    custom: { score: 16, rows: [] },
  },
  // ── An agency is named, and the link is its own ──
  {
    label: "the agency's own site",
    text: "Australia Post: track your parcel at https://auspost.com.au/track",
    sms: { score: 15, rows: [[LINK, 15]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "the site in brackets",
    text: "Medicare: your statement is ready (https://my.gov.au).",
    sms: { score: 15, rows: [[LINK, 15]] },
    email: { score: 75, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "another agency's site",
    text: "ATO: your refund is pending, log in at https://auspost.com.au/track",
    sms: { score: 55, rows: [[LINK, 15], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 75, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a second agency named",
    text: "ATO and AusPost: your refund is pending at https://auspost.com.au/track",
    sms: { score: 55, rows: [[LINK, 15], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "its own site and a stranger's",
    text: "Australia Post: https://auspost.com.au/track or https://example.com/a",
    sms: { score: 55, rows: [[LINK, 15], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "its own name inside a stranger's site",
    text: "Australia Post: track your parcel at https://auspost.com.au.example.com/track",
    sms: { score: 75, rows: [[LINK, 15], [BAD_LINK, 20], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 49, rows: [[LINK, 10], [BAD_LINK, 14], [AGENCY, 25]] },
    custom: { score: 22, rows: [] },
  },
  {
    label: "an open redirect on its own site",
    text: "myGov: sign in at https://my.gov.au/go?url=https://photos-login.tk",
    sms: { score: 55, rows: [[LINK, 15], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 75, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 28, rows: [] },
  },
  {
    label: "a state agency on a government site",
    text: "California DMV: your appointment is booked: https://www.dmv.ca.gov/portal",
    region: "US",
    sms: { score: 15, rows: [[LINK, 15]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 0, rows: [] },
  },
  // ── An agency that puts no links in its texts ──
  {
    label: "a listed agency and a link",
    text: "Medicare: your card is ready at https://example.com/a",
    sms: { score: 55, rows: [[LINK, 15], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 75, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a listed agency and no link",
    text: "Medicare: your card is ready. Act now, this is urgent.",
    sms: { score: 45, rows: [[AGENCY, 25]] },
    email: { score: 79, rows: [[AGENCY, 25]] },
    custom: { score: 24, rows: [] },
  },
  {
    label: "an agency that isn't listed and a link",
    text: "Linkt: your statement is ready at https://example.com/a",
    sms: { score: 40, rows: [[LINK, 15], [AGENCY, 25]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "a listed agency in the UK",
    text: "HMRC: your statement is ready at https://example.com/a",
    region: "GB",
    sms: { score: 55, rows: [[LINK, 15], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 75, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "a region with no such list",
    text: "SARS: your statement is ready at https://example.com/a",
    region: "ZA",
    sms: { score: 40, rows: [[LINK, 15], [AGENCY, 25]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 0, rows: [] },
  },
  // ── An agency that moves you to a messaging app ──
  {
    label: "contact on WhatsApp",
    text: "ATO notice: contact our officer on WhatsApp.",
    sms: { score: 55, rows: [[AGENCY, 25], [APP_AU, 30]] },
    email: { score: 46, rows: [[AGENCY, 25], [APP_AU, 21]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "continue via Telegram",
    text: "HMRC notice: continue this case via Telegram.",
    region: "GB",
    sms: { score: 55, rows: [[AGENCY, 25], [APP_GB, 30]] },
    email: { score: 46, rows: [[AGENCY, 25], [APP_GB, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "no agency",
    text: "Message me on WhatsApp when you land.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "across sentences",
    text: "ATO notice: contact our officer. We are not on WhatsApp.",
    sms: { score: 0, rows: [[AGENCY_ALONE, 0]] },
    email: { score: 0, rows: [[AGENCY_ALONE, 0]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "the agency only inside a link",
    text: "Contact our officer on WhatsApp: https://ato-refunds.example.com/a",
    sms: { score: 55, rows: [[LINK, 15], [AGENCY, 25], [NO_LINKS, 15]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a region without the warning",
    text: "Inland Revenue notice: contact our officer on WhatsApp.",
    region: "NZ",
    sms: { score: 0, rows: [[AGENCY_ALONE, 0]] },
    email: { score: 0, rows: [[AGENCY_ALONE, 0]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "on the agency's own site too",
    text: "myGov: message us on WhatsApp or see https://my.gov.au",
    sms: { score: 45, rows: [[LINK, 15], [APP_AU, 30]] },
    email: { score: 96, rows: [[LINK, 10], [AGENCY, 25], [APP_AU, 21]] },
    custom: { score: 10, rows: [] },
  },
  // ── A brand in someone else's web address ──
  {
    label: "a brand glued into a site",
    text: "Your order is at amazonsupport.tk",
    sms: { score: 20, rows: [[BRAND, 20]] },
    email: { score: 14, rows: [[BRAND, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a short brand glued into a site",
    text: "Your bill is at agl-billing.example.com",
    sms: { score: 20, rows: [[BRAND, 20]] },
    email: { score: 14, rows: [[BRAND, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the brand's own site",
    text: "Your order is at www.amazon.com.au",
    sms: { score: 0, rows: [[BRAND_ALONE, 0]] },
    email: { score: 0, rows: [[BRAND_ALONE, 0]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the brand's site in a country we have no list for",
    text: "Your order is at www.amazon.fr",
    sms: { score: 0, rows: [[BRAND_ALONE, 0]] },
    email: { score: 0, rows: [[BRAND_ALONE, 0]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the brand's own site used as a prefix",
    text: "Your order is at amazon.com.au.example.tk",
    sms: { score: 20, rows: [[BRAND, 20]] },
    email: { score: 14, rows: [[BRAND, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a short brand inside another brand's site",
    text: "Your service is ready at www.nbnco.com.au",
    sms: { score: 0, rows: [[BRAND_ALONE, 0]] },
    email: { score: 0, rows: [[BRAND_ALONE, 0]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a brand on both kinds of site",
    text: "NBN: see www.nbnco.com.au or nbnco-support.example.com",
    sms: { score: 20, rows: [[BRAND, 20]] },
    email: { score: 14, rows: [[BRAND, 14]] },
    custom: { score: 10, rows: [] },
  },
  // ── A brand is named: scores only beside something else ──
  {
    label: "named alone",
    text: "Your Amazon order has shipped.",
    sms: { score: 0, rows: [[BRAND_ALONE, 0]] },
    email: { score: 0, rows: [[BRAND_ALONE, 0]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "with a deadline",
    text: "Your Amazon order has shipped. Act now, this is urgent.",
    sms: { score: 40, rows: [[BRAND, 20]] },
    email: { score: 34, rows: [[BRAND, 20]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "a short brand",
    text: "Your AGL bill is ready. Act now, this is urgent.",
    sms: { score: 40, rows: [[BRAND, 20]] },
    email: { score: 34, rows: [[BRAND, 20]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "a short brand inside another word",
    text: "The eagle has landed. Act now, this is urgent.",
    sms: { score: 20, rows: [] },
    email: { score: 14, rows: [] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "a brand written apart",
    text: "Your Uber  Eats order is on its way. Act now, this is urgent.",
    sms: { score: 40, rows: [[BRAND, 20]] },
    email: { score: 34, rows: [[BRAND, 20]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "with a stranger's link",
    text: "Your Amazon order has shipped: https://example.com/a",
    sms: { score: 35, rows: [[LINK, 15], [BRAND, 20]] },
    email: { score: 30, rows: [[LINK, 10], [BRAND, 20]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "with its own link",
    text: "Your Amazon order has shipped: https://www.amazon.com.au/orders",
    sms: { score: 15, rows: [[LINK, 15], [BRAND_ALONE, 0]] },
    email: { score: 30, rows: [[LINK, 10], [BRAND, 20]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "with its own link and a deadline",
    text: "Your Amazon order has shipped: https://www.amazon.com.au/orders. Act now, this is urgent.",
    sms: { score: 55, rows: [[LINK, 15], [BRAND, 20]] },
    email: { score: 44, rows: [[LINK, 10], [BRAND, 20]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "with another brand's link",
    text: "Your DoorDash order has shipped: https://www.amazon.com.au/orders",
    sms: { score: 35, rows: [[LINK, 15], [BRAND, 20]] },
    email: { score: 30, rows: [[LINK, 10], [BRAND, 20]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "with its own link and a number",
    text: "Your Amazon order has shipped: https://www.amazon.com.au/orders or 1800 123 456",
    sms: { score: 35, rows: [[LINK, 15], [BRAND, 20]] },
    email: { score: 30, rows: [[LINK, 10], [BRAND, 20]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "a payment app between friends",
    text: "Hey, can you Venmo me $20 for lunch yesterday?",
    region: "US",
    sms: { score: 15, rows: [] },
    email: { score: 10, rows: [] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a payment app and a link",
    text: "Your Venmo account is ready: https://example.com/a",
    region: "US",
    sms: { score: 50, rows: [[LINK, 15], [BRAND, 20]] },
    email: { score: 41, rows: [[LINK, 10], [BRAND, 20]] },
    custom: { score: 8, rows: [] },
  },
  // ── An agency and a brand together ──
  {
    label: "on both lists, alone",
    text: "USPS: your package is out for delivery today.",
    region: "US",
    sms: { score: 0, rows: [[AGENCY_ALONE, 0], [BRAND_ALONE, 0]] },
    email: { score: 85, rows: [[AGENCY, 25], [BRAND, 20]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "on both lists, with a deadline",
    text: "USPS: your package is out for delivery today. Act now, this is urgent.",
    region: "US",
    sms: { score: 65, rows: [[AGENCY, 25], [BRAND, 20]] },
    email: { score: 99, rows: [[AGENCY, 25], [BRAND, 20]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "neither settles the other",
    text: "ATO and Amazon: your statement is ready.",
    sms: { score: 0, rows: [[AGENCY_ALONE, 0], [BRAND_ALONE, 0]] },
    email: { score: 0, rows: [[AGENCY_ALONE, 0], [BRAND_ALONE, 0]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "all seven",
    text: "Medicare and Amazon: contact our officer on WhatsApp, see http://203.0.113.9/login or amazonsupport.tk",
    sms: { score: 100, rows: [[LINK, 15], [BAD_LINK, 20], [AGENCY, 25], [NO_LINKS, 15], [APP_AU, 30], [BRAND, 20]] },
    email: { score: 77, rows: [[LINK, 9], [BAD_LINK, 12], [AGENCY, 25], [APP_AU, 18], [BRAND, 13]] },
    custom: { score: 38, rows: [] },
  },
  // ── The sender of an email ──
  {
    label: "the agency's own address",
    text: "ATO: your statement is ready. Act now, this is urgent.",
    from: "ATO <no-reply@ato.gov.au>",
    sms: { score: 45, rows: [[AGENCY, 25]] },
    email: { score: 14, rows: [] },
    custom: { score: 24, rows: [] },
  },
  {
    label: "a copy of the agency's address",
    text: "ATO: your statement is ready. Act now, this is urgent.",
    from: "ATO <no-reply@ato.gov.au.example.com>",
    sms: { score: 45, rows: [[AGENCY, 25]] },
    email: { score: 79, rows: [[AGENCY, 25]] },
    custom: { score: 24, rows: [] },
  },
  {
    label: "nothing in the body settles it, the sender does",
    text: "ATO: your statement is ready.",
    from: "ATO <no-reply@photos-login.tk>",
    sms: { score: 0, rows: [[AGENCY_ALONE, 0]] },
    email: { score: 100, rows: [[AGENCY, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "the brand's own address and link",
    text: "Your Amazon order has shipped: https://www.amazon.com.au/orders",
    from: "Amazon <ship@amazon.com.au>",
    sms: { score: 15, rows: [[LINK, 15], [BRAND_ALONE, 0]] },
    email: { score: 10, rows: [[LINK, 10], [BRAND_ALONE, 0]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "the brand's own link, a stranger's address",
    text: "Your Amazon order has shipped: https://www.amazon.com.au/orders",
    from: "Amazon <ship@example.com>",
    sms: { score: 15, rows: [[LINK, 15], [BRAND_ALONE, 0]] },
    email: { score: 70, rows: [[LINK, 10], [BRAND, 20]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "the brand's own address, and the reader's",
    text: "Your Amazon order has shipped: https://www.amazon.com.au/orders",
    from: "Amazon <ship@amazon.com.au>\nTo: sam@example.com",
    sms: { score: 15, rows: [[LINK, 15], [BRAND_ALONE, 0]] },
    email: { score: 10, rows: [[LINK, 10], [BRAND_ALONE, 0]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "the brand's own link, a sender with no address",
    text: "Your Amazon order has shipped: https://www.amazon.com.au/orders",
    from: "Amazon",
    sms: { score: 15, rows: [[LINK, 15], [BRAND_ALONE, 0]] },
    email: { score: 30, rows: [[LINK, 10], [BRAND, 20]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "the agency's own link does not vouch for an email",
    text: "Australia Post: track your parcel at https://auspost.com.au/track",
    from: "Parcels <a@example.com>",
    sms: { score: 15, rows: [[LINK, 15]] },
    email: { score: 35, rows: [[LINK, 10], [AGENCY, 25]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "a brand, settled by the sender",
    text: "Your Amazon order has shipped.",
    from: "Amazon <ship@photos-login.tk>",
    sms: { score: 0, rows: [[BRAND_ALONE, 0]] },
    email: { score: 90, rows: [[BRAND, 20]] },
    custom: { score: 10, rows: [] },
  },
];

const pinned = (r: { score: number; signals?: Array<{ text: string; points: number }> }) => ({
  score: r.score,
  rows: (r.signals ?? []).flatMap((s): Row[] => {
    const start = PINNED.find((p) => s.text.startsWith(p));
    return start ? [[start, s.points]] : [];
  }),
});

describe("link, agency and brand rules, pinned before the registry conversion", () => {
  it.each(cases)("$label — SMS", ({ text, region = "AU", sms }) => {
    expect(pinned(checkSms(text, undefined, region))).toEqual(sms);
  });

  it.each(cases)("$label — email", ({ text, region = "AU", from, email }) => {
    expect(pinned(checkEmail(asEmail(text, from), undefined, region))).toEqual(email);
  });

  it.each(cases)("$label — custom", ({ text, region = "AU", custom }) => {
    expect(pinned(checkCustom(text, undefined, region))).toEqual(custom);
  });
});
