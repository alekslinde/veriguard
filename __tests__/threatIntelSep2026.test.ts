// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms } from "@veriguard/detect/scamDetector";

// Coverage for the 2026-09-06 threat-intel roadmap additions (issues #270-#275).
// Same shape as threatIntelAug2026: each block asserts the new phrasing raises
// the right flag, the region scoping holds, and the false-positive near-miss the
// issue called out stays clean.
//
// Also covers #307 (2026-09-13 roadmap D1, US FEMA impersonation) in the same
// shape: lure verdict, region scoping, and the near-misses (bare mention,
// lone urgency phrase, genuine .gov domains).
//
// Several of these issues proposed phrase sets that were measured against the
// engine before implementation and adjusted — the notes below record where the
// shipped behaviour deliberately differs from the filing.

const requestFlag = (r: { flags: string[] }) =>
  r.flags.find((f) => f.startsWith("Asks for private details"));
const urgencyFlag = (r: { flags: string[] }) =>
  r.flags.find((f) => f.startsWith("Uses words that push you to act"));

describe("#272 base — crypto seed-phrase solicitation", () => {
  it("flags a seed-phrase ask as a sensitive-info request", () => {
    const r = checkSms("Your wallet is locked. Enter your seed phrase to restore access.");
    expect(requestFlag(r)).toBeTruthy();
    expect(requestFlag(r)!.toLowerCase()).toContain("seed phrase");
  });

  it("covers the secret-recovery-phrase wording", () => {
    const r = checkSms("Confirm your secret recovery phrase to re-enable transfers.");
    expect(requestFlag(r)).toBeTruthy();
  });

  it("fires regardless of region (base signal)", () => {
    for (const region of ["AU", "GB", "NZ", "IE", "US"]) {
      expect(requestFlag(checkSms("enter your seed phrase", undefined, region))).toBeTruthy();
    }
  });

  it("escalates a seed-phrase lure carrying a link", () => {
    const r = checkSms("Wallet locked — enter your seed phrase now: http://ledger-recovery.com");
    expect(r.verdict).not.toBe("safe");
  });

  it("does not flag anti-fraud advice that warns against sharing", () => {
    // Wallet vendors, exchanges and banks publish this exact wording. Flagging
    // the warning that protects people teaches them the verdict is noise.
    for (const text of [
      "Security tip: never share your seed phrase or recovery phrase with anyone.",
      "Ledger will never ask you to enter your recovery phrase.",
    ]) {
      const r = checkSms(text, undefined, "AU");
      expect(requestFlag(r)).toBeFalsy();
    }
  });

  it("still flags a real ask joined to a warning by a conjunction", () => {
    // Clause splitting on sentence punctuation alone made this ONE clause, so
    // the trailing negation covered the ask and it scored 0 — the same evasion
    // the guard prevents, just without a full stop.
    const r = checkSms(
      "Enter your seed phrase to restore access but never share it with anyone",
      undefined,
      "AU",
    );
    expect(requestFlag(r)).toBeTruthy();
  });

  it("still flags a real ask carrying trailing reassurance boilerplate", () => {
    // The negation is per clause, so appending a warning cannot disarm an ask.
    const r = checkSms(
      "Enter your seed phrase to restore access. We will never share it with anyone.",
      undefined,
      "AU",
    );
    expect(requestFlag(r)).toBeTruthy();
  });

  it("does not double-score the longer recovery variants", () => {
    // "recovery phrase" substring-matches "wallet recovery phrase", so the
    // longer forms are deliberately absent from the list. One phrase, one hit.
    const one = checkSms("enter your recovery phrase");
    const longer = checkSms("enter your wallet recovery phrase");
    expect(longer.score).toBe(one.score);
  });
});

describe("#273 base — money mule recruitment", () => {
  it("flags explicit mule-recruitment terms", () => {
    for (const phrase of ["money mule", "financial courier", "act as a payment agent"]) {
      expect(requestFlag(checkSms(`Job offer: ${phrase} role, weekly pay.`))).toBeTruthy();
    }
  });

  it("flags the transfer-handling phrasings", () => {
    const r = checkSms("Work from home: receive transfers into your account and transfer funds on our behalf.");
    expect(requestFlag(r)).toBeTruthy();
  });

  it("moves a recruitment message off safe", () => {
    const r = checkSms(
      "Work from home: act as a payment agent and receive transfers into your account for a fee.",
    );
    expect(r.verdict).not.toBe("safe");
  });

  it("fires regardless of region (base signal)", () => {
    for (const region of ["AU", "GB", "IE", "US"]) {
      expect(requestFlag(checkSms("money mule", undefined, region))).toBeTruthy();
    }
  });
});

describe("#275 US — jury duty / bench warrant SMS", () => {
  it("flags missed-jury-duty phrasing", () => {
    const r = checkSms("You missed jury duty and a bench warrant has been issued.", undefined, "US");
    expect(urgencyFlag(r)).toBeTruthy();
  });

  it("raises the SMS-only variant that has no agency name or callback", () => {
    // The gap the issue actually closed: the call-side script already reached
    // likely_scam via an authority mention, but this link-only variant measured
    // 35/suspicious before the phrases were added.
    const r = checkSms(
      "You failed to appear for jury duty. Bench warrant for your arrest. Pay fine now: http://court-fine.top/pay",
      undefined,
      "US",
    );
    expect(r.verdict).toBe("likely_scam");
  });

  it("is scoped to the US pack", () => {
    expect(urgencyFlag(checkSms("missed jury duty", undefined, "AU"))).toBeFalsy();
  });

  it("leaves ordinary legal-professional usage alone", () => {
    // Bare "bench warrant" is normal solicitor vocabulary. Only the
    // second-person forms, which is how the scam always addresses you, score.
    const r = checkSms(
      "Client update: the bench warrant was recalled by the court this morning",
      undefined,
      "US",
    );
    expect(urgencyFlag(r)).toBeFalsy();
    expect(r.verdict).toBe("safe");
  });

  it("does not double-score against the existing tax-threat warrant entry", () => {
    // "warrant issued" lives in URGENCY_TAX_THREAT; neither string contains the
    // other, so "bench warrant" must not stack a second hit on one fact.
    const r = checkSms("bench warrant", undefined, "US");
    const hits = (urgencyFlag(r) ?? "").match(/"/g)?.length ?? 0;
    expect(hits).toBeLessThanOrEqual(2);
  });
});

describe("#369 CA — RCMP undelivered court documents smishing", () => {
  it("reaches likely_scam on the acceptance-criteria fixture", () => {
    const r = checkSms(
      "RCMP: We were unable to deliver your court documents. Reschedule to avoid missing your court date: http://rcmp-schedule.top",
      undefined,
      "CA",
    );
    expect(r.verdict).toBe("likely_scam");
  });

  it("is scoped to the CA pack", () => {
    expect(urgencyFlag(checkSms("avoid missing your court date", undefined, "AU"))).toBeFalsy();
  });
});

describe("#274 US — veterans benefit lures (gated)", () => {
  it("flags a veterans lure that carries an information ask", () => {
    const r = checkSms(
      "VA benefits claim assistance: your veteran benefit entitlement review is pending. Reply with your SSN.",
      undefined,
      "US",
    );
    expect(r.flags.join(" ")).toContain("Offers help with veterans' benefits");
  });

  it("flags a veterans lure that carries a link", () => {
    const r = checkSms(
      "Veterans savings program: confirm eligibility at http://va-benefits-review.top",
      undefined,
      "US",
    );
    expect(r.flags.join(" ")).toContain("Offers help with veterans' benefits");
  });

  it("stays clean on legitimate VA correspondence with no ask or link", () => {
    // The false positive that drove the gate: this phrasing appears verbatim in
    // real veteran-support messages, and "va" is already an authority mention.
    const r = checkSms(
      "Your VA benefits claim assistance appointment is confirmed for Tuesday.",
      undefined,
      "US",
    );
    expect(r.flags.join(" ")).not.toContain("Offers help with veterans' benefits");
  });

  it("is scoped to the US pack", () => {
    const r = checkSms(
      "veterans savings program — reply with your SSN",
      undefined,
      "GB",
    );
    expect(r.flags.join(" ")).not.toContain("Offers help with veterans' benefits");
  });
});

describe("#271 IE — NTMA / State Savings impersonation", () => {
  it("treats NTMA and State Savings as authority mentions", () => {
    for (const name of ["NTMA", "State Savings"]) {
      const r = checkSms(`${name}: your account requires attention.`, undefined, "IE");
      expect(r.flags.join(" ")).toContain("government agency");
    }
  });

  it("flags the fake Personal Investment Account product name", () => {
    const r = checkSms(
      "Your State Savings account has been selected for the new Personal Investment Account — click to register http://statesavings-ie.com",
      undefined,
      "IE",
    );
    expect(r.verdict).not.toBe("safe");
    expect(r.flags.join(" ")).toContain("Talks about a prize or reward");
  });

  it("adds the no-link-sender signal when a link accompanies the NTMA name", () => {
    // The NTMA sells State Savings by post and through An Post; it does not send
    // unsolicited SMS links. This is the corroboration that keeps the authority
    // mention from carrying a verdict alone.
    const withLink = checkSms("State Savings: register here http://statesavings-ie.com", undefined, "IE");
    const withoutLink = checkSms("State Savings: register at your local post office.", undefined, "IE");
    expect(withLink.score).toBeGreaterThan(withoutLink.score);
  });

  it("carries the real NTMA domains in the legitimate-domain allowlist", () => {
    // The no-link-sender flag now points people at statesavings.ie, so the real
    // estate behind the impersonation has to be allowlisted. Asserted against
    // revenue.ie rather than an absolute verdict: a bare agency domain in an SMS
    // still trips the no-link-sender rule (an agency name plus a link is the
    // signature the rule is built on), so the guarantee here is parity with the
    // other Irish agency domains, not a "safe" verdict. The wider question of
    // that rule firing on an agency's own domain is pre-existing on main and
    // out of scope for this batch.
    const baseline = checkSms("Log in at https://revenue.ie to check your account.", undefined, "IE");
    for (const host of ["https://statesavings.ie", "https://ntma.ie"]) {
      const r = checkSms(`Log in at ${host} to check your account.`, undefined, "IE");
      expect(r.score).toBeLessThanOrEqual(baseline.score);
      expect(r.flags.join(" ")).not.toContain("looks suspicious");
    }
  });

  it("is scoped to the IE pack", () => {
    expect(checkSms("state savings", undefined, "GB").flags.join(" ")).not.toContain("government agency");
  });
});

describe("#270 GB — energy allowance / price-cap lures", () => {
  it("flags the Action Fraud allowance lure", () => {
    const r = checkSms(
      "You are eligible for an energy support allowance of £350 — claim at http://ofgem-rebate-claim.uk",
      undefined,
      "GB",
    );
    expect(r.verdict).toBe("likely_scam");
  });

  it("flags household energy support and bill-rebate claim framing", () => {
    for (const phrase of ["household energy support", "claim your bill rebate"]) {
      expect(urgencyFlag(checkSms(phrase, undefined, "GB"))).toBeTruthy();
    }
  });

  it("still flags the bare-noun lure when it carries eligibility framing", () => {
    // Removing "energy rebate" outright went too far: this is the Action Fraud
    // wording and fell to safe with no link present.
    expect(urgencyFlag(checkSms("You are eligible for an energy rebate of £350", undefined, "GB"))).toBeTruthy();
    expect(checkSms(
      "You are eligible for an energy rebate of £350. Claim now: http://gb-rebate.top",
      undefined,
      "GB",
    ).verdict).toBe("likely_scam");
  });

  it("no longer flags ordinary supplier billing language", () => {
    // Bare "energy rebate" was removed from URGENCY_TAX: it is normal billing
    // copy, and this real-shaped message previously scored +10 with an urgency
    // flag on it. The claim/eligibility framing is the signal, not the noun.
    const r = checkSms("Your energy rebate of £12 has been applied to your account balance.", undefined, "GB");
    expect(urgencyFlag(r)).toBeFalsy();
    expect(r.verdict).toBe("safe");
  });

  it("still flags the qualified government-rebate lure phrasing", () => {
    // Guards the #167 entries that stayed in REQUEST_WORDS.
    const r = checkSms(
      "British Gas: you are eligible for a government energy rebate. Confirm your bank details now: http://bg-rebate.top",
      undefined,
      "GB",
    );
    expect(r.verdict).toBe("likely_scam");
  });

  it("is scoped to the GB pack", () => {
    expect(urgencyFlag(checkSms("energy support allowance", undefined, "AU"))).toBeFalsy();
  });
});

describe("#311 BASE — account-compromised variants", () => {
  it("flags the past-tense lure opening as urgency language", () => {
    // The gap the issue closed: "your account has been" catches only the
    // "has been compromised" surface, so this scored link-only 15/safe.
    const r = checkSms(
      "Your account was compromised. Log in to verify: http://account-verify.com",
      undefined,
      "AU",
    );
    expect(urgencyFlag(r)).toContain("account was compromised");
    expect(r.verdict).toBe("suspicious");
  });

  it("flags the prefix-less short form", () => {
    expect(urgencyFlag(checkSms("account compromised", undefined, "AU"))).toBeTruthy();
  });

  it("reaches parity with the existing has-been entry", () => {
    // Both forms must land in the same verdict class on the same shape —
    // otherwise the new entries are either dead or over-weighted.
    for (const text of [
      "Your account was compromised. Log in to verify: http://account-verify.com",
      "Your account has been compromised. Log in to verify: http://account-verify.com",
    ]) {
      expect(checkSms(text, undefined, "AU").verdict).toBe("suspicious");
    }
  });

  it("fires regardless of region (base signal)", () => {
    for (const region of ["AU", "GB", "NZ", "IE", "US"]) {
      expect(urgencyFlag(checkSms("your account was compromised", undefined, region))).toBeTruthy();
    }
  });

  it("leaves ordinary service messages alone", () => {
    // The deliberate-absence guard at the top of URGENCY_GENERIC: owning an
    // account is not a signal, and neither new entry may fire on these.
    for (const text of [
      "Your account balance is available.",
      "Your account will renew on 3 September.",
      "Your account is now active.",
    ]) {
      const r = checkSms(text, undefined, "AU");
      expect(urgencyFlag(r)).toBeFalsy();
      expect(r.verdict).toBe("safe");
    }
  });

  it("does not escalate a warning forward quoting the lure", () => {
    // Known edge, measured before shipping: urgency has no negation guard, so
    // this already scored suspicious on generic "claim"/"click link" signals.
    // D3 adds +10 without changing its verdict class.
    const r = checkSms(
      "Heads up, this is how scammers claim your account was compromised. Never click links like this.",
      undefined,
      "AU",
    );
    expect(r.verdict).toBe("suspicious");
  });
});

describe("#307 US — FEMA impersonation", () => {
  it("flags the FEMA disaster-assistance lure carrying a link", () => {
    const r = checkSms(
      "Your FEMA disaster assistance payment has been approved — update at http://fema-benefits.top",
      undefined,
      "US",
    );
    expect(r.verdict).toBe("likely_scam");
  });

  it("flags the issue's scoring example even as a bare hostname", () => {
    // "click to claim" carries the reward signal on top of the authority and
    // urgency hits, which is what takes the schemeless variant over the line.
    // The shortened "update at" form with no recognised link stays suspicious —
    // the same bare-hostname conservatism the jury-duty variant (#275) shows.
    const r = checkSms(
      "Your FEMA disaster assistance payment of $1,800 has been approved — click to claim at fema-benefits.top",
      undefined,
      "US",
    );
    expect(r.verdict).toBe("likely_scam");
  });

  it("flags each relief-lure phrasing as urgency language", () => {
    for (const phrase of [
      "fema disaster assistance",
      "fema relief payment",
      "disaster assistance approved",
      "claim your fema benefit",
    ]) {
      expect(urgencyFlag(checkSms(phrase, undefined, "US"))).toBeTruthy();
    }
  });

  it("treats FEMA as an authority mention with the no-link-sender signal", () => {
    const r = checkSms("FEMA: update your details.", undefined, "US");
    expect(r.flags.join(" ")).toContain("government agency");
    const withLink = checkSms(
      "FEMA: update your details http://fema-benefits.top",
      undefined,
      "US",
    );
    const withoutLink = checkSms(
      "FEMA: visit your local recovery center.",
      undefined,
      "US",
    );
    expect(withLink.score).toBeGreaterThan(withoutLink.score);
    expect(withLink.flags.join(" ")).toContain("never contacts you first by text");
  });

  it("leaves bare FEMA mentions and lone urgency phrasing below threshold", () => {
    // "fema" is boundary-matched, so the mention alone is the deferred
    // zero-weight flag; "disaster assistance approved" at +10 alone cannot
    // reach any verdict threshold — the VERY LOW FP case from the filing.
    for (const text of [
      "FEMA opened a disaster recovery center downtown.",
      "FEMA published its preparedness guide for National Preparedness Month.",
    ]) {
      const r = checkSms(text, undefined, "US");
      expect(r.verdict).toBe("safe");
      expect(r.score).toBe(0);
    }
    const lone = checkSms(
      "Your disaster assistance approved notice is available at the county office.",
      undefined,
      "US",
    );
    expect(lone.verdict).toBe("safe");
  });

  it("keeps the real FEMA estate out of the dodgy-link bucket", () => {
    // Same parity assertion as #271: the no-link-sender flag points readers at
    // the .gov site, so the genuine domains must not trip brand scoring.
    for (const host of ["https://fema.gov", "https://disasterassistance.gov"]) {
      const r = checkSms(`Log in at ${host} to check your account.`, undefined, "US");
      expect(r.verdict).toBe("safe");
      expect(r.flags.join(" ")).not.toContain("looks suspicious");
    }
  });

  it("is scoped to the US pack", () => {
    expect(urgencyFlag(checkSms("fema disaster assistance", undefined, "AU"))).toBeFalsy();
    expect(urgencyFlag(checkSms("disaster assistance approved", undefined, "GB"))).toBeFalsy();
    expect(
      checkSms("FEMA: update your details.", undefined, "AU").flags.join(" "),
    ).not.toContain("government agency");
  });
});

describe("#310 GB — DVLA vehicle-tax payment-failure phrasing", () => {
  it("flags the bare payment-failure variant the deadline-state entries miss", () => {
    // The gap the issue closed: the link-bearing lure already reached
    // likely_scam via generic urgency, but this bare form measured 0/safe.
    const r = checkSms(
      "DVLA: Your last vehicle tax payment has failed. Your vehicle will be flagged unless you update your payment details.",
      undefined,
      "GB",
    );
    expect(urgencyFlag(r)).toContain("vehicle tax payment has failed");
    expect(r.verdict).toBe("suspicious");
  });

  it("flags the short form without the auxiliary", () => {
    expect(urgencyFlag(checkSms("vehicle tax payment failed", undefined, "GB"))).toBeTruthy();
  });

  it("reaches likely_scam with a link", () => {
    const r = checkSms(
      "DVLA: Your last vehicle tax payment has failed. Update here: http://dvla-pay.top",
      undefined,
      "GB",
    );
    expect(r.verdict).toBe("likely_scam");
  });

  it("leaves ordinary billing and bank-failure language alone", () => {
    // Bare "vehicle tax is due" was deliberately removed from URGENCY_TOLL as
    // genuine renewal-reminder vocabulary, and bare "payment has failed" is
    // ordinary bank/retailer English — only the qualified forms score.
    for (const text of [
      "Your vehicle tax is due on 1 October. Pay by Direct Debit as usual.",
      "Your card payment has failed. Please update your details in the app.",
    ]) {
      const r = checkSms(text, undefined, "GB");
      expect(urgencyFlag(r)).toBeFalsy();
      expect(r.verdict).toBe("safe");
    }
  });

  it("is scoped to the GB pack", () => {
    expect(urgencyFlag(checkSms("vehicle tax payment has failed", undefined, "AU"))).toBeFalsy();
  });
});
