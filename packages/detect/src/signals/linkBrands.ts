// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A company's name in a web address: on somebody else's site, on another country's
// ending, or misspelt by one letter.
//
// Which brands get copied depends on the region more than anything else here, so
// the names come from the pack. Whose address it is comes from `brandAddress`.

import { readBrandAddress, withoutLookalikeWords } from "../brandAddress";
import { findKeyboardTypo } from "../keyboardAdjacency";
import { isOrganisationHost } from "../organisationHosts";
import type { Context, SignalDef } from "../signalRegistry";
import { row } from "./shared";

const addressOf = (ctx: Context) => readBrandAddress(ctx.hostname ?? "", ctx.pack);

/**
 * The brands named in an address that isn't theirs.
 *
 * A long name counts anywhere in the address. A short one has to be a word of the
 * registered name, or "agl" would be found in "eagleshop". It also gives way to a
 * longer name around it, which has counted already.
 */
function borrowedNames(ctx: Context): string[] {
  const address = addressOf(ctx);
  if (!address) return [];
  const host = ctx.hostname ?? "";
  const { substring, word } = ctx.pack.typosquatBrands;
  const borrowed = (brand: string) => !address.owns(brand) && !ctx.address?.own.includes(brand);
  const searched = withoutLookalikeWords(host);
  return [
    ...substring.filter((brand) => searched.includes(brand) && borrowed(brand)),
    ...word.filter((brand) =>
      address.labelWords.includes(brand) && borrowed(brand)
      && !substring.some((longer) => longer.includes(brand) && host.includes(longer))),
  ];
}

/**
 * The brand an address misspells by one keystroke, unless the rule above has
 * counted it: "paypall" holds "paypal".
 *
 * Only a long name can have been. "startrackk" holds "startrack", but that rule
 * never looks for a short name inside a word, so asking of both lists left it
 * unscored.
 */
function misspeltBrand(ctx: Context): string | undefined {
  const address = addressOf(ctx);
  if (!address) return undefined;
  const { substring, word } = ctx.pack.typosquatBrands;
  // Both lists: every candidate is within a letter of the brand, so a short brand
  // cannot match inside a longer word here.
  const brand = findKeyboardTypo(address.label, [...substring, ...word]);
  if (brand === null) return undefined;
  const counted = substring.includes(brand) && ctx.hostname?.includes(brand);
  return counted ? undefined : brand;
}

/** What a fake sign-in or refund page calls itself, and the words that go with it. */
const SIGN_IN_WORDS = new Set(["login", "signin", "verify", "verification", "unlock", "refund"]);
const FILLER_WORDS = new Set([
  "account", "alert", "billing", "customer", "id", "online", "secure", "security", "service", "support", "update",
]);

/**
 * A name too ordinary for the lists above, in an address made only of it and words for
 * signing in: apple-login.com, irs-refund-verify.com. Each scored 10.
 *
 * Every word has to fit, so apple-pie-recipes.com and target-security.com don't. Only
 * names the region lists, and "apple", which no list can hold: it is a fruit.
 */
function nameWithSignIn(ctx: Context): string | undefined {
  const address = addressOf(ctx);
  const host = ctx.hostname ?? "";
  if (!address || address.labelWords.length < 2 || isOrganisationHost(host, ctx.pack)) return undefined;
  const { authorityMentions, brandMentions, caseSensitiveAuthorities, typosquatBrands } = ctx.pack;
  const scored = [...typosquatBrands.substring, ...typosquatBrands.word];
  const words = address.labelWords.map((word) => word.toLowerCase());
  const rest = words.filter((word) => !SIGN_IN_WORDS.has(word) && !FILLER_WORDS.has(word));
  const [name] = rest;
  if (rest.length !== 1 || !words.some((word) => SIGN_IN_WORDS.has(word))) return undefined;
  if (scored.some((brand) => host.includes(brand)) || caseSensitiveAuthorities.includes(name)) return undefined;
  const listed = name === "apple" || authorityMentions.includes(name) || brandMentions.word.includes(name);
  return listed && !ctx.address?.own.includes(name) ? name : undefined;
}

/** Amazon's cloud service.The domain is Amazon's own; what is on it is whoever rents the space. */
const AMAZON_CLOUD = /(?:^|\.)amazonaws\.com(?:\.cn)?$/;

/** Whether the only "amazon" in the address is the cloud service's own name. */
const isAmazonCloud = (brand: string, host: string): boolean =>
  brand === "amazon" && AMAZON_CLOUD.test(host) && !host.replace(AMAZON_CLOUD, "").includes(brand);

export const LINK_BRAND_SIGNALS: readonly SignalDef[] = [
  {
    // "isn't theirs" rather than "looks like it's impersonating": the reader is
    // deciding whether to trust a link, and a hedge leaves them to weigh it up.
    id: "url.brand",
    reads: ["hostname", "address"],
    channels: ["url"],
    weight: 45,
    kind: "epistemic",
    evaluate: (ctx) =>
      borrowedNames(ctx).map((brand) => ({
        text: isAmazonCloud(brand, ctx.hostname ?? "")
          ? "On Amazon's cloud service, where anyone can put a page or file — it isn't Amazon's own website"
          : `Uses the name "${brand}" in a web address that isn't theirs — a classic trick for a fake website`,
        source: "link",
      })),
  },
  {
    // With `url.words`, which sees the same "login", a likely scam.
    id: "url.nameAndSignIn",
    reads: ["hostname", "address"],
    channels: ["url"],
    weight: 35,
    kind: "epistemic",
    evaluate: (ctx) => {
      const name = nameWithSignIn(ctx);
      return row(
        name !== undefined,
        `Puts "${name}" beside words like login or refund in a web address — the real one signs you in on its own website, not on an address like this`,
        "link",
      );
    },
  },
  {
    // The exact name of a brand, on the ending of a country no pack lists it in:
    // commbank.co.nz (#599). The address alone cannot say whose site it is. Probed
    // 2026-12-22, 498 such names resolved: some were the brand (ebay.co.uk,
    // jbhifi.co.nz), some an unrelated business (hcf.co.uk is a financial adviser),
    // and some were for sale. So this asks the reader to check and accuses no one.
    // At 15 a plain address stays safe, and one asking for a login reads suspicious.
    id: "url.foreignEnding",
    reads: ["hostname"],
    channels: ["url"],
    weight: 15,
    kind: "epistemic",
    evaluate: (ctx) => {
      const address = addressOf(ctx);
      const { substring, word } = ctx.pack.typosquatBrands;
      const brand = [...substring, ...word].find((name) => name === address?.label);
      const ending = brand === undefined ? undefined : address?.foreignEndingFor(brand);
      return row(
        ending !== undefined,
        `Uses the name "${brand}" with another country's ending (.${ending}) — this could be its site there, a different business or a copy. Compare it with the address you normally use before you sign in or pay.`,
        "link",
      );
    },
  },
  {
    // "payppal.com" holds no brand's name, so the rule above can't see it. This is
    // about keystrokes, so it needs no research per country and works without a pack.
    // Below that rule's weight, because a near miss is a guess and a name is not.
    id: "url.misspelt",
    reads: ["hostname"],
    channels: ["url"],
    weight: 35,
    kind: "epistemic",
    evaluate: (ctx) => {
      const brand = misspeltBrand(ctx);
      return row(
        brand !== undefined,
        `One letter away from "${brand}" — scammers register misspelt addresses and wait for people to make a typing mistake`,
        "link",
      );
    },
  },
];
