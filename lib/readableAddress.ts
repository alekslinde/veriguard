// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Addresses as the verdict email writes them: "evil (dot) tk".
//
// A mail program turns anything shaped like an address into a link, and the
// reply must never hold a live one back to the scam. The usual way to prevent
// that, "hxxps://evil[.]tk/login", means nothing to most of the people who read
// it. So only the site's name is given, with its dots as words.
//
// Every dot, not just the last: "commbank.com (dot) au" still holds a
// commbank.com to tap.
//
// Pure module: no React, no I/O.

import { decodeHostname } from "@veriguard/detect/punycode";
import { refang, stripTrailingPunctuation, withScheme } from "@veriguard/detect/urlSanitizer";

const spelled = (dotted: string) => dotted.replace(/\./g, " (dot) ");

/**
 * Whether words joined by dots could be opened: a name whose ending has two
 * characters or more, or an IP address. "e.g" and "1.50" are neither.
 */
export const isAddress = (dotted: string) =>
  /\.[a-z][a-z0-9-]+$/i.test(dotted) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(dotted);

/** What a site's name is made of. "www.=" is half a link, and names nothing. */
const SITE_NAME = /^[\p{L}\p{M}\p{N}_-]+(?:\.[\p{L}\p{M}\p{N}_-]+)+$|^\[[\da-f:.]+\]$/iu;

/** The site a link goes to, or "" where it names none. */
export function readableSite(link: string): string {
  try {
    const host = decodeHostname(new URL(withScheme(refang(link))).hostname).replace(/^www\.(?=.*\.)/i, "");
    return SITE_NAME.test(host) ? spelled(host) : "";
  } catch {
    return "";
  }
}

/** An email address, or the name that stands in for one. */
export function readableEmail(address: string): string {
  const at = address.lastIndexOf("@");
  if (at < 0) return readableText(address);
  return `${spelled(address.slice(0, at)).replace(/@/g, " (at) ")} (at) ${spelled(address.slice(at + 1))}`;
}

/** Text with each address in it made readable. The rest stays as it is. */
export function readableText(text: string): string {
  return refang(text)
    .replace(/https?:\/\/[^\s"'>]+/gi, (match) => {
      const link = stripTrailingPunctuation(match);
      // A "…" says that the link was shortened, and only its site is left here.
      return (readableSite(link) || "an address we couldn't read") + match.slice(link.length).replace("…", "");
    })
    .replace(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g, readableEmail)
    .replace(/\b[a-zA-Z0-9\-]+(?:\.[a-zA-Z0-9\-]+)+\b/g, (dotted) => (isAddress(dotted) ? spelled(dotted) : dotted));
}
