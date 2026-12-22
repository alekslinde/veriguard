// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the DB-backed functions so guardSubmission tests are fully synchronous
vi.mock("@/lib/reportStore", () => ({
  checkAndRecordRateLimit: vi.fn().mockReturnValue(true),
  isRecentDuplicate: vi.fn().mockReturnValue(false),
}));

import { guardSubmission, GuardInput } from "@/lib/submissionGuard";
import { checkAndRecordRateLimit, isRecentDuplicate } from "@/lib/reportStore";

// A valid base input that passes every guard stage
function validInput(overrides: Partial<GuardInput> = {}): GuardInput {
  return {
    type: "url",
    content: "http://bit.ly/scam123",   // scores well above 8
    description: "",
    hp: "",
    loadedAt: Date.now() - 5_000,       // 5 seconds ago — human speed
    loadedAtVerified: true,             // server-signed timing proof present
    substantiationText: "http://bit.ly/scam123",  // pre-scrub reporter text
    ip: "1.2.3.4",
    userAgent: "Mozilla/5.0 (Macintosh) AppleWebKit/537.36",
    contentLength: 100,
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(checkAndRecordRateLimit).mockReturnValue(true);
  vi.mocked(isRecentDuplicate).mockReturnValue(false);
});

describe("guardSubmission — honeypot", () => {
  it("returns poison when the honeypot field is filled", () => {
    const result = guardSubmission(validInput({ hp: "I am a bot" }));
    expect(result.verdict).toBe("poison");
    expect(result.reason).toBe("honeypot_filled");
  });
});

describe("guardSubmission — payload sanity", () => {
  it("returns poison when content is missing", () => {
    const result = guardSubmission(validInput({ content: "" }));
    expect(result.verdict).toBe("poison");
    expect(result.reason).toBe("missing_required_fields");
  });

  it("returns poison when content is only whitespace", () => {
    const result = guardSubmission(validInput({ content: "   " }));
    expect(result.verdict).toBe("poison");
    expect(result.reason).toBe("missing_required_fields");
  });

  it("returns poison when type is missing", () => {
    const result = guardSubmission(validInput({ type: "" }));
    expect(result.verdict).toBe("poison");
    expect(result.reason).toBe("missing_required_fields");
  });

  it("returns poison for a type the form never sends", () => {
    const result = guardSubmission(validInput({ type: "url<script>" }));
    expect(result.verdict).toBe("poison");
    expect(result.reason).toBe("unknown_type");
  });

  it("returns poison when the payload exceeds 8000 bytes", () => {
    const result = guardSubmission(validInput({ contentLength: 8001 }));
    expect(result.verdict).toBe("poison");
    expect(result.reason).toBe("payload_too_large");
  });

  it("accepts a payload of exactly 8000 bytes", () => {
    const result = guardSubmission(validInput({ contentLength: 8000 }));
    expect(result.verdict).toBe("accept");
  });
});

describe("guardSubmission — timing", () => {
  it("returns suspect when loadedAt is missing (0)", () => {
    const result = guardSubmission(validInput({ loadedAt: 0 }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("submitted_too_fast");
  });

  it("returns suspect when form was filled in under 2.5 seconds", () => {
    const result = guardSubmission(validInput({ loadedAt: Date.now() - 1_000 }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("submitted_too_fast");
  });

  it("returns suspect when loadedAt is in the future", () => {
    // elapsed = now - (now + 10_000) = -10_000 < 2500, caught by the too-fast guard
    const result = guardSubmission(validInput({ loadedAt: Date.now() + 10_000 }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("submitted_too_fast");
  });

  it("returns suspect when loadedAt is more than 1 hour ago", () => {
    const result = guardSubmission(validInput({ loadedAt: Date.now() - 3_700_000 }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("suspicious_timestamp");
  });
});

describe("guardSubmission — user-agent", () => {
  it("returns suspect when user-agent is absent", () => {
    const result = guardSubmission(validInput({ userAgent: "" }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("missing_user_agent");
  });

  it("returns suspect when user-agent is too short (< 10 chars)", () => {
    const result = guardSubmission(validInput({ userAgent: "Mozilla" }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("missing_user_agent");
  });

  it("returns suspect for curl user-agent", () => {
    const result = guardSubmission(validInput({ userAgent: "curl/7.85.0" }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("bot_user_agent");
  });

  it("returns suspect for python-requests user-agent", () => {
    const result = guardSubmission(
      validInput({ userAgent: "python-requests/2.28.0" })
    );
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("bot_user_agent");
  });

  it("returns suspect for selenium user-agent", () => {
    const result = guardSubmission(
      validInput({ userAgent: "Mozilla/5.0 HeadlessChrome selenium" })
    );
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("bot_user_agent");
  });
});

describe("guardSubmission — rate limiting", () => {
  it("returns poison when the rate limit is exceeded", () => {
    vi.mocked(checkAndRecordRateLimit).mockReturnValue(false);
    const result = guardSubmission(validInput());
    expect(result.verdict).toBe("poison");
    expect(result.reason).toBe("rate_limited");
  });

  it("applies the limit to a submission that would only have been a suspect", () => {
    // Suspects are stored. Each of these used to return before the limiter ran,
    // so a flood of them was never counted.
    vi.mocked(checkAndRecordRateLimit).mockReturnValue(false);
    for (const overrides of [{ loadedAt: 0 }, { userAgent: "" }, { userAgent: "curl/7.85.0" }]) {
      expect(guardSubmission(validInput(overrides)).reason).toBe("rate_limited");
    }
  });

  it("does not charge a submission that is discarded anyway", () => {
    vi.mocked(checkAndRecordRateLimit).mockClear();
    guardSubmission(validInput({ hp: "bot" }));
    guardSubmission(validInput({ contentLength: 8001 }));
    guardSubmission(validInput({ type: "not-a-type" }));
    expect(checkAndRecordRateLimit).not.toHaveBeenCalled();
  });
});

describe("guardSubmission — duplicate detection", () => {
  it("returns suspect for a duplicate submission", () => {
    vi.mocked(isRecentDuplicate).mockReturnValue(true);
    const result = guardSubmission(validInput());
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("duplicate_content");
  });
});

describe("guardSubmission — content plausibility", () => {
  it("returns suspect when the content scores below 8 (looks legitimate)", () => {
    // A real AU gov domain scores 5 on checkUrl — reporter is likely a scammer
    // trying to get a legitimate URL allowlisted
    const result = guardSubmission(validInput({ content: "https://ato.gov.au" }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("content_appears_legitimate");
  });
});

describe("guardSubmission — timing verification", () => {
  it("returns suspect when the timing proof isn't server-verified, even though every other gate passes", () => {
    const result = guardSubmission(validInput({ loadedAtVerified: false }));
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("timing_unverified");
  });
});

describe("guardSubmission — identifier substantiation", () => {
  it("returns suspect when the accused identifier never appears in the reporter's text", () => {
    // The defamation case: scam-flavoured content that scores fine on its own,
    // with an innocent third party's domain named as the culprit.
    const result = guardSubmission(
      validInput({
        content: "URGENT: verify your account now or it will be suspended",
        substantiationText: "URGENT: verify your account now or it will be suspended",
        accused: [{ kind: "url", value: "https://innocent-business.example" }],
      })
    );
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("identifier_not_substantiated");
  });

  it("accepts a typosquat the scorer rates 0 when the reporter actually named it", () => {
    // paypa1.com scores 0 — a score floor here would have rejected a real
    // report of a textbook typosquat. Substantiation is about whether the
    // accusation is on-topic, not whether our rules already know the domain.
    const result = guardSubmission(
      validInput({
        content: "Scam link: https://paypa1.com verify your account now urgent suspended",
        substantiationText: "Scam link: https://paypa1.com verify your account now urgent suspended",
        accused: [{ kind: "url", value: "https://paypa1.com" }],
      })
    );
    expect(result.verdict).toBe("accept");
  });

  it("matches a URL identifier on hostname despite differing path and query", () => {
    const result = guardSubmission(
      validInput({
        content: "Got this: http://bit.ly/scam123 urgent verify account suspended",
        substantiationText: "Got this: https://bit.ly/scam123?utm_source=sms urgent verify",
        accused: [{ kind: "url", value: "https://bit.ly/different-path" }],
      })
    );
    expect(result.verdict).toBe("accept");
  });

  it("substantiates a phone identifier against the PRE-scrub text", () => {
    // The regression the review caught: scrubPii redacts the number out of
    // `content`, so matching against content alone could never succeed.
    const result = guardSubmission(
      validInput({
        type: "sms",
        content: "URGENT: your parcel is held. Call [phone removed] to release it.",
        substantiationText: "URGENT: your parcel is held. Call 0412345678 to release it.",
        accused: [{ kind: "phone", value: "0412345678" }],
      })
    );
    expect(result.verdict).toBe("accept");
  });

  it("matches a phone identifier across formatting differences", () => {
    const result = guardSubmission(
      validInput({
        type: "sms",
        content: "URGENT: parcel held, verify now. Call [phone removed]",
        substantiationText: "URGENT: parcel held, verify now. Call +61 412 345 678",
        accused: [{ kind: "phone", value: "0412 345 678" }],
      })
    );
    expect(result.verdict).toBe("accept");
  });

  it("substantiates an identifier mentioned only in the description", () => {
    const result = guardSubmission(
      validInput({
        content: "URGENT: verify your account now or it will be suspended",
        substantiationText:
          "URGENT: verify your account now or it will be suspended\nIt linked to scam-site.example",
        accused: [{ kind: "url", value: "https://scam-site.example" }],
      })
    );
    expect(result.verdict).toBe("accept");
  });

  it("exempts an email identifier on an email report, whose address is never transmitted", () => {
    // The scammer's From is parsed client-side from headers the reporter
    // deliberately never submits, so it cannot appear in substantiationText.
    const result = guardSubmission(
      validInput({
        type: "email",
        content: "Dear Customer, open the attached invoice immediately.",
        substantiationText: "Dear Customer, open the attached invoice immediately.",
        accused: [{ kind: "email", value: "scammer@dodgy.example" }],
      })
    );
    expect(result.verdict).toBe("accept");
  });
});

describe("guardSubmission — every identifier is substantiated", () => {
  const content = "URGENT: parcel held, verify now at https://scam-site.example/pay";
  const real = { kind: "url", value: "https://scam-site.example/pay" } as const;
  const report = (type: string, ...accused: GuardInput["accused"] & object) =>
    guardSubmission(validInput({ type, content, substantiationText: content, accused }));

  it("accepts the identifier the message really contained", () => {
    expect(report("sms", real).verdict).toBe("accept");
  });

  it.each([
    ["phone", "0412345678"],
    ["email", "owner@innocent-business.example"],
  ] as const)("does not publish an unrelated %s behind a real link", (kind, value) => {
    const result = report("sms", real, { kind, value });
    expect(result.verdict).toBe("suspect");
    expect(result.reason).toBe("identifier_not_substantiated");
  });

  it.each([
    ["email", "email", "Jane Citizen of 12 High St is a scammer"],
    ["email", "email", "Jane Citizen <jane@innocent.example>"],
    ["sms", "phone", "Jane Citizen is a scammer 0412345678"],
  ] as const)("does not publish free text on an %s report's %s field: %s", (type, kind, value) => {
    const text = `${content} call 0412345678`;
    const result = guardSubmission(
      validInput({ type, content: text, substantiationText: text, accused: [{ kind, value }] }),
    );
    expect(result.reason).toBe("identifier_malformed");
  });

  it.each(["+61 412 345 678", "(02) 9876-5432", "0412.345.678"])("accepts %s as a phone number", (value) => {
    const text = `${content} call ${value}`;
    expect(
      guardSubmission(validInput({ type: "sms", content: text, substantiationText: text, accused: [{ kind: "phone", value }] })).verdict,
    ).toBe("accept");
  });

  it("exempts both sender addresses on an email report, and nothing else", () => {
    const from = { kind: "email", value: "scammer@dodgy.example" } as const;
    const replyTo = { kind: "email", value: "collect@elsewhere.example" } as const;
    expect(report("email", real, from, replyTo).verdict).toBe("accept");
    expect(report("email", real, from, { kind: "phone", value: "0412345678" }).verdict).toBe("suspect");
  });
});

describe("guardSubmission — accept path", () => {
  it("returns accept for a fully valid submission", () => {
    const result = guardSubmission(validInput());
    expect(result.verdict).toBe("accept");
    expect(result.reason).toBe("ok");
  });

  it("accepts all scam type variants when content is suspicious enough", () => {
    const cases: Array<[string, string]> = [
      ["url",    "http://bit.ly/scam"],
      ["sms",    "URGENT: Your account is suspended. Verify your TFN now."],
      ["email",  "Dear Customer, open the attached invoice immediately."],
      ["phone",  "1900123456"],
      ["qr",     "http://bit.ly/qrscam"],
      ["custom", "You have won a free $1000 gift card! Claim your prize now."],
    ];
    for (const [type, content] of cases) {
      const result = guardSubmission(validInput({ type, content }));
      expect(result.verdict).toBe("accept");
    }
  });
});
