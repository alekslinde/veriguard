// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// The hosts a message links to, for the rules that ask whose they are.
//
// Decides nothing about points: see `signals/falseAlert` and
// `signals/donationAppeal`.

import { extractBareHosts } from "./bareHost";
import { normaliseHost } from "./hostname";
import { unwrapSecurityLink } from "./linkWrappers";
import type { RegionPack } from "./regions";
import { withScheme } from "./urlSanitizer";

/** The first 20 links' hosts, scheme or not. Null for one that can't be read. */
export function linkHosts(text: string, pack: RegionPack): (string | null)[] {
  const links = [
    ...[...text.matchAll(/https?:\/\/[^\s"'<>]+/gi)].map((m) => m[0]),
    ...extractBareHosts(text, pack.suspiciousTlds),
  ].slice(0, 20);
  return links.map((link) => {
    try {
      return normaliseHost(new URL(withScheme(unwrapSecurityLink(link) ?? link)).hostname);
    } catch {
      return null;
    }
  });
}
