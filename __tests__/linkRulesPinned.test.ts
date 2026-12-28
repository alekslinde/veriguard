// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkUrl } from "@veriguard/detect/scamDetector";

// What the rules about a link's address score today, pinned before they move into
// the signal registry. Read off the running engine, not derived from the code.
//
// Every row of the result is pinned, up to its dash, with its points and in its
// order. A link with no rows is safe, broken, or on the region's own list.

type Row = [said: string, points: number];

const LISTED = "listed.example.org";
const blocklist = { has: (host: string) => host === LISTED };

const WRAPPED = "An email security service changed this link";
const said = (text: string) => (text.startsWith(WRAPPED) ? text : text.split(" — ")[0]);

const cases: Array<{ label: string; url: string; region?: string; original?: string; score: number; rows: Row[] }> = [
  // ── Reported or wrapped ──
  {
    label: "Reported or wrapped: on the live list",
    url: "https://listed.example.org/a",
    score: 70,
    rows: [
      ["On a live list of dangerous websites (URLhaus)", 70],
    ],
  },
  {
    label: "Reported or wrapped: on the live list, with a root dot and capitals",
    url: "https://LISTED.example.org./a",
    score: 70,
    rows: [
      ["On a live list of dangerous websites (URLhaus)", 70],
    ],
  },
  {
    label: "Reported or wrapped: a subdomain of one on the list",
    url: "https://www.listed.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "Reported or wrapped: wrapped by an email security service",
    url: "https://urldefense.com/v3/__https://example.org/a__;!!x",
    score: 0,
    rows: [
      ["An email security service changed this link — the real address is example.org", 0],
    ],
  },
  {
    label: "Reported or wrapped: wrapped, and the real address is on the list",
    url: "https://urldefense.com/v3/__https://listed.example.org/a__;!!x",
    score: 70,
    rows: [
      ["On a live list of dangerous websites (URLhaus)", 70],
      ["An email security service changed this link — the real address is listed.example.org", 0],
    ],
  },
  {
    label: "Reported or wrapped: wrapped, and the real address is short",
    url: "https://urldefense.com/v3/__https://bit.ly/a__;!!x",
    score: 40,
    rows: [
      ["An email security service changed this link — the real address is bit.ly", 0],
      ["Shortened link", 40],
    ],
  },
  // ── Shortened ──
  {
    label: "Shortened: a shortener",
    url: "https://bit.ly/a",
    score: 40,
    rows: [
      ["Shortened link", 40],
    ],
  },
  {
    label: "Shortened: a subdomain of one",
    url: "https://go.bit.ly/a",
    score: 40,
    rows: [
      ["Shortened link", 40],
    ],
  },
  {
    label: "Shortened: a name that ends like one",
    url: "https://orbit.ly/a",
    score: 0,
    rows: [],
  },
  {
    label: "Shortened: a shortener in the path",
    url: "https://example.org/bit.ly",
    score: 0,
    rows: [],
  },
  // ── The ending ──
  {
    label: "The ending: one scammers use",
    url: "https://example.tk/a",
    score: 30,
    rows: [
      ["The web address ends in .tk", 30],
    ],
  },
  {
    label: "The ending: another",
    url: "https://example.shop/a",
    score: 30,
    rows: [
      ["The web address ends in .shop", 30],
    ],
  },
  {
    label: "The ending: the same in capitals",
    url: "https://EXAMPLE.TK/a",
    score: 30,
    rows: [
      ["The web address ends in .tk", 30],
    ],
  },
  {
    label: "The ending: with a root dot",
    url: "https://example.tk./a",
    score: 30,
    rows: [
      ["The web address ends in .tk", 30],
    ],
  },
  {
    label: "The ending: inside the name",
    url: "https://example.tk.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "The ending: an ordinary one",
    url: "https://example.org/a",
    score: 0,
    rows: [],
  },
  // ── A bare number ──
  {
    label: "A bare number: an IP address",
    url: "https://203.0.113.9/a",
    score: 35,
    rows: [
      ["Uses a bare number (an IP address) where a website name should be", 35],
    ],
  },
  {
    label: "A bare number: an IP address with a port",
    url: "https://203.0.113.9:8080/a",
    score: 35,
    rows: [
      ["Uses a bare number (an IP address) where a website name should be", 35],
    ],
  },
  {
    label: "A bare number: an IP address in front of a name",
    url: "https://203.0.113.9.example.org/a",
    score: 20,
    rows: [
      ["Too many parts in the web address", 20],
    ],
  },
  {
    label: "A bare number: an IPv6 address",
    url: "https://[2001:db8::1]/a",
    score: 35,
    rows: [
      ["Uses a bare number (an IP address) where a website name should be", 35],
    ],
  },
  {
    label: "A bare number: an IPv6 address with a port",
    url: "https://[2001:DB8:0:0::1]:8080/a",
    score: 35,
    rows: [
      ["Uses a bare number (an IP address) where a website name should be", 35],
    ],
  },
  {
    label: "A bare number: an IPv6 address in the query",
    url: "https://example.org/a?b=[2001:db8::1]",
    score: 0,
    rows: [],
  },
  // ── Hosted where it can't be taken down ──
  {
    label: "Hosted where it can't be taken down: a gateway",
    url: "https://ipfs.io/a",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: an ordinary page on a gateway's domain",
    url: "https://docs.ipfs.io/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a long id in front of a gateway",
    url: "https://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi.ipfs.io/a",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a 20-character id in front of a gateway",
    url: "https://bafybeigdyrzt5sfp7ud.ipfs.io/a",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a 19-character id in front of a gateway",
    url: "https://bafybeigdyrzt5sfp7u.ipfs.io/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a long hyphenated name in front of a gateway",
    url: "https://a-long-ordinary-page-name.ipfs.io/a",
    score: 20,
    rows: [
      ["Lots of hyphens in the web address (4)", 20],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a name for an id, on a site that ends like a gateway",
    url: "https://my-page.ipns.mydweb.link/a",
    score: 30,
    rows: [
      ["The web address ends in .link", 30],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a short id, on a gateway",
    url: "https://my-page.ipfs.dweb.link/a",
    score: 70,
    rows: [
      ["The web address ends in .link", 30],
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a long id further from the gateway",
    url: "https://bafybeigdyrzt5sfp7udm7hu.docs.ipfs.io/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: an id on a gateway that has its own part for them",
    url: "https://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi.ipfs.dweb.link/a",
    score: 70,
    rows: [
      ["The web address ends in .link", 30],
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a name for an id, on a gateway",
    url: "https://my-page.ipns.dweb.link/a",
    score: 70,
    rows: [
      ["The web address ends in .link", 30],
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a gateway's part for ids, with no id",
    url: "https://ipfs.dweb.link/a",
    score: 30,
    rows: [
      ["The web address ends in .link", 30],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a long id in front of any site",
    url: "https://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi.ipfs.example.org/a",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a long name id in front of any site, in capitals",
    url: "https://K51QZI5UQU5DLVJ2BAXNQNDEPEB86CBK3NG7N3I46UZYXZYQJ2XJONZLLNV0V8.IPNS.example.org/a",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a 20-character id in front of any site",
    url: "https://www.bafybeigdyrzt5sfp7ud.ipfs.example.org/a",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a long hyphenated name in front of any site",
    url: "https://my-bafybeigdyrzt5sfp7udm7hu.ipfs.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a gateway's part for names, with no name",
    url: "https://ipns.dweb.link/a",
    score: 30,
    rows: [
      ["The web address ends in .link", 30],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a gateway's name inside another site's",
    url: "https://my-page.ipns.dweb.link.example/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a short name in front of any site's part for names",
    url: "https://my-page.ipns.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a 19-character id in front of any site",
    url: "https://bafybeigdyrzt5sfp7u.ipfs.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a short name in front of any site",
    url: "https://my-page.ipfs.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a long id in front of a name that starts the same",
    url: "https://bafybeigdyrzt5sfp7udm7hu.ipfsnews.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a name that ends like a gateway",
    url: "https://bafybeigdyrzt5sfp7udm7hu.notipfs.io/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: a long id on any site",
    url: "https://example.org/ipfs/QmYwAPJzv5CZsnAzt8auVZRnY3Yz",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a 20-character id",
    url: "https://example.org/ipfs/QmYwAPJzv5CZsnAzt8au",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  {
    label: "Hosted where it can't be taken down: a 19-character id",
    url: "https://example.org/ipfs/QmYwAPJzv5CZsnAzt8a",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: the path in capitals",
    url: "https://example.org/IPFS/QmYwAPJzv5CZsnAzt8auVZRnY3Yz",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: the id in the query",
    url: "https://example.org/a?b=/ipfs/QmYwAPJzv5CZsnAzt8auVZRnY3Yz",
    score: 0,
    rows: [],
  },
  {
    label: "Hosted where it can't be taken down: both, scored once",
    url: "https://ipfs.io/ipfs/QmYwAPJzv5CZsnAzt8auVZRnY3Yz",
    score: 40,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
    ],
  },
  // ── Free hosting ──
  {
    label: "Free hosting: at its own weight",
    url: "https://acme.github.io/a",
    score: 15,
    rows: [
      ["Hosted on github.io", 15],
    ],
  },
  {
    label: "Free hosting: at another weight",
    url: "https://acme.vercel.app/a",
    score: 25,
    rows: [
      ["Hosted on vercel.app", 25],
    ],
  },
  {
    label: "Free hosting: at the usual weight",
    url: "https://acme.pages.dev/a",
    score: 35,
    rows: [
      ["Hosted on pages.dev", 35],
    ],
  },
  {
    label: "Free hosting: the host itself",
    url: "https://pages.dev/a",
    score: 35,
    rows: [
      ["Hosted on pages.dev", 35],
    ],
  },
  {
    label: "Free hosting: a name that ends like one",
    url: "https://acmepages.dev/a",
    score: 0,
    rows: [],
  },
  // ── Sent on through another site ──
  {
    label: "Sent on through another site: linkedin's short link",
    url: "https://lnkd.in/a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Sent on through another site: a subdomain of an AMP cache",
    url: "https://acme-org.cdn.ampproject.org/a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Sent on through another site: a linkedin slink",
    url: "https://www.linkedin.com/slink?code=a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Sent on through another site: a linkedin slink without www",
    url: "https://linkedin.com/slink?code=a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Sent on through another site: any other linkedin page",
    url: "https://www.linkedin.com/in/a",
    score: 0,
    rows: [],
  },
  {
    label: "Sent on through another site: a slink somewhere else",
    url: "https://example.org/slink?code=a",
    score: 0,
    rows: [],
  },
  {
    label: "Sent on through another site: google's share page",
    url: "https://www.google.com/share.google?q=a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Sent on through another site: google's share page, with a slash and capitals",
    url: "https://www.google.com.au/Share.Google/?q=a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Sent on through another site: a page below it",
    url: "https://www.google.com/share.google/a",
    score: 0,
    rows: [],
  },
  {
    label: "Sent on through another site: the share page somewhere else",
    url: "https://example.org/share.google?q=a",
    score: 0,
    rows: [],
  },
  {
    label: "Sent on through another site: an address in a parameter",
    url: "https://example.org/go?url=https://example.net/a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Sent on through another site: an address in a parameter, encoded",
    url: "https://example.org/go?a=b&NEXT=HTTPS%3A%2F%2Fexample.net",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Sent on through another site: an address in another parameter",
    url: "https://example.org/go?page=https://example.net/a",
    score: 0,
    rows: [],
  },
  {
    label: "Sent on through another site: an address in the path",
    url: "https://example.org/go/url=https://example.net/a",
    score: 0,
    rows: [],
  },
  // ── A brand's name ──
  {
    label: "A brand's name: with more words",
    url: "https://westpac-help.com/a",
    score: 45,
    rows: [
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: in a subdomain",
    url: "https://westpac.example.org/a",
    score: 45,
    rows: [
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: run together",
    url: "https://mywestpachelp.com/a",
    score: 45,
    rows: [
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: two of them",
    url: "https://westpac-paypal.com/a",
    score: 90,
    rows: [
      ["Uses the name \"paypal\" in a web address that isn't theirs", 45],
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: its own site",
    url: "https://westpac.com.au/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: a subdomain of its own site",
    url: "https://www.westpac.com.au/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: its own name on .com",
    url: "https://westpac.com/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: another site it owns",
    url: "https://www.westpacgroup.com.au/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: on a government address",
    url: "https://westpac.example.gov.au/a",
    score: 5,
    rows: [],
  },
  {
    label: "A brand's name: on a listed address",
    url: "https://westpac.ato.gov.au/a",
    score: 5,
    rows: [],
  },
  {
    label: "A brand's name: on an open government ending",
    url: "https://westpac.gov.co/a",
    score: 45,
    rows: [
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: a global brand's local site",
    url: "https://paypal.com.br/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: a global brand's site in a country we don't cover",
    url: "https://paypal.com.ar/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: any other brand there",
    url: "https://commbank.com.ar/a",
    score: 45,
    rows: [
      ["Uses the name \"commbank\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: its own name on an ending of one part",
    url: "https://westpac.tv/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: a site we know, on an ending we don't",
    url: "https://harveynorman.com.my/a",
    region: "IE",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: on an ending the registry vets",
    url: "https://paypal.example.gov/a",
    region: "US",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: a site that ends like a listed one",
    url: "https://paypalrevenue.ie/a",
    region: "IE",
    score: 45,
    rows: [
      ["Uses the name \"paypal\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: a global brand on an open ending",
    url: "https://paypal.com.co/a",
    score: 45,
    rows: [
      ["Uses the name \"paypal\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: a global brand on a listed ending",
    url: "https://amazon.org.uk/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: another region's brand",
    url: "https://barclays-help.com/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: the same brand at home",
    url: "https://barclays-help.com/a",
    region: "GB",
    score: 45,
    rows: [
      ["Uses the name \"barclays\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: in a region we don't cover",
    url: "https://westpac-help.com/a",
    region: "ZZ",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: a global brand in a region we don't cover",
    url: "https://paypal-help.com/a",
    region: "ZZ",
    score: 45,
    rows: [
      ["Uses the name \"paypal\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: a spelling only a copy uses",
    url: "https://govuk.com/a",
    region: "GB",
    score: 45,
    rows: [
      ["Uses the name \"govuk\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: a word that holds it",
    url: "https://purchasealerts.com/a",
    region: "US",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: a word that holds it, and the brand",
    url: "https://purchasechase.com/a",
    region: "US",
    score: 45,
    rows: [
      ["Uses the name \"chase\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: Anzac Day",
    url: "https://anzacday.org.au/a",
    score: 0,
    rows: [],
  },
  {
    label: "A brand's name: Anzac Day, asking for a login",
    url: "https://anzacday-login.com/a",
    score: 55,
    rows: [
      ["Uses the name \"anz\" in a web address that isn't theirs", 45],
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "A brand's name: Anzac Day, and the brand",
    url: "https://anzacday-anz.com/a",
    score: 45,
    rows: [
      ["Uses the name \"anz\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A brand's name: Anzac Day, and a securities firm",
    url: "https://anzacday-securities.com/a",
    score: 0,
    rows: [],
  },
  // ── A short brand's name ──
  {
    label: "A short brand's name: as a word",
    url: "https://agl-billing.com/a",
    score: 45,
    rows: [
      ["Uses the name \"agl\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A short brand's name: inside a word",
    url: "https://eagleshop.com/a",
    score: 0,
    rows: [],
  },
  {
    label: "A short brand's name: as a word in a subdomain",
    url: "https://agl.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "A short brand's name: its own site",
    url: "https://agl.com.au/a",
    score: 0,
    rows: [],
  },
  {
    label: "A short brand's name: on an open government ending",
    url: "https://agl.gov.co/a",
    score: 45,
    rows: [
      ["Uses the name \"agl\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A short brand's name: a long one and a short one",
    url: "https://bankofscotland-ee.com/a",
    region: "GB",
    score: 90,
    rows: [
      ["Uses the name \"bankofscotland\" in a web address that isn't theirs", 45],
      ["Uses the name \"ee\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A short brand's name: two short ones",
    url: "https://agl-hcf.com/a",
    score: 90,
    rows: [
      ["Uses the name \"agl\" in a web address that isn't theirs", 45],
      ["Uses the name \"hcf\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A short brand's name: a short and a long one",
    url: "https://agl-westpac.com/a",
    score: 90,
    rows: [
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
      ["Uses the name \"agl\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "A short brand's name: a long name that holds another, and a short one",
    url: "https://rbs-royalbankofscotland.com/a",
    region: "GB",
    score: 100,
    rows: [
      ["Uses the name \"royalbankofscotland\" in a web address that isn't theirs", 45],
      ["Uses the name \"bankofscotland\" in a web address that isn't theirs", 45],
      ["Uses the name \"rbs\" in a web address that isn't theirs", 45],
      ["The points add up to 135", -35],
    ],
  },
  {
    label: "A short brand's name: a short brand that a longer one in the address holds",
    url: "https://bt-skybroadband-sky.com/a",
    region: "GB",
    score: 90,
    rows: [
      ["Uses the name \"skybroadband\" in a web address that isn't theirs", 45],
      ["Uses the name \"bt\" in a web address that isn't theirs", 45],
    ],
  },
  // ── Another country's ending ──
  {
    label: "Another country's ending: a brand nobody lists there",
    url: "https://commbank.co.nz/a",
    score: 15,
    rows: [
      ["Uses the name \"commbank\" with another country's ending (.co.nz)", 15],
    ],
  },
  {
    label: "Another country's ending: a short brand",
    url: "https://hcf.co.uk/a",
    score: 15,
    rows: [
      ["Uses the name \"hcf\" with another country's ending (.co.uk)", 15],
    ],
  },
  {
    label: "Another country's ending: a site we know",
    url: "https://jbhifi.co.nz/a",
    score: 0,
    rows: [],
  },
  {
    label: "Another country's ending: a listed foreign site",
    url: "https://ebay.co.uk/a",
    score: 0,
    rows: [],
  },
  {
    label: "Another country's ending: at home",
    url: "https://commbank.com.au/a",
    score: 0,
    rows: [],
  },
  {
    label: "Another country's ending: a single ending",
    url: "https://commbank.de/a",
    score: 0,
    rows: [],
  },
  {
    label: "Another country's ending: an ending nobody vets",
    url: "https://commbank.org.uk/a",
    score: 15,
    rows: [
      ["Uses the name \"commbank\" with another country's ending (.org.uk)", 15],
    ],
  },
  {
    label: "Another country's ending: an ending the registry vets",
    url: "https://commbank.gov.uk/a",
    score: 0,
    rows: [],
  },
  {
    label: "Another country's ending: a global brand",
    url: "https://netflix.co.nz/a",
    score: 0,
    rows: [],
  },
  {
    label: "Another country's ending: asking for a login",
    url: "https://commbank.co.nz/login",
    score: 25,
    rows: [
      ["Uses the name \"commbank\" with another country's ending (.co.nz)", 15],
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "Another country's ending: with more in front",
    url: "https://www.commbank.co.nz/a",
    score: 15,
    rows: [
      ["Uses the name \"commbank\" with another country's ending (.co.nz)", 15],
    ],
  },
  // ── One letter away ──
  {
    label: "One letter away: a neighbouring key",
    url: "https://oaypal.com/a",
    score: 35,
    rows: [
      ["One letter away from \"paypal\"", 35],
    ],
  },
  {
    label: "One letter away: a doubled letter",
    url: "https://payppal.com/a",
    score: 35,
    rows: [
      ["One letter away from \"paypal\"", 35],
    ],
  },
  {
    label: "One letter away: swapped letters",
    url: "https://amaozn.com/a",
    score: 35,
    rows: [
      ["One letter away from \"amazon\"", 35],
    ],
  },
  {
    label: "One letter away: a doubled last letter, which holds the brand",
    url: "https://paypall.com/a",
    score: 45,
    rows: [
      ["Uses the name \"paypal\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "One letter away: a short-list brand, doubled at the end",
    url: "https://startrackk.com/a",
    score: 35,
    rows: [
      ["One letter away from \"startrack\"", 35],
    ],
  },
  {
    label: "One letter away: a misspelt name in a subdomain",
    url: "https://oaypal.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "One letter away: on a government address",
    url: "https://oaypal.gov.au/a",
    score: 5,
    rows: [],
  },
  {
    label: "One letter away: two letters away",
    url: "https://oaypak.com/a",
    score: 0,
    rows: [],
  },
  {
    label: "One letter away: the brand itself",
    url: "https://paypal.com/a",
    score: 0,
    rows: [],
  },
  {
    label: "One letter away: another region's brand",
    url: "https://barclayz.com/a",
    region: "GB",
    score: 35,
    rows: [
      ["One letter away from \"barclays\"", 35],
    ],
  },
  {
    label: "One letter away: in a region we don't cover",
    url: "https://oaypal.com/a",
    region: "ZZ",
    score: 35,
    rows: [
      ["One letter away from \"paypal\"", 35],
    ],
  },
  // ── Letters from other alphabets ──
  {
    label: "Letters from other alphabets: Cyrillic mixed in",
    url: "https://commbаnk.com/a",
    score: 45,
    rows: [
      ["Mixes in letters that only look ordinary", 45],
    ],
  },
  {
    label: "Letters from other alphabets: an ordinary accent",
    url: "https://münchen.de/a",
    score: 10,
    rows: [
      ["Uses letters from outside the English alphabet", 10],
    ],
  },
  {
    label: "Letters from other alphabets: in a later part of the name",
    url: "https://www.münchen.de/a",
    score: 10,
    rows: [
      ["Uses letters from outside the English alphabet", 10],
    ],
  },
  {
    label: "Letters from other alphabets: a whole name in Cyrillic",
    url: "https://пример.com/a",
    score: 10,
    rows: [
      ["Uses letters from outside the English alphabet", 10],
    ],
  },
  {
    label: "Letters from other alphabets: already encoded",
    url: "https://xn--mnchen-3ya.de/a",
    score: 10,
    rows: [
      ["Uses letters from outside the English alphabet", 10],
    ],
  },
  {
    label: "Letters from other alphabets: encoded, with the original given",
    url: "https://xn--commbnk-6fg.com/a",
    original: "https://commbаnk.com/a",
    score: 45,
    rows: [
      ["Mixes in letters that only look ordinary", 45],
    ],
  },
  {
    label: "Letters from other alphabets: encoded, without it",
    url: "https://xn--commbnk-6fg.com/a",
    score: 45,
    rows: [
      ["Mixes in letters that only look ordinary", 45],
    ],
  },
  {
    label: "Letters from other alphabets: made ordinary before we saw it",
    url: "https://commbank.com/a",
    original: "https://commbаnk.com/a",
    score: 0,
    rows: [],
  },
  {
    label: "Letters from other alphabets: hyphens in the original",
    url: "https://xn--mnchen-3ya.de/a",
    original: "https://münchen-a-b-c.de/a",
    score: 30,
    rows: [
      ["Uses letters from outside the English alphabet", 10],
      ["Lots of hyphens in the web address (3)", 20],
    ],
  },
  {
    label: "Letters from other alphabets: wrapped, with letters mixed in",
    url: "https://urldefense.com/v3/__https://commbаnk.com/a__;!!x",
    score: 45,
    rows: [
      ["An email security service changed this link — the real address is xn--commbnk-6fg.com", 0],
      ["Mixes in letters that only look ordinary", 45],
    ],
  },
  {
    label: "Letters from other alphabets: three real hyphens",
    url: "https://münchen-bank-hilfe-web.de/a",
    score: 30,
    rows: [
      ["Uses letters from outside the English alphabet", 10],
      ["Lots of hyphens in the web address (3)", 20],
    ],
  },
  {
    label: "Letters from other alphabets: two real hyphens",
    url: "https://münchen-bank-hilfe.de/a",
    score: 10,
    rows: [
      ["Uses letters from outside the English alphabet", 10],
    ],
  },
  // ── Hyphens ──
  {
    label: "Hyphens: three",
    url: "https://a-b-c-d.org/a",
    score: 20,
    rows: [
      ["Lots of hyphens in the web address (3)", 20],
    ],
  },
  {
    label: "Hyphens: two",
    url: "https://a-b-c.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "Hyphens: four, over the whole address",
    url: "https://a-b.c-d.e-f.g-h.org/a",
    score: 20,
    rows: [
      ["Lots of hyphens in the web address (4)", 20],
    ],
  },
  {
    label: "Hyphens: three in the path",
    url: "https://example.org/a-b-c-d",
    score: 0,
    rows: [],
  },
  // ── The rest of the address ──
  {
    label: "The rest of the address: no secure connection",
    url: "http://example.org/a",
    score: 15,
    rows: [
      ["No secure connection (no HTTPS)", 15],
    ],
  },
  {
    label: "The rest of the address: no secure connection, in capitals",
    url: "HTTP://example.org/a",
    score: 15,
    rows: [
      ["No secure connection (no HTTPS)", 15],
    ],
  },
  {
    label: "The rest of the address: 200 characters",
    url: "https://example.org/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    score: 0,
    rows: [],
  },
  {
    label: "The rest of the address: 201 characters",
    url: "https://example.org/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    score: 15,
    rows: [
      ["Very long link", 15],
    ],
  },
  {
    label: "The rest of the address: 200 characters and a full stop",
    url: "https://example.org/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.",
    score: 0,
    rows: [],
  },
  {
    label: "The rest of the address: 200 characters, longer once encoded",
    url: "https://example.org/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaé",
    score: 0,
    rows: [],
  },
  {
    label: "The rest of the address: six parts",
    url: "https://a.b.c.d.example.org/a",
    score: 20,
    rows: [
      ["Too many parts in the web address", 20],
    ],
  },
  {
    label: "The rest of the address: five parts",
    url: "https://a.b.c.example.org/a",
    score: 0,
    rows: [],
  },
  {
    label: "The rest of the address: login",
    url: "https://example.org/LOGIN",
    score: 10,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "The rest of the address: signin",
    url: "https://example.org/a?b=signin",
    score: 10,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "The rest of the address: verify",
    url: "https://verify.example.org/a",
    score: 10,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "The rest of the address: secure",
    url: "https://example.org/a#secure",
    score: 10,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "The rest of the address: two such words, scored once",
    url: "https://example.org/login/verify",
    score: 10,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "The rest of the address: no such word",
    url: "https://example.org/log-in",
    score: 0,
    rows: [],
  },
  // ── A sign-in address ──
  {
    label: "A sign-in address: oauth2 on any site",
    url: "https://example.org/a/oauth2/b",
    score: 15,
    rows: [
      ["Has a sign-in address like Microsoft's or Google's, on a site we don't know as a sign-in service", 15],
    ],
  },
  {
    label: "A sign-in address: openid on any site",
    url: "https://example.org/OpenID/b",
    score: 15,
    rows: [
      ["Has a sign-in address like Microsoft's or Google's, on a site we don't know as a sign-in service", 15],
    ],
  },
  {
    label: "A sign-in address: at the end of the path",
    url: "https://example.org/oauth2",
    score: 0,
    rows: [],
  },
  {
    label: "A sign-in address: in the query",
    url: "https://example.org/a?b=/oauth2/c",
    score: 0,
    rows: [],
  },
  {
    label: "A sign-in address: Microsoft's own",
    url: "https://login.microsoftonline.com/common/oauth2/v2.0",
    score: 10,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "A sign-in address: a subdomain of a sign-in service",
    url: "https://acme.okta.com/oauth2/default",
    score: 0,
    rows: [],
  },
  {
    label: "A sign-in address: a subdomain of Microsoft's",
    url: "https://a.login.microsoftonline.com/oauth2/b",
    score: 25,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
      ["Has a sign-in address like Microsoft's or Google's, on a site we don't know as a sign-in service", 15],
    ],
  },
  {
    label: "A sign-in address: login.live.com",
    url: "https://login.live.com/oauth2/b",
    score: 10,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "A sign-in address: login.windows.net",
    url: "https://login.windows.net/oauth2/b",
    score: 10,
    rows: [
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "A sign-in address: account.microsoft.com",
    url: "https://account.microsoft.com/oauth2/b",
    score: 0,
    rows: [],
  },
  {
    label: "A sign-in address: accounts.google.com",
    url: "https://accounts.google.com/oauth2/b",
    score: 0,
    rows: [],
  },
  {
    label: "A sign-in address: appleid.apple.com",
    url: "https://appleid.apple.com/oauth2/b",
    score: 0,
    rows: [],
  },
  {
    label: "A sign-in address: acme.auth0.com",
    url: "https://acme.auth0.com/oauth2/b",
    score: 0,
    rows: [],
  },
  {
    label: "A sign-in address: another Google page",
    url: "https://www.google.com/oauth2/a",
    score: 15,
    rows: [
      ["Has a sign-in address like Microsoft's or Google's, on a site we don't know as a sign-in service", 15],
    ],
  },
  // ── Not scored by these rules ──
  {
    label: "Not scored by these rules: a listed official site",
    url: "http://ato.gov.au/login",
    score: 5,
    rows: [],
  },
  {
    label: "Not scored by these rules: a listed site that leads on to a stranger",
    url: "https://ato.gov.au/go?url=https://example.net/login",
    score: 25,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "Not scored by these rules: a brand's name on an official site that leads on to a stranger",
    url: "https://westpac.ato.gov.au/go?url=https://example.net/a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Not scored by these rules: a misspelling on an official site that leads on to a stranger",
    url: "https://oaypal.gov.au/go?url=https://example.net/a",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Not scored by these rules: a brand's name on a listed site that leads on to a stranger",
    url: "https://paypal.revenue.ie/go?url=https://example.net/a",
    region: "IE",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "Not scored by these rules: not an address",
    url: "https://",
    score: 60,
    rows: [],
  },
  {
    label: "Not scored by these rules: a listed official site elsewhere",
    url: "https://ato.gov.au/a",
    region: "GB",
    score: 0,
    rows: [],
  },
  // ── An address inside ──
  {
    label: "An address inside: the inner one is worse",
    url: "https://example.org/go?url=https://westpac-help.tk/a",
    score: 75,
    rows: [
      ["Has another address inside it, and may take you there: hxxps://westpac-help[.]tk/a", 0],
      ["The web address ends in .tk", 30],
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
      ["Uses a well-known site to send you somewhere else", 0],
    ],
  },
  {
    label: "An address inside: the inner one is no worse",
    url: "https://westpac-help.tk/go?url=https://example.tk/a",
    score: 90,
    rows: [
      ["The web address ends in .tk", 30],
      ["Uses a well-known site to send you somewhere else", 15],
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
    ],
  },
  {
    label: "An address inside: a brand's site leading to its own name",
    url: "https://www.qantas.com/a?url=https://qantas.example.org/b",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  {
    label: "An address inside: a brand's site leading to a copy",
    url: "https://www.qantas.com/a?url=https://qantas-login.org/b",
    score: 55,
    rows: [
      ["Has another address inside it, and may take you there: hxxps://qantas-login[.]org/b", 0],
      ["Uses the name \"qantas\" in a web address that isn't theirs", 45],
      ["Has a word like login, verify or secure in it", 10],
      ["Uses a well-known site to send you somewhere else", 0],
      ["Has a word like login, verify or secure in it", 0],
    ],
  },
  {
    label: "An address inside: a brand's site leading to its name and a bad ending",
    url: "https://www.qantas.com/a?url=https://qantas.example.tk/b",
    score: 75,
    rows: [
      ["Has another address inside it, and may take you there: hxxps://qantas[.]example[.]tk/b", 0],
      ["The web address ends in .tk", 30],
      ["Uses the name \"qantas\" in a web address that isn't theirs", 45],
      ["Uses a well-known site to send you somewhere else", 0],
    ],
  },
  {
    label: "An address inside: a brand's site leading to its page at a help desk",
    url: "https://auspost.com.au/a?url=https://auspost-paypal.zendesk.com/b",
    score: 90,
    rows: [
      ["Has another address inside it, and may take you there: hxxps://auspost-paypal[.]zendesk[.]com/b", 0],
      ["Uses the name \"paypal\" in a web address that isn't theirs", 45],
      ["Uses the name \"auspost\" in a web address that isn't theirs", 45],
      ["Uses a well-known site to send you somewhere else", 0],
    ],
  },
  {
    label: "An address inside: a short brand's site leading to its own name",
    url: "https://www.agl.com.au/a?url=https://agl-energy.org/b",
    score: 15,
    rows: [
      ["Uses a well-known site to send you somewhere else", 15],
    ],
  },
  // ── Together, for the order of the rows ──
  {
    label: "Together, for the order of the rows: much of it",
    url: "http://bit.ly.westpac-hcf-a.b.c.pages.dev/ipfs/QmYwAPJzv5CZsnAzt8auVZRnY3Yz/oauth2/login?url=https://example.net/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    score: 100,
    rows: [
      ["Stored on a network where pages can't be taken down (IPFS)", 40],
      ["Hosted on pages.dev", 35],
      ["Uses a well-known site to send you somewhere else", 15],
      ["Uses the name \"westpac\" in a web address that isn't theirs", 45],
      ["No secure connection (no HTTPS)", 15],
      ["Very long link", 15],
      ["Too many parts in the web address", 20],
      ["Has a word like login, verify or secure in it", 10],
      ["Has a sign-in address like Microsoft's or Google's, on a site we don't know as a sign-in service", 15],
      ["The points add up to 210", -110],
    ],
  },
  {
    label: "Together, for the order of the rows: a sign-in name and an ending",
    url: "http://acme.registermymfa.tk/verify",
    score: 85,
    rows: [
      ["A company name stuck onto a general sign-in address", 30],
      ["The web address ends in .tk", 30],
      ["No secure connection (no HTTPS)", 15],
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "Together, for the order of the rows: wrapped, with a sign-in name",
    url: "https://urldefense.com/v3/__https://acme.registermymfa.com/verify__;!!x",
    score: 40,
    rows: [
      ["An email security service changed this link — the real address is acme.registermymfa.com", 0],
      ["A company name stuck onto a general sign-in address", 30],
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "Together, for the order of the rows: a misspelling and what follows",
    url: "http://oaypal.tk/login",
    score: 90,
    rows: [
      ["The web address ends in .tk", 30],
      ["One letter away from \"paypal\"", 35],
      ["No secure connection (no HTTPS)", 15],
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
  {
    label: "Together, for the order of the rows: another country's ending and what follows",
    url: "http://a-b-c-d.commbank.co.nz/oauth2/login",
    score: 75,
    rows: [
      ["Uses the name \"commbank\" with another country's ending (.co.nz)", 15],
      ["Lots of hyphens in the web address (3)", 20],
      ["No secure connection (no HTTPS)", 15],
      ["Has a word like login, verify or secure in it", 10],
      ["Has a sign-in address like Microsoft's or Google's, on a site we don't know as a sign-in service", 15],
    ],
  },
  {
    label: "Together, for the order of the rows: a number and what follows",
    url: "http://203.0.113.9/oauth2/login?url=https://example.net",
    score: 90,
    rows: [
      ["Uses a bare number (an IP address) where a website name should be", 35],
      ["Uses a well-known site to send you somewhere else", 15],
      ["No secure connection (no HTTPS)", 15],
      ["Has a word like login, verify or secure in it", 10],
      ["Has a sign-in address like Microsoft's or Google's, on a site we don't know as a sign-in service", 15],
    ],
  },
  {
    label: "Together, for the order of the rows: mixed letters and what follows",
    url: "http://a-b-c-commbаnk.tk/login",
    score: 100,
    rows: [
      ["The web address ends in .tk", 30],
      ["Mixes in letters that only look ordinary", 45],
      ["Lots of hyphens in the web address (3)", 20],
      ["No secure connection (no HTTPS)", 15],
      ["Has a word like login, verify or secure in it", 10],
      ["The points add up to 120", -20],
    ],
  },
  {
    label: "Together, for the order of the rows: a brand and an accent",
    url: "https://paypal-münchen.com/a",
    score: 55,
    rows: [
      ["Uses the name \"paypal\" in a web address that isn't theirs", 45],
      ["Uses letters from outside the English alphabet", 10],
    ],
  },
  {
    label: "Together, for the order of the rows: a shortener and what follows",
    url: "http://a.b.c.d.bit.ly/login?u=https://example.net",
    score: 100,
    rows: [
      ["Shortened link", 40],
      ["Uses a well-known site to send you somewhere else", 15],
      ["No secure connection (no HTTPS)", 15],
      ["Too many parts in the web address", 20],
      ["Has a word like login, verify or secure in it", 10],
    ],
  },
];

describe("link rules, pinned before the registry conversion", () => {
  it.each(cases)("$label", ({ url, region = "AU", original, score, rows }) => {
    const result = checkUrl(url, blocklist, region, original);
    const found = (result.signals ?? []).map((s): Row => {
      expect(["link", "score"]).toContain(s.source);
      return [said(s.text), s.points];
    });
    expect({ score: result.score, rows: found }).toEqual({ score, rows });
  });
});
