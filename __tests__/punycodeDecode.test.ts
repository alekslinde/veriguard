// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { decodePunycode, decodeHostname } from "@veriguard/detect/punycode";
import { checkUrl } from "@veriguard/detect/scamDetector";

// #565: a homoglyph host that reached the engine already Punycode-encoded was
// judged on its ASCII form, which carries no script information, so it fell
// through to the benign internationalised-domain note.

const mixedFlag = (flags: string[]) => flags.find((f) => f.startsWith("Mixes in letters that only look ordinary"));

describe("decodePunycode", () => {
  it.each([
    // RFC 3492 section 7.1 samples, and the forms the engine meets.
    ["mnchen-3ya", "münchen"],
    ["bcher-kva", "bücher"],
    ["wgv71a119e", "日本語"],
    ["ihqwcrb4cv8a8dqg056pqjye", "他们为什么不说中文"],
    ["commbnk-6fg", "commbаnk"],
  ])("decodes %s", (encoded, decoded) => {
    expect(decodePunycode(encoded)).toBe(decoded);
  });

  it.each(["", "abc!", "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz9", "-"])(
    "returns null for %j instead of guessing",
    (input) => {
      expect(decodePunycode(input)).toBeNull();
    },
  );

  it("keeps a label that does not decode as written", () => {
    expect(decodeHostname("xn--abc!.example.com")).toBe("xn--abc!.example.com");
    expect(decodeHostname("XN--MNCHEN-3YA.de")).toBe("münchen.de");
  });
});

describe("#565 — an already-encoded homoglyph host", () => {
  it("scores the encoded form the same as the displayed one", () => {
    // Probed 2026-12-13 against main: the encoded form scored only the
    // benign internationalised-domain note.
    const displayed = checkUrl("https://commbаnk.com/login", undefined, "AU");
    const encoded = checkUrl("https://xn--commbnk-6fg.com/login", undefined, "AU");
    expect(mixedFlag(displayed.flags)).toBeTruthy();
    expect(mixedFlag(encoded.flags)).toBeTruthy();
    expect(encoded.score).toBe(displayed.score);
  });

  it("does not misfire on a legitimate encoded IDN", () => {
    for (const url of ["https://xn--mnchen-3ya.de/", "https://xn--wgv71a119e.jp/"]) {
      const r = checkUrl(url, undefined, "AU");
      expect(mixedFlag(r.flags), url).toBeUndefined();
      expect(r.flags.some((f) => f.startsWith("Lots of hyphens")), url).toBe(false);
    }
  });
});
