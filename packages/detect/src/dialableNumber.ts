// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

/**
 * Whether the text gives a number someone could dial.
 *
 * Region-agnostic, but a *dialable* number only. Three shapes: international
 * `+NN…`, a national trunk-prefixed `0…`, and non-geographic service ranges
 * that carry no trunk prefix (AU 1800/1300/13xx, US/CA 1-8xx). An earlier
 * AU-only pattern meant the crypto-exchange rule could never fire outside
 * Australia.
 *
 * Deliberately no bare-digit-run alternative. A 10-14 digit sequence with no
 * dialing prefix is far more often an order number, reference or invoice ID —
 * "suspicious login on order 1234567890123, call support" satisfied the phone
 * half with no phone number present at all. The service-number branch is
 * prefix-anchored for the same reason: `1[38]00` and `1-8xx` are real dialing
 * patterns, not any digit string that happens to be long enough.
 *
 * Its own module, so the rules that ask and the entry point agree on what counts.
 */
export function hasDialableNumber(text: string): boolean {
  return (
    /\+\d{1,3}[\s-]?(?:\d[\s-]?){6,14}\d/.test(text) ||
    /\b0\d(?:[\s-]?\d){7,10}\b/.test(text) ||
    /\b1[\s-]?(?:800|300|3\d{2}|8\d{2})(?:[\s-]?\d){5,8}\b/.test(text) ||
    /\b13[\s-]?\d{2}[\s-]?\d{2}\b/.test(text)
  );
}
