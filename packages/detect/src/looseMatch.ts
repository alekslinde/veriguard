// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Its own module so a signal can use it: a signal module cannot import the
// entry point without a cycle.

/**
 * Substring match, tolerant of whitespace variation but WITHOUT word boundaries.
 *
 * For lists whose entries are meant to fire inside a longer token — brand names
 * in "amazonsupport.tk", an exchange in "coinspotsecure.com". mentions() refuses
 * exactly those, so routing these lists through it dropped a live lure from 20
 * to 0; includes() catches them but reintroduces the literal-single-space bug
 * for the multi-word entries (fakeInvestmentPlatforms is 8/8 multi-word). This
 * is the intersection: the words stay glued-matchable, the gaps between them
 * match any run of whitespace.
 */
export function containsLoose(text: string, entry: string): boolean {
  const needle = entry.toLowerCase();
  if (!/\s/.test(needle)) return text.includes(needle);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(escaped.replace(/\s+/g, "\\s+"), "i").test(text);
}
