// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

/**
 * A hostname in lower case, without the root dot that may end it. "Evil.tk." and
 * "evil.tk" are one host and must compare equal.
 *
 * **Written as a scan rather than `/\.+$/`, deliberately.** That regex
 * backtracks quadratically: anchoring `+` to `$` makes the engine retry from
 * every position in a run of dots that does not end in one, so a hostname of
 * many dots costs time proportional to its length squared. Hostnames here are
 * parsed out of whatever was pasted, so the length is the sender's to choose.
 *
 * A trailing-dot strip needs no backtracking at all. This walks back from the
 * end once, so the cost is linear and the worst case is one pass.
 */
export function normaliseHost(hostname: string): string {
  let end = hostname.length;
  while (end > 0 && hostname.charCodeAt(end - 1) === 46 /* "." */) end--;
  return hostname.slice(0, end).toLowerCase();
}
