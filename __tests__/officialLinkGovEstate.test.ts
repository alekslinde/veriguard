// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms } from "@veriguard/detect/scamDetector";
import { resolveRegionPack, supportedRegions } from "@veriguard/detect/regions";

// The official-link exemption, extended from a region's allowlist to its
// government estate: every host under one of the pack's government-only
// suffixes (`.gov`, `.govt.nz`, `.go.jp` …).
//
// Before this, only the US pack's allowlisted federal domains counted as
// official, although the same pack trusts all of `.gov` for brand scoring. A
// genuine state DMV text linking its own site scored the same as a lookalike.
// Measured on main at 5d9855e with checkSms(text, undefined, "US"):
//
//   "Reminder: Your driving privilege will be suspended on Jan 3 unless you pay
//    the reinstatement fee. Details: https://www.dmv.ca.gov"
//   → suspicious 40. "Contains link" +15, and the "DMV" in the hostname fired
//     the agency mention, which the link then corroborated: +25.
//
// Every "was" figure below is from that run, and from a0acedb, which agrees.

const DMV_TEXT =
  "Reminder: Your driving privilege will be suspended on Jan 3 unless you pay the reinstatement fee. Details: ";

// Either wording of the agency row: corroborated, or the zero-weight note.
const agencyRow = (r: { flags: string[] }) => r.flags.some((f) => /government agency/i.test(f));

describe("state and local .gov links are the official channel (US)", () => {
  it("clears the reported DMV text", () => {
    const r = checkSms(`${DMV_TEXT}https://www.dmv.ca.gov`, undefined, "US");
    expect(agencyRow(r)).toBe(false);
    // Was suspicious 40. Only the link itself still scores.
    expect({ verdict: r.verdict, score: r.score }).toEqual({ verdict: "safe", score: 15 });
    expect(r.flags).toEqual([expect.stringMatching(/^Contains link/)]);
  });

  // Each was suspicious 40. The sheriff, police and military rows name an
  // agency the host does not spell, so they also need the estate to satisfy
  // ANY agency. A county sheriff does not publish under sheriff.gov.
  it.each([
    ["a state DMV", "NY DMV: Your vehicle registration expires 01/31/2027. Renew online at https://dmv.ny.gov/registration/renew-registration"],
    ["a state DMV on its own domain", "Texas DMV: Your registration renewal notice is ready. Renew at https://www.txdmv.gov/motorists/register-your-vehicle"],
    ["a county sheriff", "Travis County Sheriff's Office: Your records request is ready. Download it at https://www.traviscountytx.gov/sheriff"],
    ["a city police department", "Phoenix Police: Your online report has been received and assigned a case number. Check its status at https://www.phoenix.gov/police"],
    ["a .mil installation", "Military police: Your installation access pass expires on Jan 15. Renewal details: https://home.army.mil/bragg/"],
  ])("clears %s", (_who, text) => {
    const r = checkSms(text, undefined, "US");
    expect(agencyRow(r)).toBe(false);
    expect(r.verdict).toBe("safe");
  });

  it("clears a state text that names a federal no-link sender in passing", () => {
    // Every REAL ID reminder mentions the Social Security card, and "social
    // security" is a no-link sender, so this also drew the "these agencies
    // never text links" flag. Was likely_scam 55.
    const pack = resolveRegionPack("US");
    const r = checkSms(
      "CA DMV: For your REAL ID appointment, bring your Social Security card and two proofs of residency. Checklist: https://www.dmv.ca.gov/portal/driver-licenses-identification-cards/real-id/",
      undefined,
      "US",
    );
    expect(r.flags).not.toContain(pack.noLinkSendersFlag);
    expect(agencyRow(r)).toBe(false);
    expect(r.verdict).toBe("safe");
  });

  it("scores a fully-qualified or upper-case host like the plain one", () => {
    const plain = checkSms(`${DMV_TEXT}https://www.dmv.ca.gov`, undefined, "US");
    for (const url of ["https://www.dmv.ca.gov./", "https://WWW.DMV.CA.GOV/portal"]) {
      const r = checkSms(`${DMV_TEXT}${url}`, undefined, "US");
      expect({ url, verdict: r.verdict, score: r.score })
        .toEqual({ url, verdict: plain.verdict, score: plain.score });
    }
  });
});

describe("lookalikes of a .gov host keep scoring", () => {
  // Each scored suspicious 40 on main and still does. The agency row is the
  // assertion that matters: it is what the exemption removes.
  it.each([
    ["the real host as a subdomain", "https://dmv.ca.gov.evil.tk"],
    ["a hyphenated .com", "https://dmv-ca-gov.com"],
    ["the 2025 fake-DMV wave's shape", "https://dmv-ny.gov-ticketpay.com"],
    ["the real host as userinfo", "https://www.dmv.ca.gov@dmv-ca-pay.top/fee"],
    ["Colombia's government namespace", "https://dmv.ca.gov.co/pay"],
    ["an open .us registration", "https://dmv-ca.gov.us/pay"],
    ["'govt' inside a label", "https://dmv.ca-govt.net/pay"],
  ])("still flags %s", (_shape, url) => {
    const r = checkSms(`${DMV_TEXT}${url}`, undefined, "US");
    expect(agencyRow(r)).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(40);
  });

  it("still flags the 2025 fake-DMV wave in full", () => {
    const r = checkSms(
      "New York State DMV: Final notice. Our records show you have an outstanding traffic ticket. Pay by Jan 3 or we will suspend your driving privileges for 30 days. Pay now: https://dmv-ny.gov-ticketpay.com/pay",
      undefined,
      "US",
    );
    expect(agencyRow(r)).toBe(true);
    expect(r.verdict).toBe("likely_scam");
  });

  it("refuses an open redirect on a real .gov host", () => {
    // Small-town sites are where open redirects live. The nested-URL guard
    // must apply to estate hosts, not only allowlisted ones.
    const r = checkSms(`${DMV_TEXT}https://www.dmv.ca.gov/redirect?url=https://dmv-ca-pay.top/fee`, undefined, "US");
    expect(agencyRow(r)).toBe(true);
    expect(r.verdict).not.toBe("safe");
  });

  it("requires EVERY link to be on the estate", () => {
    const r = checkSms(`${DMV_TEXT}https://www.dmv.ca.gov Pay the fee here: https://dmv-ca-gov.com/pay`, undefined, "US");
    expect(agencyRow(r)).toBe(true);
    expect(r.verdict).not.toBe("safe");
  });

  it("does not accept a registrable domain that merely ends in the suffix's letters", () => {
    // `.au` and `.uk` both sell second-level names directly, so these are
    // real registrable domains, and neither is under gov.au or gov.uk.
    for (const [region, text] of [
      ["AU", "ATO: your refund is ready, claim at https://servicensw-gov.au/pay"],
      ["GB", "HMRC: your refund is ready, claim at https://hmrc-gov.uk/pay"],
    ] as const) {
      const r = checkSms(text, undefined, region);
      expect({ region, agency: agencyRow(r), verdict: r.verdict })
        .toEqual({ region, agency: true, verdict: "likely_scam" });
    }
  });
});

describe("a real .gov link does not clear a credential ask", () => {
  // None of these names a no-link sender, so the exemption removes the agency
  // row and nothing else. The ask still scores on its own: each loses exactly
  // 25 and stays flagged. Each pair is was → now.
  it.each([
    // likely_scam 70 → 45
    ["CA DMV: Your driving privilege will be suspended. To keep it, confirm your SSN and driver's license number at https://www.dmv.ca.gov", "likely_scam"],
    // likely_scam 70 → 45
    ["DMV: Your license is flagged for suspension. Reply with your SSN and date of birth to verify. Info: https://www.dmv.ca.gov", "likely_scam"],
    // likely_scam 80 → 55
    ["DMV notice: verify your account password and credit card to avoid suspension https://www.dmv.ca.gov", "likely_scam"],
    // likely_scam 55 → suspicious 30. One credential term is enough on its own.
    ["DMV: confirm your password at https://www.dmv.ca.gov", "suspicious"],
  ] as const)("still flags: %s", (text, verdict) => {
    const r = checkSms(text, undefined, "US");
    expect(r.flags.some((f) => f.startsWith("Asks for private details"))).toBe(true);
    expect(r.verdict).toBe(verdict);
  });

  it("scores the ask exactly as it would beside an allowlisted federal link", () => {
    // A state link earns nothing a federal one did not already get.
    const federal = checkSms("Confirm your SSN and date of birth at https://www.irs.gov", undefined, "US");
    const state = checkSms("Confirm your SSN and date of birth at https://www.dmv.ca.gov", undefined, "US");
    expect(state.score).toBe(federal.score);
    expect(state.verdict).toBe("likely_scam");
  });

  it("is no more lenient about a callback number than a federal link is", () => {
    // A known gap, pinned as parity rather than endorsed. "Call <number> now"
    // misses the call-back rule's phrasing, so with an official link nothing
    // scores the number. Before this change it scored 15/safe beside irs.gov,
    // and beside ato.gov.au or service.nsw.gov.au in the AU pack. Beside a
    // state link it was likely_scam 55 only because the agency row (+25) and
    // the IRS no-link flag (+15) stood in for the missing call-back signal. A
    // sender who wanted the exemption could always link irs.gov itself.
    const federal = checkSms("IRS: Your account is under review. Call 1-888-555-0199 now to resolve it. Info: https://www.irs.gov", undefined, "US");
    const state = checkSms("IRS: Your account is under review. Call 1-888-555-0199 now to resolve it. Info: https://www.dmv.ca.gov", undefined, "US");
    expect(state.score).toBe(federal.score);
  });
});

// Every pack, from its own data. Three rows per suffix make each assertion
// mean something. Control: the agency named beside an open-registration link
// draws the agency row, which proves the agency is detected at all. Estate:
// the same message on a government-only suffix does not. Vetted but not
// government (`.ac.jp`, `.or.jp`, `.edu.br`, …): it still does.
describe("every pack: government-only suffixes are official, other vetted suffixes are not", () => {
  const rows = supportedRegions().flatMap((code) => {
    const pack = resolveRegionPack(code);
    const caseSensitive = new Set(pack.caseSensitiveAuthorities.map((a) => a.toLowerCase()));
    const agency = pack.authorityMentions.find((a) => !caseSensitive.has(a.toLowerCase()));
    if (!agency) return [];
    const message = (suffix: string) => `${agency}: your statement is ready. Details: https://example${suffix}/notice`;
    return [
      ...pack.governmentHostSuffixes.map((s) => ({ code, agency, suffix: s, text: message(s), official: true })),
      ...pack.trustedHostSuffixes
        .filter((s) => !pack.governmentHostSuffixes.includes(s))
        .map((s) => ({ code, agency, suffix: s, text: message(s), official: false })),
      { code, agency, suffix: ".com", text: message(".com"), official: false },
    ];
  });

  it("exercises every government suffix in every pack", () => {
    // Guards the table below from going vacuous: a pack whose agencies could
    // not be named in prose would silently drop out of it.
    const exercised = new Set(rows.filter((r) => r.official).map((r) => `${r.code}${r.suffix}`));
    for (const code of supportedRegions()) {
      for (const suffix of resolveRegionPack(code).governmentHostSuffixes) {
        expect(exercised).toContain(`${code}${suffix}`);
      }
    }
  });

  it.each(rows)("$code $suffix: official = $official", ({ code, text, official }) => {
    const r = checkSms(text, undefined, code);
    expect(agencyRow(r)).toBe(!official);
  });

  it("names the six vetted suffixes that are not government", () => {
    // Pinned so a pack cannot quietly promote a university or non-profit
    // registry into the estate. Changing this list is a decision, not a fix.
    const vettedOnly = supportedRegions().flatMap((code) => {
      const pack = resolveRegionPack(code);
      return pack.trustedHostSuffixes
        .filter((s) => !pack.governmentHostSuffixes.includes(s))
        .map((s) => `${code}${s}`);
    });
    expect(vettedOnly.sort()).toEqual(
      ["BR.edu.br", "IN.ac.in", "JP.ac.jp", "JP.or.jp", "SG.edu.sg", "ZA.ac.za"].sort(),
    );
  });

  it("keeps the agency row for a genuine body that lives off the estate", () => {
    // The cost that remains, stated rather than hidden: NHK is on `.or.jp`.
    // Still suspicious 40, as on main. Allowlisting it is the remedy, and a
    // `minimal` pack may not have an allowlist.
    const r = checkSms("NHK: Your receiving fee statement is ready. Details: https://www.nhk.or.jp", undefined, "JP");
    expect(agencyRow(r)).toBe(true);
    expect(r.verdict).toBe("suspicious");
  });
});
