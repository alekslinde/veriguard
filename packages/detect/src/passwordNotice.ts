// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// When "password" is not the message asking for one.
//
// Every "reset your password" email the reader requested was told it "Asks for
// sensitive info". Measured 2026-12-23: eight genuine notices scored 21 to 41.
//
// The words alone cannot settle it, because a phishing reset is worded the same.
// What differs is where the link goes, so this only answers yes when every link
// stays with the sender.

import { extractBareHosts } from "./bareHost";
import { isOfficialHost } from "./organisationHosts";
import { registrableDomain, registrableLabel } from "./publicSuffix";
import type { RegionPack } from "./regions";
import { unwrapSecurityLink } from "./linkWrappers";
import { stripTrailingPunctuation, withScheme } from "./urlSanitizer";

const withoutUrls = (text: string) => text.replace(/https?:\/\/\S+/gi, " ");

/** The reader is told to hand over, or prove, the password they have now. */
const HANDOVER =
  /\b(?:confirm|verify|validate|enter|send|give|tell|provide|submit|share|type|keep|reply\s+with|update)\b[^.!?\n]{0,40}\bpasswords?\b/i;

/** The password is about to expire, which is a pretext and not a reset. */
const EXPIRY = /\bpasswords?\b[^.!?\n]{0,40}\bexpir/i;

/**
 * Whether the text could be a notice about a password rather than a request for
 * it. Says nothing about who sent it, so never use it on its own.
 */
export function readsAsPasswordNotice(text: string): boolean {
  const prose = withoutUrls(text);
  return !HANDOVER.test(prose) && !EXPIRY.test(prose);
}

/** The sender's name spells its own domain: GitHub at github.com. */
function nameMatchesDomain(display: string, domain: string): boolean {
  const label = registrableLabel(domain).replace(/-/g, "");
  if (label.length < 3) return false;
  const words = display.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, 12);
  return words.some((_, from) => {
    let joined = "";
    for (const word of words.slice(from)) {
      joined += word;
      if (joined === label) return true;
      if (joined.length > label.length) return false;
    }
    return false;
  });
}

/**
 * Whether an email's sender is who it says, as far as names go, and every link
 * and address in the body is on the sender's own domain.
 *
 * The From line can be forged. That gains nothing here: the links would still
 * have to go to the real site.
 */
export function linksStayWithSender(
  { display, domain, body }: { display: string; domain: string; body: string },
  pack: Pick<
    RegionPack,
    "authorityOwnDomains" | "legitDomains" | "trustedHostSuffixes" | "suspiciousTlds"
  >,
): boolean {
  const own = registrableDomain(domain);
  if (!own || !(nameMatchesDomain(display, domain) || isOfficialHost(domain, pack))) return false;

  const urls = body.match(/https?:\/\/\S+/gi) ?? [];
  const rest = withoutUrls(body);
  // Anchored at a token start, so a long run with no "@" is scanned once.
  const mailDomains = [...rest.matchAll(/(?<!\S)\S+@(\S+)/g)].map((m) => m[1]);
  return [...urls, ...extractBareHosts(rest, pack.suspiciousTlds), ...mailDomains].every((raw) => {
    const link = stripTrailingPunctuation(raw);
    try {
      const { hostname } = new URL(withScheme(unwrapSecurityLink(link) ?? link));
      return registrableDomain(hostname) === own;
    } catch {
      return false;
    }
  });
}
