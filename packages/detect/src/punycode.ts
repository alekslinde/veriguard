// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

/**
 * Punycode label decoding (RFC 3492), decode direction only.
 *
 * The engine bundles for a browser and has no `node:` imports, so it cannot
 * borrow `node:punycode` or `url.domainToUnicode`. It needs only the one
 * direction: a hostname that arrives already encoded ("xn--commbnk-6fg.com")
 * carries no script information until it is decoded, and the mixed-script
 * check reads script information.
 */

const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;
const MAX_CODE_POINT = 0x10ffff;

/** Longer than any DNS label or name; a bound on the decode loop's work. */
const MAX_INPUT = 253;

function adapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > ((BASE - T_MIN) * T_MAX) >> 1) {
    d = Math.floor(d / (BASE - T_MIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - T_MIN + 1) * d) / (d + SKEW));
}

function digitValue(code: number): number {
  if (code >= 0x30 && code <= 0x39) return code - 0x30 + 26; // 0-9
  if (code >= 0x41 && code <= 0x5a) return code - 0x41; // A-Z
  if (code >= 0x61 && code <= 0x7a) return code - 0x61; // a-z
  return BASE;
}

/**
 * Decode the part of a label after "xn--". Returns null for anything that is
 * not valid Punycode, so a caller can keep the label as written rather than
 * score a guess.
 */
export function decodePunycode(input: string): string | null {
  if (input.length === 0 || input.length > MAX_INPUT) return null;

  const delimiter = input.lastIndexOf("-");
  const output: number[] = [];
  for (let j = 0; j < Math.max(delimiter, 0); j++) {
    const code = input.charCodeAt(j);
    if (code >= 0x80) return null;
    output.push(code);
  }

  let n = INITIAL_N;
  let bias = INITIAL_BIAS;
  let i = 0;
  for (let pos = delimiter >= 0 ? delimiter + 1 : 0; pos < input.length; ) {
    const oldi = i;
    let w = 1;
    for (let k = BASE; ; k += BASE) {
      if (pos >= input.length) return null;
      const digit = digitValue(input.charCodeAt(pos++));
      if (digit >= BASE) return null;
      i += digit * w;
      if (i > MAX_CODE_POINT * (output.length + 1)) return null;
      const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
      if (digit < t) break;
      w *= BASE - t;
    }
    const count = output.length + 1;
    bias = adapt(i - oldi, count, oldi === 0);
    n += Math.floor(i / count);
    i %= count;
    if (n > MAX_CODE_POINT) return null;
    output.splice(i, 0, n);
    i++;
  }

  // An empty label is not a host anyone can display.
  if (output.length === 0) return null;
  try {
    return String.fromCodePoint(...output);
  } catch {
    return null;
  }
}

/**
 * A hostname with every "xn--" label decoded to the characters it displays.
 * A label that does not decode is kept as written.
 */
export function decodeHostname(host: string): string {
  return host
    .split(".")
    .map((label) => {
      if (!/^xn--/i.test(label)) return label;
      return decodePunycode(label.slice(4).toLowerCase()) ?? label;
    })
    .join(".");
}
