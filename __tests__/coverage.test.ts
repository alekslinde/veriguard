// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkUrl, checkSms, checkEmail, checkCustom, checkPhone, analyzeContent } from "@veriguard/detect/scamDetector";
import { overallCoverage, isClean, formatVerdictEmail } from "@/lib/verdictSummary";
import { reportingFor } from "@/lib/reportingResources";
import { FALLBACK_REGION, resolveRegionPack, supportedRegions, type RegionCoverage } from "@veriguard/detect/regions";
import { toPrediction } from "@/eval/schema";
import { analysePhone } from "@veriguard/detect/phoneIntel";
import { BASE_SIGNALS } from "@veriguard/detect/regions/base";

// The Phase 3 guarantee: a "safe" verdict asserts we looked and found nothing.
// Where we have no rules to look with, that assertion isn't available — a clean
// result must read as "unknown", never as a confident pass.

// Innocuous content that scores low everywhere, so any "safe" here comes from
// absence of signal rather than from a positive finding.
const BENIGN = "Hey, are we still on for coffee tomorrow morning?";
const BENIGN_URL = "https://example.com/about";

describe("clean results are not presented as safe without coverage", () => {
  it.each([
    ["checkSms", () => checkSms(BENIGN, undefined, FALLBACK_REGION)],
    ["checkCustom", () => checkCustom(BENIGN, undefined, FALLBACK_REGION)],
    ["checkEmail", () => checkEmail(BENIGN, undefined, FALLBACK_REGION)],
    ["checkUrl", () => checkUrl(BENIGN_URL, undefined, FALLBACK_REGION)],
  ])("%s downgrades a clean verdict to unknown", (_name, run) => {
    const result = run();
    expect(result.verdict).toBe("unknown");
    expect(result.coverage).toBe("none");
    expect(result.details).toContain("not checked");
  });

  it("reports safe for the same content under full coverage", () => {
    // Guards against the downgrade being a blanket behaviour rather than a
    // coverage-conditional one.
    expect(checkSms(BENIGN, undefined, "AU").verdict).toBe("safe");
    expect(checkUrl(BENIGN_URL, undefined, "AU").verdict).toBe("safe");
  });

  it("tags every result with the coverage that produced it", () => {
    expect(checkSms(BENIGN, undefined, "AU").coverage).toBe("full");
    expect(checkPhone("+61412345678", "AU").coverage).toBe("full");
    expect(checkPhone("+61412345678", FALLBACK_REGION).coverage).toBe("none");
  });
});

describe("positive detections are unaffected by coverage", () => {
  // Base signals fire everywhere. Anything they catch is a real finding and
  // must be reported as found, not softened into "we couldn't check".
  const SCAM_URL = "http://bit.ly/x";

  it("keeps a scam verdict under no coverage", () => {
    const covered = checkUrl(SCAM_URL, undefined, "AU");
    const uncovered = checkUrl(SCAM_URL, undefined, FALLBACK_REGION);
    expect(covered.verdict).not.toBe("safe");
    expect(uncovered.verdict).toBe(covered.verdict);
    expect(uncovered.score).toBe(covered.score);
  });

  it("still flags universal signals with no national layer", () => {
    const result = checkUrl("http://login-verify.xyz", undefined, FALLBACK_REGION);
    expect(result.flags.join(" ")).toContain("The web address ends in");
    expect(result.verdict).not.toBe("safe");
  });

  it("does not downgrade an unparseable URL", () => {
    const result = checkUrl("http://[[[", undefined, FALLBACK_REGION);
    expect(result.verdict).toBe("suspicious");
    expect(result.coverage).toBe("none");
  });
});

describe("region-specific allowlists respect coverage", () => {
  it("does not vouch for an AU gov domain under the base-only pack", () => {
    // The allowlist is regional; under no coverage it's empty, so nothing
    // should come back as a verified-legitimate pass.
    const covered = checkUrl("https://my.gov.au", undefined, "AU");
    expect(covered.verdict).toBe("safe");
    expect(checkUrl("https://my.gov.au", undefined, FALLBACK_REGION).verdict).not.toBe("safe");
  });
});

describe("overallCoverage", () => {
  it("reports the weakest coverage across identifiers", async () => {
    const results = await analyzeContent(BENIGN, undefined, FALLBACK_REGION);
    expect(overallCoverage(results)).toBe("none");
  });

  it("reports full coverage for a fully-covered check", async () => {
    const results = await analyzeContent(BENIGN, undefined, "AU");
    expect(overallCoverage(results)).toBe("full");
  });

  it("treats an absent coverage field as full", () => {
    // Results predating the field must read exactly as they always did.
    const legacy = [{ kind: "message" as const, value: "x", result: { verdict: "safe" as const, score: 0, flags: [], details: "" } }];
    expect(overallCoverage(legacy)).toBe("full");
  });

  it("is empty-safe", () => {
    expect(overallCoverage([])).toBe("full");
  });
});

describe("downstream consumers", () => {
  it("never reports an uncovered check as clean", async () => {
    const results = await analyzeContent(BENIGN, undefined, FALLBACK_REGION);
    expect(isClean(results, null)).toBe(false);
  });

  it("reports a covered benign check as clean", async () => {
    const results = await analyzeContent(BENIGN, undefined, "AU");
    expect(isClean(results, null)).toBe(true);
  });

  it("adds a coverage caveat to the email reply", async () => {
    const results = await analyzeContent(BENIGN, undefined, FALLBACK_REGION);
    const email = formatVerdictEmail({ results, emailFlags: [], pixelReport: null });
    expect(email.text).toContain("don't have full scam-detection rules");
    expect(email.html).toContain("don&#39;t have full scam-detection rules");
  });

  it("omits the caveat when coverage is full", async () => {
    const results = await analyzeContent(BENIGN, undefined, "AU");
    const email = formatVerdictEmail({ results, emailFlags: [], pixelReport: null });
    expect(email.text).not.toContain("don't have full scam-detection rules");
  });
});

describe("region reaches nested URL checks", () => {
  // Regression: checkSms/checkCustom called checkUrl without forwarding region,
  // so an embedded link was always scored with AU's allowlist — defeating the
  // coverage guarantee on exactly the path real requests take (analyzeContent
  // routes through these two).
  //
  // abf.gov.au is the probe because it isolates the nested call: AU allowlists
  // it (score 5) while the base-only pack scores it 15 on its own merits, and
  // the surrounding text is neutral so the outer pack contributes nothing
  // region-specific to the difference.
  const GOV_URL = "http://abf.gov.au";
  const TEXT = `hello see ${GOV_URL} thanks`;

  it("scores the direct URL differently per region", () => {
    // The precondition the assertions below rely on.
    expect(checkUrl(GOV_URL, undefined, "AU").score).toBe(5);
    expect(checkUrl(GOV_URL, undefined, FALLBACK_REGION).score).toBe(15);
  });

  it("checkCustom forwards region to the embedded URL check", () => {
    // checkCustom adds floor(urlScore * 0.5), so the nested region shows up
    // directly in the total: 5 -> +2 under AU, 15 -> +7 under the base pack.
    // With the region dropped, both were 2.
    expect(checkCustom(TEXT, undefined, "AU").score).toBe(2);
    expect(checkCustom(TEXT, undefined, FALLBACK_REGION).score).toBe(7);
  });

  it("checkSms forwards region to the embedded URL check", () => {
    // The >40 escalation branch is what consumes the nested score here. Use a
    // link that clears it under the base pack but is allowlisted under AU.
    const SHORTENED = "http://bit.ly/x";
    const smsAu = checkSms(`hello see ${SHORTENED} thanks`, undefined, "AU");
    const smsZz = checkSms(`hello see ${SHORTENED} thanks`, undefined, FALLBACK_REGION);
    // Both regions catch the shortener (a base signal), so the escalation fires
    // in both — this pins that the nested call happens at all.
    expect(smsAu.flags.some((f) => f.includes("looks suspicious too"))).toBe(true);
    expect(smsZz.flags.some((f) => f.includes("looks suspicious too"))).toBe(true);
  });
});

describe("region-specific copy is not asserted globally", () => {
  // Regression: the shared scorer hardcoded AU agencies and regulation, so
  // non-AU users were told to contact Scamwatch and were informed about ACMA
  // sender-ID rules that don't apply to them.
  const SCAM = "URGENT: verify now at http://bit.ly/x or your account is suspended. Send your password.";

  it("names the region's reporting body, not Scamwatch everywhere", () => {
    const au = checkSms(SCAM, undefined, "AU");
    const zz = checkSms(SCAM, undefined, FALLBACK_REGION);
    expect(au.details).toContain("Scamwatch");
    expect(zz.details).not.toContain("Scamwatch");
    expect(zz.details).toContain("local consumer protection");
  });

  it("only applies the sender-ID rule where such a scheme exists", () => {
    const TEXT = "Your message may be displayed as unverified — please ignore the unverified label.";
    const au = checkSms(TEXT, undefined, "AU");
    const zz = checkSms(TEXT, undefined, FALLBACK_REGION);
    expect(au.flags.join(" ")).toContain("ACMA");
    // Asserting Australian regulation to a non-AU user would simply be false.
    expect(zz.flags.join(" ")).not.toContain("ACMA");
    expect(zz.score).toBeLessThan(au.score);
  });

  it("uses the region's wording for an allowlisted domain", () => {
    const au = checkUrl("https://my.gov.au", undefined, "AU");
    expect(au.flags[0]).toContain("Australian government website");
  });
});

// ── The `minimal` tier ───────────────────────────────────────────────────────
//
// `minimal` is a promise about what a "safe" verdict means, not a description
// of effort. These pin the two properties that make it honest: it does not earn
// the right to assert safety, and it ranks BELOW `partial` despite the names
// suggesting otherwise.

describe("minimal coverage tier", () => {
  it("downgrades a clean verdict, exactly like partial and none", () => {
    // The whole design rests on this. A minimal pack knows the local agencies
    // but has no brands, keywords or allowlist, so a quiet result still means
    // "no rule matched because no rule exists".
    const result = checkSms(BENIGN, undefined, "SG");
    expect(result.coverage).toBe("minimal");
    expect(result.verdict).toBe("unknown");
    expect(result.details).toContain("not checked");
  });

  it("still reports positive detections at full strength", () => {
    // The tier's value is entirely on the positive side. Base signals fire
    // everywhere, so anything they catch must read as found.
    const covered = checkUrl("http://bit.ly/x", undefined, "AU");
    const minimal = checkUrl("http://bit.ly/x", undefined, "SG");
    expect(minimal.verdict).toBe(covered.verdict);
    expect(minimal.score).toBe(covered.score);
  });

  it("ranks below partial, not above it", () => {
    // The one ordering that is easy to get backwards: CA's `partial` has
    // brands, agencies and a number plan and lacks only French keywords, while
    // `minimal` has no brand knowledge at all. Reversing these would report the
    // stronger pack as the weakest link.
    const at = (coverage: RegionCoverage) =>
      [{ result: { verdict: "safe", score: 0, flags: [], details: "", category: "SMS", coverage } }] as never;

    expect(overallCoverage(at("minimal"))).toBe("minimal");
    expect(
      overallCoverage([...at("partial"), ...at("minimal")] as never),
    ).toBe("minimal");
    expect(
      overallCoverage([...at("minimal"), ...at("none")] as never),
    ).toBe("none");
  });

  it("abstains in the eval rather than counting as a prediction", () => {
    // A minimal pack's clean cases must land in a coverage metric, never in
    // recall — the same treatment CA's partial cases get.
    expect(toPrediction({ verdict: "safe", score: 0, flags: [], details: "", category: "SMS", coverage: "minimal" } as never)).toBe("abstain");
  });
});

describe("minimal pack phone plans", () => {
  // The phone plan was the one part of the SG pack nothing exercised, and all
  // three of its fields were wrong: premiumPrefixes missing the trunk 0 (so the
  // rule never fired), tollFreeFlag naming the NANP 800 range instead of
  // Singapore's 1800, and a comment claiming 1800 sat in emergencyNumbers,
  // which matches on exact equality rather than as a prefix.
  //
  // These are pinned per-region rather than generically because the numbering
  // plan is the whole point: a generic "some prefix fires" assertion would have
  // passed against every one of those bugs.

  it("fires the premium-rate rule on a Singapore 1900 number", () => {
    // The regression that made premiumFlag unreachable. analysePhone matches
    // against "0" + the national number, so a prefix authored without the trunk
    // 0 is compared against "01900…" and never matches.
    const r = analysePhone("1900 112 233", "SG");
    expect(r.lineType).toBe("premium");
    expect(r.spoofingNotes.join(" ")).toContain("1900");
  });

  it("fires it on the same number in +65 form", () => {
    expect(analysePhone("+65 1900 112 233", "SG").lineType).toBe("premium");
  });

  it("names Singapore's own toll-free range, not the NANP one", () => {
    // A genuine 1800 line was being described as an "800 number" — the exact
    // unverified regional claim this tier's rules forbid.
    const notes = analysePhone("1800 255 0000", "SG").spoofingNotes.join(" ");
    expect(notes).toContain("1800");
    expect(notes).not.toMatch(/\b800 numbers\b/);
  });

  it("recognises the ScamShield helpline as an emergency number", () => {
    expect(analysePhone("1799", "SG").lineType).toBe("emergency");
  });

  it("leaves ordinary mobiles alone", () => {
    // Guards the premium fix against over-reaching onto normal numbers.
    expect(analysePhone("+65 9123 4567", "SG").lineType).toBe("mobile");
  });
});

// Per-region phone plans for the 2026-09-10 `minimal` wave (DE, ZA, IN, JP, BR).
//
// Pinned per region for the reason the SG block above states: the numbering
// plan IS the point, and a generic "some prefix fires" assertion passes against
// every real defect this field has produced. All five plans were verified by
// printing analysePhone output rather than by reading the types, and the suite
// was green before these existed — which is exactly why they exist.
//
// One finding is pinned negatively at the end: JP 0570 cannot reach
// sharedCostFlag, so the pack must not author one.
describe("minimal pack phone plans (2026-09 wave)", () => {
  // ── DE ──
  // 0900 and 0137 are Bundesnetzagentur premium ranges. Authored WITH the trunk
  // 0 because analysePhone matches against "0" + nationalNumber: "+49 900 …"
  // arrives as "9001234567", so a bare "900" would silently never fire.
  it("fires the premium rule on a German 0900 number", () => {
    const r = analysePhone("0900 1234567", "DE");
    expect(r.lineType).toBe("premium");
    expect(r.spoofingNotes.join(" ")).toContain("0900");
  });

  it("fires it on the same number in +49 form", () => {
    expect(analysePhone("+49 900 1234567", "DE").lineType).toBe("premium");
  });

  it("also covers the German 0137 mass-traffic range", () => {
    expect(analysePhone("0137 7123456", "DE").lineType).toBe("premium");
  });

  it("reaches DE/ZA/JP premium verdicts through libphonenumber, not the prefixes", () => {
    // An INJECTION FINDING, pinned so a green suite is not misread.
    //
    // Breaking DE's premiumPrefixes to a trunk-less "900"/"137" left every
    // assertion above green: libphonenumber classifies these ranges as
    // PREMIUM_RATE itself, and analysePhone pushes premiumFlag from that branch
    // too — so lineType, the flag copy and the very_high bump are all reached
    // without the pack's prefixes firing at all.
    //
    // That is the roadmap's NANP trap ("US and CA hide this class of bug")
    // generalising to three more countries. SG is the exception that made the
    // original defect visible, because libphonenumber rejects SG 1900 as
    // invalid and the prefix rule is the only thing that fires.
    //
    // So this test asserts the mechanism rather than the outcome: if these
    // ranges ever stop being classified upstream, the packs' prefixes become
    // load-bearing and the assertions above start testing them for real.
    // Compared in INTERNATIONAL form against the base-only pack. The national
    // form would be confounded: ZZ has no number plan of its own and parses
    // national-format input against DEFAULT_REGION (AU), so "0900 1234567"
    // resolves as an Australian number and "1900 112 233" hits AU's OWN
    // premium range — neither of which says anything about DE, ZA or JP.
    for (const [region, intl] of [["DE", "+49 900 1234567"], ["ZA", "+27 86 2123 456"], ["JP", "+81 990 123456"]] as const) {
      expect({ region, withPlan: analysePhone(intl, region).lineType })
        .toEqual({ region, withPlan: "premium" });
      // No plan in play at all, and still premium — so the verdict is upstream.
      expect({ region, upstream: analysePhone(intl, FALLBACK_REGION).lineType })
        .toEqual({ region, upstream: "premium" });
    }
  });

  it("is the SG plan, not libphonenumber, that catches SG 1900", () => {
    // The contrast case, and the reason the prefixes are kept rather than
    // deleted as dead weight. libphonenumber rejects SG 1900 as invalid, so
    // the pack's prefix is the only thing that produces a premium verdict.
    expect(analysePhone("1900 112 233", "SG").lineType).toBe("premium");
    // International form against the base-only pack: parsed as Singaporean,
    // unclassified upstream, and no plan to rescue it.
    expect(analysePhone("+65 1900 112 233", FALLBACK_REGION).lineType).not.toBe("premium");
  });

  it("names Germany's own toll-free and shared-cost ranges", () => {
    // Naming the NANP 800 range to a German user is the SG tollFreeFlag defect.
    const free = analysePhone("0800 1234567", "DE");
    expect(free.lineType).toBe("freecall");
    expect(free.spoofingNotes.join(" ")).toContain("0800");
    const shared = analysePhone("0180 1234567", "DE");
    expect(shared.lineType).toBe("shared_cost");
    expect(shared.spoofingNotes.join(" ")).toContain("0180");
  });

  it("treats the German medical on-call line as an emergency number", () => {
    expect(analysePhone("116117", "DE").lineType).toBe("emergency");
  });

  it("leaves an ordinary German mobile alone", () => {
    expect(analysePhone("+49 151 12345678", "DE").lineType).toBe("mobile");
  });

  // ── ZA ──
  it("fires the premium rule on a South African 0862 number", () => {
    const r = analysePhone("086 2123 456", "ZA");
    expect(r.lineType).toBe("premium");
    expect(r.spoofingNotes.join(" ")).toContain("0862");
  });

  it("does NOT treat ZA 0860 share-call as premium", () => {
    // The false-positive direction, and the reason 0860/0861 are not in
    // premiumPrefixes: they are billed at local rates and carry the published
    // service lines of real banks. Calling those premium would tell a user
    // their own bank's number is charging them.
    const r = analysePhone("0860 123 456", "ZA");
    expect(r.lineType).toBe("shared_cost");
    expect(r.spoofingNotes.join(" ")).toContain("0860");
  });

  it("recognises South Africa's own emergency numbers", () => {
    // 10111/10177 are NOT in the universal EMERGENCY_NUMBERS set, so these come
    // from the pack. Matched by exact equality, so whole numbers only.
    expect(analysePhone("10111", "ZA").lineType).toBe("emergency");
    expect(analysePhone("10177", "ZA").lineType).toBe("emergency");
  });

  it("leaves an ordinary South African mobile alone", () => {
    expect(analysePhone("+27 82 123 4567", "ZA").lineType).toBe("mobile");
  });

  // ── IN ──
  it("names India's 1800 toll-free range, not the NANP one", () => {
    const r = analysePhone("1800 123 4567", "IN");
    expect(r.lineType).toBe("freecall");
    expect(r.spoofingNotes.join(" ")).toContain("1800");
    expect(r.spoofingNotes.join(" ")).not.toMatch(/\b800 numbers\b/);
  });

  it("recognises India's emergency and cyber-fraud helplines", () => {
    // 1930 is the cyber-fraud helpline — the same role SG's 1799 plays, and the
    // reason it belongs in emergencyNumbers: a short official number that must
    // never score as suspicious.
    expect(analysePhone("100", "IN").lineType).toBe("emergency");
    expect(analysePhone("1930", "IN").lineType).toBe("emergency");
  });

  it("leaves an ordinary Indian mobile alone", () => {
    expect(analysePhone("+91 98765 43210", "IN").lineType).toBe("mobile");
  });

  it("claims no Indian premium range", () => {
    // TRAI allocates no dialable consumer premium-rate level, so the pack
    // authors neither a prefix nor a flag. Pinned so a later author does not
    // add speculative copy — an unreachable flag is the shape this tier forbids.
    const plan = resolveRegionPack("IN").phonePlan;
    expect(plan.premiumPrefixes).toBeUndefined();
    expect(plan.premiumFlag).toBeUndefined();
  });

  // ── JP ──
  it("fires the premium rule on a Japanese 0990 number", () => {
    const r = analysePhone("0990 123456", "JP");
    expect(r.lineType).toBe("premium");
    expect(r.spoofingNotes.join(" ")).toContain("0990");
  });

  it("names Japan's 0120 toll-free range", () => {
    const r = analysePhone("0120 123456", "JP");
    expect(r.lineType).toBe("freecall");
    expect(r.spoofingNotes.join(" ")).toContain("0120");
  });

  it("recognises the Japanese consumer hotline as an emergency number", () => {
    expect(analysePhone("188", "JP").lineType).toBe("emergency");
  });

  it("leaves an ordinary Japanese mobile alone", () => {
    expect(analysePhone("+81 90 1234 5678", "JP").lineType).toBe("mobile");
  });

  it("authors no JP shared-cost flag, because 0570 cannot reach one", () => {
    // A NEGATIVE pin on a real finding. sharedCostFlag is only pushed from the
    // `type === "SHARED_COST"` branch, and libphonenumber classifies JP 0570
    // (Navi Dial) as UAN — which has no branch and falls through to "unknown".
    // Authoring the flag would ship copy no reader can ever see.
    //
    // Both halves are asserted: the classification that makes it unreachable,
    // and the absence of the flag. If a UAN branch is added later, the first
    // assertion fails and this comment is where to look.
    expect(analysePhone("0570 123456", "JP").lineType).toBe("unknown");
    expect(resolveRegionPack("JP").phonePlan.sharedCostFlag).toBeUndefined();
  });

  // ── BR ──
  it("names Brazil's 0800 toll-free and 0300 shared-cost ranges", () => {
    const free = analysePhone("0800 123 4567", "BR");
    expect(free.lineType).toBe("freecall");
    expect(free.spoofingNotes.join(" ")).toContain("0800");
    // 0300 is the case that made the trunk-prefix question explicit: Brazilians
    // dial the 0, but libphonenumber returns "3001234567" without it, and
    // analysePhone prepends one — so "0300" is right for a reason unrelated to
    // how it is dialled. See br.ts.
    const shared = analysePhone("0300 123 4567", "BR");
    expect(shared.lineType).toBe("shared_cost");
    expect(shared.spoofingNotes.join(" ")).toContain("0300");
  });

  it("recognises Brazil's own emergency numbers", () => {
    for (const n of ["190", "192", "193", "180"]) {
      expect({ n, type: analysePhone(n, "BR").lineType }).toEqual({ n, type: "emergency" });
    }
  });

  it("leaves an ordinary Brazilian mobile alone", () => {
    expect(analysePhone("+55 11 91234 5678", "BR").lineType).toBe("mobile");
  });

  it("names Brazil's 0500 and 0900 premium ranges", () => {
    // This test previously asserted the OPPOSITE — that ANATEL allocates no
    // consumer premium level — and so pinned a false claim as verified. Brazil
    // has two: libphonenumber returns PREMIUM_RATE for both 0500 (donation and
    // charity-appeal lines) and 0900 (general premium).
    //
    // The defect was never in the score. `analysePhone`'s PREMIUM_RATE branch
    // bumps spoofing risk to `very_high` from the line type alone, and
    // `checkPhone` adds its own generic premium flag, so a 0500 number already
    // scored 95/likely_scam. What was missing was the LOCALISED note: that
    // branch pushes pack copy only `if (plan.premiumFlag)`, and the flag was
    // omitted on the strength of the wrong claim. A Brazilian reader got
    // generic copy where every other pack names their actual ranges.
    //
    // Found by parsing each range rather than reading the numbering plan —
    // which is the check this wave already established, applied to the one
    // pack that had asserted a negative instead of a positive.
    const plan = resolveRegionPack("BR").phonePlan;
    expect(plan.premiumPrefixes).toEqual(["0500", "0900"]);
    expect(plan.premiumFlag).toBeDefined();

    for (const n of ["0500 123 456", "0900 123 456"]) {
      const r = analysePhone(n, "BR");
      expect({ n, type: r.lineType }).toEqual({ n, type: "premium" });
      expect({ n, risk: r.spoofingRisk }).toEqual({ n, risk: "very_high" });
      // The note the missing flag was suppressing.
      expect(r.spoofingNotes.join(" ")).toContain("Brazilian");
    }

    // Each authored range is named in the copy, so the flag cannot drift from
    // the list it explains — the JP "(188)" and ZA 0861 shape.
    for (const prefix of plan.premiumPrefixes!) {
      expect(plan.premiumFlag).toContain(prefix.replace(/^0/, ""));
    }
  });

  it("keeps Brazil's 0300 shared-cost range out of the premium list", () => {
    // 0300 bills the caller but is SHARED_COST, not PREMIUM_RATE. Listing it as
    // premium would double-score it and misstate the rate in the copy.
    const plan = resolveRegionPack("BR").phonePlan;
    expect(plan.premiumPrefixes).not.toContain("0300");
    expect(analysePhone("0300 123 4567", "BR").lineType).toBe("shared_cost");
  });
});

// What was a KNOWN, DELIBERATE COST of the `minimal` tier, and what is left of
// it.
//
// A link to a region's REAL government site scored 40/suspicious under a
// `minimal` pack, where the same shape scored 15/safe under `full`. Mechanism,
// isolated by probing rather than inferred: the authority name appears in the
// HOSTNAME ("iras.gov.sg"), which fires authorityMentions, and the link
// corroborates it. A `full` pack escaped because its allowlist carries the bare
// government suffix ("gov.uk"), which the official-link exemption honours. A
// `minimal` pack has no `legitDomains`, because the tier forbids one. Bare
// prose naming an agency correctly scores 0.
//
// This used to name two fixes, an allowlist or suppressing the authority flag
// under a trusted suffix, and leave both undone. It is now fixed by a narrow
// form of the second. `governmentHostSuffixes` lets the exemption honour a host
// under a government-only suffix with no allowlist entry. That is a registry
// fact, which the tier allows, and it is not an allowlist: nothing
// short-circuits URL scoring, and a clean result still downgrades to `unknown`.
//
// What remains is a body whose real domain sits OFF a government-only suffix.
// NHK is on `.or.jp`, which is vetted but also admits foundations, religious
// corporations and NPOs, so a host under it is no agency's official channel.
// It is pinned below so the residue stays visible.
describe("minimal tier: a region's own government domain", () => {
  it("treats a real government link as official, as a full pack does", () => {
    const minimal = checkSms("Check https://www.iras.gov.sg/taxes for details", undefined, "SG");
    // Not "safe": the coverage gate still withholds it under `minimal`.
    expect(minimal.verdict).toBe("unknown");
    expect(minimal.flags.some((f) => f.toLowerCase().includes("government agency"))).toBe(false);

    const full = checkSms("Check https://www.gov.uk/hmrc for details", undefined, "GB");
    expect(full.verdict).toBe("safe");
    expect(full.flags.some((f) => f.toLowerCase().includes("government agency"))).toBe(false);
    // The same evidence under either tier: only the link scores.
    expect(minimal.score).toBe(full.score);
  });

  it("still scores a bare agency name in prose at zero", () => {
    // The guard on the entry above: the cost is specific to the name appearing
    // in a hostname. If this ever starts scoring, the authority layer has gone
    // broad in a way that would light up ordinary conversation.
    expect(checkSms("IRAS says your taxes are due", undefined, "SG").score).toBe(0);
  });

  // Asserted per pack. The flag can fire only where an authority entry is a
  // SUBSTRING of the body's own hostname: "bsi" in bsi.bund.de, "iras" in
  // iras.gov.sg. No entry is a substring of the ZA, IN, JP or BR hosts here
  // (ZA dropped bare "saps" for the expanded name), so those rows did not
  // fire before this change either. DE is the row that moved: "bsi" still
  // matches, but bund.de is government-only, so the link is now official. The
  // last row is what remains: "nhk" matches inside nhk.or.jp, and `.or.jp` is
  // not government-only.
  //
  // Pinned per region so a later change that shifts one region is visible
  // rather than averaged away.
  it.each([
    ["DE", "bsi.bund.de", false],
    ["ZA", "saps.gov.za", false],
    ["IN", "cybercrime.gov.in", false],
    ["JP", "caa.go.jp", false],
    ["BR", "gov.br", false],
    ["JP", "nhk.or.jp", true],
  ] as const)("%s on %s: authority flag fires = %s", (code, host, expected) => {
    const r = checkSms(`Check https://www.${host}/page for details`, undefined, code);
    expect({ code, flagged: r.flags.some((f) => f.toLowerCase().includes("government agency")) })
      .toEqual({ code, flagged: expected });
  });
});

// Code-review findings on the 2026-09 wave, pinned so each stays fixed.
describe("minimal pack review fixes (2026-09 wave)", () => {
  it("does not flag ordinary English words as South African agencies", () => {
    // "saps" and "hawks" were listed bare in ZA's authorityMentions. Both name
    // real bodies and both are ordinary English words — and the matcher's
    // structural protection cannot help, because single tokens are ALREADY
    // matched on word boundaries: these were matching as whole words, which is
    // what they are. An agency list has no substring/word split (unlike
    // BrandSet), so a bare dictionary word has no safe form.
    for (const text of [
      "The saps and stems of plants need urgent care, click http://x.co/a",
      "Hawks nest here every spring, urgent action needed http://x.co/a",
    ]) {
      const r = checkSms(text, undefined, "ZA");
      expect({ text: text.slice(0, 20), gov: r.flags.some((f) => f.toLowerCase().includes("government agency")) })
        .toEqual({ text: text.slice(0, 20), gov: false });
    }
  });

  it("still names the South African police via its expanded name", () => {
    // The coverage half of the trade: dropping the acronym must not drop the
    // agency. Pinned so a later author does not "restore" the bare words.
    const r = checkSms("South African Police Service: warrant issued, pay now http://x.co/a", undefined, "ZA");
    expect(r.flags.some((f) => f.toLowerCase().includes("government agency"))).toBe(true);
    const hawks = checkSms("Directorate for Priority Crime Investigation: pay now http://x.co/a", undefined, "ZA");
    expect(hawks.flags.some((f) => f.toLowerCase().includes("government agency"))).toBe(true);
  });

  it("names only the ZA share-cost range that can actually reach the flag", () => {
    // 0861 is a real ZA share-call range, but libphonenumber classifies it as
    // UAN — which has no branch in analysePhone — so an 0861 number returns
    // "unknown" with no notes. The copy therefore names 0860 only, or it would
    // describe a range the flag can never be shown for. Same gap as JP 0570.
    const eight60 = analysePhone("0860 123 456", "ZA");
    expect(eight60.lineType).toBe("shared_cost");
    expect(eight60.spoofingNotes.join(" ")).toContain("0860");
    expect(eight60.spoofingNotes.join(" ")).not.toContain("0861");
    // The unreachable half, asserted so the copy is re-checked if this changes.
    expect(analysePhone("0861 123 456", "ZA").lineType).toBe("unknown");
  });

  it("renders every new pack's reporting label without a double parenthetical", () => {
    // JP's reportingBody ended in "(188)", and reportingFor appends "(host)"
    // when the host is not already named — rendering "…hotline (188)
    // (caa.go.jp)" in verdict steps and the report footer.
    for (const code of [
      "DE", "ZA", "IN", "JP", "BR",
      "FR", "ES", "IT", "MX", "ID", "NL", "SE", "PH", "NG", "KE", "KR", "TH", "VN", "PL", "AE",
    ]) {
      const label = reportingFor(code).label;
      expect({ code, doubleParen: /\)\s*\(/.test(label) }).toEqual({ code, doubleParen: false });
    }
  });

  it("keeps the Indian cyber-fraud helpline in the emergency list", () => {
    // The comment above this list once enumerated 112 and omitted 1930, which
    // invited deleting a live entry. 1930 must never score as suspicious.
    expect(resolveRegionPack("IN").phonePlan.emergencyNumbers).toContain("1930");
    expect(analysePhone("1930", "IN").lineType).toBe("emergency");
  });
});

describe("minimal packs make no claims they have not verified", () => {
  // Each of these fields either asserts something about a real organisation's
  // policy or waves a URL through. A minimal pack does no research, so it must
  // leave them empty — enforced here rather than left to convention, because
  // the failure mode is fabricating a regulatory claim about a foreign country.
  const MINIMAL_PACKS = supportedRegions().filter(
    (code) => resolveRegionPack(code).coverage === "minimal",
  );

  it("has at least one minimal pack to check", () => {
    // Guards the suite against quietly passing if the tier is ever emptied.
    expect(MINIMAL_PACKS.length).toBeGreaterThan(0);
  });

  it.each(MINIMAL_PACKS)("%s asserts no no-link-sender policy it cannot cite", (code) => {
    // The flag copy states an organisation has publicly committed to never
    // sending links. Asserting that unverified invents a policy, so a minimal
    // pack either leaves the list empty or cites the government's own words:
    // an https source on a namespace only that government can register.
    const pack = resolveRegionPack(code);
    if (pack.noLinkSenders.length === 0) {
      expect(pack.noLinkSendersSource).toBeUndefined();
      return;
    }
    const source = pack.noLinkSendersSource ?? "";
    expect(source, `${code} fills noLinkSenders without a source`).toMatch(/^https:\/\//);
    const host = new URL(source).hostname;
    expect(
      pack.governmentHostSuffixes.some((suffix) => host.endsWith(suffix)),
      `${code}'s no-link source ${host} is not on a government-only suffix`,
    ).toBe(true);
    expect(pack.noLinkSendersFlag).not.toBe("");
  });

  it.each(MINIMAL_PACKS)("%s ships no allowlist", (code) => {
    // legitDomains short-circuits URL scoring to "safe". A wrong entry waves a
    // scam through, so the bar is verified evidence.
    expect(resolveRegionPack(code).legitDomains).toEqual([]);
  });

  it.each(MINIMAL_PACKS)("%s claims no brand knowledge of its own", (code) => {
    // Having NATIONAL brands would make it a partial pack, not a minimal one.
    //
    // Asserted against the global floor rather than against `[]`, because
    // buildPack unions BaseSignals.typosquatBrands into every pack — the names
    // squatted in every market, which are not a claim about this country and
    // are what lets the structural typosquat rules reach it at all. Equality
    // with the base list is the stronger reading of the tier rule: not "has
    // few brands" but "has contributed none".
    const pack = resolveRegionPack(code);
    expect(pack.typosquatBrands.substring).toEqual(BASE_SIGNALS.typosquatBrands);
    expect(pack.typosquatBrands.word).toEqual([]);
    expect(pack.brandMentions.substring).toEqual([]);
    expect(pack.brandMentions.word).toEqual([]);
  });

  it.each(MINIMAL_PACKS)("%s still names where to report", (code) => {
    // The positive half of the bargain: the tier exists to give a victim a
    // local authority instead of a foreign one.
    const pack = resolveRegionPack(code);
    expect(pack.reportingBody).not.toBe("");
    expect(pack.authorityMentions.length).toBeGreaterThan(0);
  });
});

// Generalised from the BR 0500 finding, which was the third instance of one
// shape: a pack asserting a NEGATIVE about its numbering plan — "this country
// has no premium range" — where the assertion was made by reading the plan
// rather than by parsing a number in it.
//
// The two earlier instances went the other way (copy naming a range that
// libphonenumber classifies as UAN, so the flag was unreachable: ZA 0861,
// JP 0570). Both directions are the same defect, and the same check catches
// them: parse a number in the range and compare what comes back against what
// the pack claims.
//
// Asserted over EVERY pack rather than the wave-1 five. The wave surfaced it,
// but nothing about it is specific to `minimal` — a `full` pack omitting
// `premiumFlag` suppresses exactly the same localised copy.
describe("phone plans match what the parser actually returns", () => {
  const WITH_PLANS = supportedRegions().filter(
    (code) => Object.keys(resolveRegionPack(code).phonePlan).length > 0,
  );

  it("has at least one pack with a phone plan", () => {
    expect(WITH_PLANS.length).toBeGreaterThan(0);
  });

  it.each(WITH_PLANS)("%s: every authored premium prefix reaches the reader", (code) => {
    // The positive direction: a number in each authored range must come back
    // premium AND carry the pack's own copy.
    //
    // Asserted on the OUTCOME rather than on libphonenumber's type, because the
    // two deliberately disagree. `premiumPrefixes` exists precisely for ranges
    // the library rejects — AU 190x and SG 1900 both parse as invalid, which is
    // why the field is "deliberately ours rather than the library's" (see
    // PhonePlan). Testing the library's classification would assert the
    // opposite of what the field is for.
    //
    // Numbers are built by padding each prefix to every plausible national
    // length and the range passes if ANY of them reaches premium. The sweep has
    // to be wide in both directions: several prefixes are variable-length stems
    // (GB "09", IE "15"), and national lengths differ by five digits across
    // these packs. A single padded length reports the padding, not the range.
    const plan = resolveRegionPack(code).phonePlan;
    for (const prefix of plan.premiumPrefixes ?? []) {
      // A prefix is authored in the INTERNAL "0" + nationalNumber form the rule
      // compares against — it is not what a user types. Probe both the authored
      // form and the trunk-stripped one, because which of the two a real reader
      // enters differs by country: an AU 190x number is typed with its 0, a
      // NANP 900 number never is.
      const dialled = prefix.startsWith("0") ? [prefix, prefix.slice(1)] : [prefix];
      const results: ReturnType<typeof analysePhone>[] = [];
      for (const stem of dialled) {
        for (const length of [7, 8, 9, 10, 11, 12]) {
          const body = length - stem.length;
          if (body < 0) continue;
          for (const filler of ["1234567890", "5551234567", "0000000000"]) {
            results.push(analysePhone(stem + filler.slice(0, body), code));
          }
        }
      }
      const premium = results.filter((r) => r.lineType === "premium");
      expect({ code, prefix, reaches: premium.length > 0 }).toEqual({
        code,
        prefix,
        reaches: true,
      });
      // And the pack's own copy is what gets shown, not a bare risk bump —
      // the BR defect, where the branch fired with an empty note list.
      expect({ code, prefix, noted: premium.some((r) => r.spoofingNotes.length > 0) }).toEqual({
        code,
        prefix,
        noted: true,
      });
    }
  });

  it.each(WITH_PLANS)("%s: an authored premium prefix comes with copy to show", (code) => {
    // The unreachable-copy rule, both ways round. A prefix list with no flag
    // suppresses the localised note in analysePhone's PREMIUM_RATE branch,
    // which pushes copy only `if (plan.premiumFlag)` — the BR defect. A flag
    // with no list is the inverse, and the shape sg.ts calls out for
    // noLinkSenders.
    const plan = resolveRegionPack(code).phonePlan;
    const hasPrefixes = (plan.premiumPrefixes ?? []).length > 0;
    expect({ code, hasPrefixes, hasFlag: Boolean(plan.premiumFlag) }).toEqual({
      code,
      hasPrefixes,
      hasFlag: hasPrefixes,
    });
  });

  it.each(WITH_PLANS)("%s: claiming no premium range means the parser agrees", (code) => {
    // The negative direction, and the one that was wrong for BR. A pack may
    // omit `premiumPrefixes` — most do — but if it omits them while the
    // country HAS a range the parser recognises, the omission is a false
    // claim rather than a gap, and the reader loses the localised note.
    //
    // Probed across the plausible non-geographic ranges rather than a
    // hand-picked list, so a future pack cannot pass by the author not having
    // thought of the range that exists.
    const plan = resolveRegionPack(code).phonePlan;
    if ((plan.premiumPrefixes ?? []).length > 0) return;

    const missed: string[] = [];
    for (const hundred of ["0500", "0900", "0901", "0906", "0909", "1900", "0990", "0137"]) {
      for (const length of [9, 10, 11]) {
        const number = hundred + "1234567890".slice(0, Math.max(0, length - hundred.length));
        if (analysePhone(number, code).lineType === "premium") {
          missed.push(`${hundred} (as ${number})`);
        }
      }
    }
    expect({ code, missed: [...new Set(missed)] }).toEqual({ code, missed: [] });
  });
});
