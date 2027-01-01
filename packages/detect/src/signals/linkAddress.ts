// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// What a web address says by itself: where it leads, whose name is in it, and how
// it is written.
//
// `LINK_ADDRESS_SIGNALS`, at the end, is everything the url channel scores.
// `checkUrl` answers what is not about one finding: a link that can't be read, a
// site the region lists as genuine, whether an address inside the link is worse,
// and the ceiling.

import { publicSuffix, registrableDomain, registrableLabel } from "../publicSuffix";
import type { Context, SignalDef } from "../signalRegistry";
import { displayedHyphenCount, hasMixedScriptHost } from "../urlSanitizer";
import { ENROLMENT_HOST_SIGNALS } from "./enrolmentHost";
import { LINK_BRAND_SIGNALS } from "./linkBrands";
import { row } from "./shared";

/**
 * A query parameter carrying a whole second URL — the open-redirect shape.
 *
 * Scored below for hiding where the link goes, whatever is inside. What is inside
 * is judged separately: see `linksInside` in the entry point.
 */
export const NESTED_URL_PARAM = /[?&](url|u|redirect|dest|destination|target|continue|next)=https?(:|%3a)/i;

/** On this domain, or a subdomain of it. */
const isOn = (host: string, domain: string): boolean => host === domain || host.endsWith("." + domain);

const REDIRECT_HOSTS = ["lnkd.in", "cdn.ampproject.org"];

/** Whether the link goes through a well-known site to reach another. */
function redirects(ctx: Context): boolean {
  const url = ctx.address?.url;
  if (!url) return false;
  const host = ctx.hostname ?? "";
  return (
    REDIRECT_HOSTS.some((h) => isOn(host, h))
    || (isOn(host, "linkedin.com") && url.pathname.includes("/slink"))
    // google.com/share.google?q=…, an unpublished form phishing kits route
    // through (Barracuda, 25 Nov 2026). Not the share.google host, which is
    // what the Google app produces whenever someone shares a page.
    || (registrableLabel(host) === "google" && /^\/share\.google\/?$/i.test(url.pathname))
    || NESTED_URL_PARAM.test(url.search)
  );
}

/**
 * Whether a host serves pages from IPFS. A gateway takes the page's id in the path
 * (ipfs.io/ipfs/<id>) or in front of its own name (<id>.ipfs.dweb.link), and the
 * second is what browsers are sent on to. A long id counts on any site, as it does in
 * the path. A name in its place (my-page.ipns.dweb.link) counts only on a gateway.
 * Other names on a gateway's domain can be ordinary pages: docs.ipfs.io.
 */
const servesIpfs = (host: string, gateways: ReadonlySet<string>): boolean =>
  gateways.has(host)
  || /(?:^|\.)[a-z0-9]{20,}\.ip[fn]s\./.test(host)
  || [...gateways].some((g) => host.endsWith(`.ipfs.${g}`) || host.endsWith(`.ipns.${g}`));

/** What a free host is worth when the pack gives it no score of its own. */
const USUAL_HOSTING_SCORE = 35;

const WHERE_IT_LEADS: readonly SignalDef[] = [
  {
    id: "url.shortener",
    reads: ["hostname"],
    channels: ["url"],
    weight: 40,
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        ctx.pack.shortenerDomains.some((d) => isOn(ctx.hostname ?? "", d)),
        "Shortened link — it hides where it really goes",
        "link",
      ),
  },
  {
    id: "url.ending",
    reads: ["hostname"],
    channels: ["url"],
    weight: 30,
    kind: "epistemic",
    evaluate: (ctx) => {
      const ending = ctx.pack.suspiciousTlds.find((tld) => ctx.hostname?.endsWith(tld));
      return row(
        ending !== undefined,
        `The web address ends in ${ending} — scammers often use this ending`,
        "link",
      );
    },
  },
  {
    id: "url.number",
    reads: ["hostname"],
    channels: ["url"],
    weight: 35,
    kind: "structural",
    // `new URL()` accepts brackets around an IPv6 address and nothing else.
    evaluate: (ctx) =>
      row(
        /^(?:(\d{1,3}\.){3}\d{1,3}$|\[)/.test(ctx.hostname ?? ""),
        "Uses a bare number (an IP address) where a website name should be",
        "link",
      ),
  },
  {
    // Decentralised hosting that can't be taken down, used more and more for
    // phishing (D9 / #56). A gateway's host, or the /ipfs/<CID> path on any host.
    // The path is matched as written: a CID's case matters.
    id: "url.ipfs",
    reads: ["hostname", "address"],
    channels: ["url"],
    weight: 40,
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        servesIpfs(ctx.hostname ?? "", ctx.pack.ipfsGateways)
          || /\/ipfs\/[A-Za-z0-9]{20,}/.test(ctx.address?.url.pathname ?? ""),
        "Stored on a network where pages can't be taken down (IPFS) — scammers use it more and more for fake pages",
        "link",
      ),
  },
  {
    // Free developer platforms (D1/D2 / #63). The parent platform's reputation gets
    // a page there past URL filters. The pack scores some hosts lower, because
    // genuine projects use them more.
    id: "url.hosting",
    reads: ["hostname"],
    channels: ["url"],
    weight: USUAL_HOSTING_SCORE,
    kind: "epistemic",
    evaluate: (ctx) => {
      const { suspiciousHosting, hostingScores } = ctx.pack;
      const platform = suspiciousHosting.find((h) => isOn(ctx.hostname ?? "", h));
      if (platform === undefined) return [];
      return [{
        text: `Hosted on ${platform} — anyone can put a page there for free. Scammers use it for fake pages because the address looks respectable`,
        source: "link",
        scale: (hostingScores[platform] ?? USUAL_HOSTING_SCORE) / USUAL_HOSTING_SCORE,
      }];
    },
  },
  {
    // Low, because genuine tracking links do this too (D16).
    id: "url.redirect",
    reads: ["hostname", "address"],
    channels: ["url"],
    weight: 15,
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        redirects(ctx),
        "Uses a well-known site to send you somewhere else — the real destination is hidden in the link and may be harmful",
        "link",
      ),
  },
];

/**
 * Whether a host has letters from outside plain English. `new URL()` encodes
 * them, so "commbаnk.com" with a Cyrillic а arrives as "xn--commbnk-6fg.com".
 */
const isEncoded = (host: string): boolean => host.split(".").some((label) => label.startsWith("xn--"));

// An encoded name is not an attack by itself. "münchen.de" and a wholly Japanese
// domain are ordinary, and scoring them would punish people for their language. What
// gives a fake away is two alphabets in ONE label, since a look-alike letter is only
// worth using if the rest of the word still reads as the brand.
//
// Both rules, and the hyphens after them, read `original`. The encoded form has lost
// which alphabet each letter came from, and it has hyphens the reader can't see.
const LETTERS: readonly SignalDef[] = [
  {
    id: "url.mixedLetters",
    reads: ["hostname", "original"],
    channels: ["url"],
    weight: 45,
    // Two readings of the same letters.
    supersedes: ["url.otherLetters"],
    kind: "structural",
    evaluate: (ctx) =>
      row(
        isEncoded(ctx.hostname ?? "") && hasMixedScriptHost(ctx.original),
        "Mixes in letters that only look ordinary — some are Cyrillic or Greek. This is how a fake address is made to read exactly like a real one",
        "link",
      ),
  },
  {
    // Named so that the reader knows, and not an accusation.
    id: "url.otherLetters",
    reads: ["hostname"],
    channels: ["url"],
    weight: 10,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        isEncoded(ctx.hostname ?? ""),
        "Uses letters from outside the English alphabet — that is normal for many websites, but compare it with the real address if you weren't expecting it",
        "link",
      ),
  },
];

/** Whose sign-in pages have the path that `url.signInPath` looks for. */
const KNOWN_OAUTH_HOSTS = new Set([
  "login.microsoftonline.com", "login.live.com", "login.windows.net",
  "account.microsoft.com", "accounts.google.com", "appleid.apple.com",
  "auth0.com", "okta.com", "login.okta.com",
]);

/**
 * The website name written before an "@", where it is only a user name:
 * https://my.gov.au@evil-new.com opens evil-new.com.
 */
function siteBeforeAt(ctx: Context): string | undefined {
  const before = ctx.address?.url.username.toLowerCase() ?? "";
  // A real user name can have a dot in it too: "sam.smith". So the ending has to be one
  // that brands or governments here use.
  const { brandSuffixes, trustedHostSuffixes } = ctx.pack;
  const ending = publicSuffix(before);
  const isSite =
    /^(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}$/.test(before)
    && (brandSuffixes.includes(ending) || trustedHostSuffixes.some((suffix) => before.endsWith(suffix)));
  return isSite && registrableDomain(before) !== registrableDomain(ctx.hostname ?? "") ? before : undefined;
}

const HOW_IT_IS_WRITTEN: readonly SignalDef[] = [
  {
    id: "url.siteBeforeAt",
    reads: ["hostname", "address"],
    channels: ["url"],
    weight: 45,
    kind: "structural",
    evaluate: (ctx) => {
      const shown = siteBeforeAt(ctx);
      return row(
        shown !== undefined,
        `Starts with ${shown} but opens ${ctx.hostname} — everything before the @ is ignored, which is a trick to make a fake address look real`,
        "link",
      );
    },
  },
  {
    // Counted as the reader sees them. Skipping encoded hosts outright would drop
    // the real hyphens in "münchen-bank-secure-login.de".
    id: "url.hyphens",
    reads: ["hostname", "original"],
    channels: ["url"],
    weight: 20,
    kind: "structural",
    evaluate: (ctx) => {
      const host = ctx.hostname ?? "";
      const hyphens = isEncoded(host) ? displayedHyphenCount(ctx.original) : host.split("-").length - 1;
      return row(
        hyphens >= 3,
        `Lots of hyphens in the web address (${hyphens}) — scammers often do this`,
        "link",
      );
    },
  },
  {
    id: "url.insecure",
    reads: ["address"],
    channels: ["url"],
    weight: 15,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        ctx.address?.url.protocol === "http:",
        "No secure connection (no HTTPS) — other people could read what you type there",
        "link",
      ),
  },
  {
    id: "url.long",
    reads: ["address"],
    channels: ["url"],
    weight: 15,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        (ctx.address?.text.length ?? 0) > 200,
        "Very long link — this is often done to hide where it really goes",
        "link",
      ),
  },
  {
    id: "url.parts",
    reads: ["hostname"],
    channels: ["url"],
    weight: 20,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        (ctx.hostname ?? "").split(".").length > 5,
        "Too many parts in the web address — scammers add them to make a fake address look real",
        "link",
      ),
  },
  {
    id: "url.words",
    reads: ["url"],
    channels: ["url"],
    weight: 10,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        ["login", "signin", "verify", "secure"].some((word) => ctx.url?.includes(word)),
        "Has a word like login, verify or secure in it — common in links to fake sign-in pages",
        "link",
      ),
  },
  {
    // The path of a phishing kit that sits between the reader and the real sign-in
    // (D3 / #357, 2026-09-25 sweep). Tycoon 2FA, Mamba 2FA, EvilProxy, Sneaky 2FA and
    // Evilginx pass on a Microsoft 365 or Google Workspace login behind "/oauth2/" or
    // "/openid/", to steal the session. A genuine one lives on few, known hosts.
    //
    // At 15 a lone hit stays safe, on purpose: self-hosted sign-in servers (Ory Hydra,
    // an Azure AD B2C custom domain) use the same path on their own domain. One that
    // also has "login" in its address reads suspicious. Accepted, because a real kit's
    // link almost always has more against it.
    id: "url.signInPath",
    reads: ["hostname", "address"],
    channels: ["url"],
    weight: 15,
    kind: "epistemic",
    evaluate: (ctx) => {
      const host = ctx.hostname ?? "";
      return row(
        /\/(oauth2|openid)\//i.test(ctx.address?.url.pathname ?? "")
          && !KNOWN_OAUTH_HOSTS.has(host) && !KNOWN_OAUTH_HOSTS.has(registrableDomain(host)),
        "Has a sign-in address like Microsoft's or Google's, on a site we don't know as a sign-in service — fake login pages do this to copy your sign-in and take over your account",
        "link",
      );
    },
  },
];

/** Every rule about a link's address, in the order the reader sees the rows. */
export const LINK_ADDRESS_SIGNALS: readonly SignalDef[] = [
  {
    // Looked up by the entry point, because the list is handed to the engine by
    // its caller and changes by the hour.
    id: "url.listed",
    reads: ["address"],
    channels: ["url"],
    weight: 70,
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        ctx.address?.listed === true,
        "On a live list of dangerous websites (URLhaus) — security researchers have reported this site as harmful",
        "link",
      ),
  },
  {
    // Worth nothing: it tells the reader which address the other rows are about.
    id: "url.wrapped",
    reads: ["hostname", "address"],
    channels: ["url"],
    weight: 0,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        ctx.address?.wrapped === true,
        `An email security service changed this link — the real address is ${ctx.hostname}`,
        "link",
      ),
  },
  ...ENROLMENT_HOST_SIGNALS,
  ...WHERE_IT_LEADS,
  ...LINK_BRAND_SIGNALS,
  ...LETTERS,
  ...HOW_IT_IS_WRITTEN,
];
