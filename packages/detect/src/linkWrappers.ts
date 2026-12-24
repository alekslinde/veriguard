// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Email security services rewrite every link in a message to pass through their
// own checker: Proofpoint's urldefense.com, Outlook's Safe Links and Barracuda's
// Link Protection. The real
// address is still written inside, so it can be read without fetching anything.
//
// Phishing arrives wrapped (Cloudflare, 30 Jul 2025), and so does all other mail
// at a company that uses one of these. Scoring the wrapper would punish that
// mail and still say nothing about where the link goes, so the wrapper is
// removed and the real address is scored.

import { normaliseHost } from "./hostname";
import { withScheme } from "./urlSanitizer";

/** A wrapper around a wrapper happens when mail crosses two companies. */
const MAX_LAYERS = 3;

function unwrapOnce(written: string): string | null {
  // Copied from an email's source, "&" is written "&amp;".
  const link = written.replace(/&amp;/gi, "&");
  let url: URL;
  try {
    url = new URL(withScheme(link));
  } catch {
    return null;
  }
  const host = normaliseHost(url.hostname);
  let inner: string | null = null;

  if (/^urldefense(?:\.proofpoint)?\.(?:com|us)$/.test(host)) {
    if (url.pathname.startsWith("/v3/")) {
      // v3/__https://example.com/page__;!!token. The path may have had its
      // double slash collapsed by an earlier normalisation.
      const start = link.indexOf("/v3/__");
      const end = link.indexOf("__;", start + 6);
      if (start !== -1 && end !== -1) inner = link.slice(start + 6, end).replace(/^(https?:)\/+/i, "$1//");
    } else {
      inner = url.searchParams.get("u");
      // v2 writes "-3A" for ":" and "_" for "/".
      if (inner && url.pathname.startsWith("/v2/")) {
        inner = inner
          .replace(/_/g, "/")
          .replace(/-([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      }
    }
  } else if (host.endsWith(".safelinks.protection.outlook.com")) {
    inner = url.searchParams.get("url");
  } else if (host === "linkprotect.cudasvc.com") {
    inner = url.searchParams.get("a");
  }

  if (!inner || !/^https?:\/\//i.test(inner)) return null;
  try {
    // v3 writes "*" for characters it cannot carry. A host with one is unreadable.
    return new URL(inner).hostname.includes("*") ? null : inner;
  } catch {
    return null;
  }
}

/** The real address inside a security service's link, or null if it is not one. */
export function unwrapSecurityLink(link: string): string | null {
  let current: string | null = null;
  for (let i = 0; i < MAX_LAYERS; i++) {
    const inner = unwrapOnce(current ?? link);
    if (inner === null) break;
    current = inner;
  }
  return current;
}
