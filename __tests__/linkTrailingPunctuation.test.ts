// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import {
  analyzeContent,
  checkCustom,
  checkEmail,
  checkSms,
  checkUrl,
  type CheckResult,
} from "@veriguard/detect/scamDetector";
import { extractIdentifiers, stripTrailingPunctuation } from "@veriguard/detect/urlSanitizer";

// Link extraction runs to the next space, so punctuation straight after a link
// rides along with it, and when the link has no path a URL parser puts it in
// the hostname. "(https://www.amazon.com.au)" was scored as the host
// "www.amazon.com.au)", which is not Amazon's, so the brand read as squatting
// it: checkUrl scored the genuine link 45/likely_scam as an Amazon lookalike,
// and a brand SMS carrying it rose from 35 to 55. A comma, semicolon, "!",
// quotes, angle or square brackets, a Markdown link and Markdown bold did the
// same. "?" and "." already parsed away, as a query and a root dot.
//
// Links are now trimmed where they are parsed. Punctuation, quotes and emphasis
// markers go whenever they end a link; a closing bracket goes only while the
// link holds more of them than of their opener, so a balanced ")" stays.
//
// Most assertions compare a text with punctuation to the same text without it,
// so they hold whatever else scores the text. Every "main" figure below was
// probed 2026-12-02 against main at 360c518.

const AMAZON = "https://www.amazon.com.au";
const SQUAT = "https://amazon-support.tk";

/** The checkSms row that says the link itself scored as dodgy. */
const DODGY_LINK = "...and that link looks suspicious too";
const hasRow = (r: CheckResult, text: string) => (r.signals ?? []).some((s) => s.text === text && s.points > 0);

/** Score and verdict, which is what a reader sees. */
const outcome = (r: CheckResult) => ({ verdict: r.verdict, score: r.score });

describe("stripTrailingPunctuation", () => {
  it("trims sentence punctuation, quotes and emphasis that end a link", () => {
    for (const end of [
      ",", ";", "!", "?", ".", ":", "\u2026",
      '"', "'", "`", "\u201D", "\u2019", "\u00BB", "\u203A", ">",
      "*", "**", "_", "~~",
      ").", "),", '".', "!!!",
    ]) {
      expect(stripTrailingPunctuation(AMAZON + end), JSON.stringify(end)).toBe(AMAZON);
    }
  });

  it("trims a closing bracket only when the link does not open it", () => {
    expect(stripTrailingPunctuation(`${AMAZON})`)).toBe(AMAZON);
    expect(stripTrailingPunctuation(`${AMAZON}]`)).toBe(AMAZON);
    expect(stripTrailingPunctuation(`${AMAZON}}`)).toBe(AMAZON);

    const wiki = "https://en.wikipedia.org/wiki/Scam_(fraud)";
    expect(stripTrailingPunctuation(wiki)).toBe(wiki);
    expect(stripTrailingPunctuation(`${wiki})`)).toBe(wiki);
    expect(stripTrailingPunctuation(`${wiki})).`)).toBe(wiki);
    expect(stripTrailingPunctuation("https://[::1]")).toBe("https://[::1]");
    expect(stripTrailingPunctuation("https://[::1])")).toBe("https://[::1]");
  });

  it("leaves punctuation inside a link alone", () => {
    for (const url of [
      "https://evil.tk/a,b!c",
      "https://amazon.com.au,evil.tk/x",
      `${AMAZON}/search?q=a.b`,
      `${AMAZON}/orders`,
    ]) {
      expect(stripTrailingPunctuation(url)).toBe(url);
    }
  });

  it("stays linear on a long run of brackets and punctuation", () => {
    // A backtracking `/[.,;:!?)]+$/` is quadratic in a run like these.
    expect(stripTrailingPunctuation(`${AMAZON}${")".repeat(100_000)}`)).toBe(AMAZON);
    expect(stripTrailingPunctuation(`${AMAZON}${"!)".repeat(50_000)}`)).toBe(AMAZON);
    const balanced = `${AMAZON}/${"(".repeat(50_000)}${")".repeat(50_000)}`;
    expect(stripTrailingPunctuation(balanced)).toBe(balanced);
  });
});

describe("checkUrl reads the host without the punctuation after it", () => {
  it("scores a genuine link the same with or without punctuation after it", () => {
    // main: 45/likely_scam for ",", ")", '"', "**", ";" and "!" ("Impersonates
    // amazon in the domain name"), 55 for a curly quote, 60 ("Couldn't parse")
    // for ">" and "]".
    const bare = checkUrl(AMAZON, undefined, "AU");
    expect(outcome(bare)).toEqual({ verdict: "safe", score: 0 });
    for (const end of [",", ")", '"', "**", ";", "!", "\u201D", ">", "]"]) {
      const r = checkUrl(AMAZON + end, undefined, "AU");
      expect(outcome(r), JSON.stringify(end)).toEqual(outcome(bare));
      expect(r.flags, JSON.stringify(end)).toEqual(bare.flags);
    }
  });

  it("keeps a government link on the allowlist", () => {
    // main: safe 0, without the allowlist's flag — "my.gov.au)" missed it.
    const r = checkUrl("https://my.gov.au)", undefined, "AU");
    expect(outcome(r)).toEqual({ verdict: "safe", score: 5 });
    expect(r.flags).toContain("A real Australian government website");
  });

  it("still scores a lookalike, and no longer hides its top-level domain", () => {
    // main: 45 each. "tk)" and "tk," are not the .tk top-level domain, so the
    // suspicious-TLD row the bare form gets (75) went missing.
    for (const [bare, punctuated] of [
      [SQUAT, `${SQUAT})`],
      ["https://amazon.com.au.evil.tk", "https://amazon.com.au.evil.tk,"],
    ]) {
      const expected = checkUrl(bare, undefined, "AU");
      const r = checkUrl(punctuated, undefined, "AU");
      expect(outcome(r), punctuated).toEqual(outcome(expected));
      expect(r.verdict, punctuated).toBe("likely_scam");
      expect(r.flags.some((f) => f.startsWith("The web address ends in .tk")), punctuated).toBe(true);
      expect(r.flags.some((f) => f.startsWith('Uses the name "amazon" in a web address')), punctuated).toBe(true);
    }
  });

  it("keeps an elided link as written rather than trimming it to a bare scheme", () => {
    // "https://..." is how people write a link they are leaving out. Trimmed to
    // "https://" it would fail to parse, and an unparseable link scores 60.
    for (const elided of ["https://...", "https://)", "..."]) {
      expect(checkUrl(elided, undefined, "AU").flags.join(" "), elided).not.toMatch(/isn't a working web address/);
    }
    const r = checkSms("I got a text saying go to https://... and log in", undefined, "AU");
    expect(hasRow(r, DODGY_LINK)).toBe(false);
  });
});

describe("checkSms scores a genuine link the same with punctuation after it", () => {
  it("leaves a brand text where the same text without punctuation is", () => {
    // main: 55/likely_scam for each punctuated form, 35 without.
    const plain = checkSms(`Amazon: your order has shipped. Track it at ${AMAZON} thanks`, undefined, "AU");
    for (const text of [
      `Amazon: your order has shipped (${AMAZON})`,
      `Amazon: your order has shipped (see ${AMAZON}).`,
      `Amazon: your order has shipped (${AMAZON}), thanks`,
      `Amazon: your order has shipped. Track it at ${AMAZON}, thanks`,
      `Amazon: your order has shipped. Track it at ${AMAZON}; thanks`,
      `Amazon: your order has shipped. Track it at ${AMAZON}! Thanks`,
      `Amazon: your order has shipped. Track it at "${AMAZON}"`,
      `Amazon: your order has shipped. Track it at '${AMAZON}'`,
      `Amazon: your order has shipped. Track it at \u201C${AMAZON}\u201D`,
      `Amazon: your order has shipped. Track it at <${AMAZON}>`,
      `Amazon: your order has shipped [${AMAZON}]`,
      `Amazon: your order has shipped. [Track it](${AMAZON})`,
      `Amazon: your order has shipped. Track it at **${AMAZON}**`,
    ]) {
      const r = checkSms(text, undefined, "AU");
      expect(outcome(r), text).toEqual(outcome(plain));
      expect(hasRow(r, DODGY_LINK), text).toBe(false);
    }
  });

  it("does the same in another region", () => {
    // main: 75/likely_scam with the parenthesis, 35 without.
    const plain = checkSms(
      "Royal Mail: your parcel is out for delivery today. Track it at https://www.royalmail.com thanks",
      undefined,
      "GB",
    );
    const r = checkSms("Royal Mail: your parcel is out for delivery today (https://www.royalmail.com)", undefined, "GB");
    expect(outcome(r)).toEqual(outcome(plain));
  });

  it("keeps the official-link exemption for an agency's own site", () => {
    // main: 55/likely_scam each — the host "my.gov.au)" missed the allowlist, so
    // the government-impersonation rows fired on a link to myGov itself.
    const plain = checkSms("ATO: your notice of assessment is ready at https://my.gov.au thanks", undefined, "AU");
    expect(outcome(plain)).toEqual({ verdict: "safe", score: 15 });
    for (const [region, text] of [
      ["AU", "ATO: your notice of assessment is ready (https://my.gov.au)"],
      ["AU", "ATO: your notice of assessment is ready at https://my.gov.au, thanks"],
      ["AU", 'ATO: your notice of assessment is ready at "https://my.gov.au"'],
      ["GB", "HMRC: your tax code has changed (https://www.gov.uk)"],
    ]) {
      const r = checkSms(text, undefined, region);
      expect(outcome(r), text).toEqual(outcome(plain));
      expect(hasRow(r, "Says it's from a government agency — check with the agency yourself, through its official website or app"), text).toBe(false);
    }
  });
});

describe("checkSms still scores a lookalike with punctuation after it", () => {
  it("flags a brand lookalike as it does without the punctuation", () => {
    // main: 55/likely_scam each, unchanged.
    for (const [plain, punctuated] of [
      [`Amazon: your order has shipped. Track it at ${SQUAT} thanks`, `Amazon: your order has shipped (${SQUAT})`],
      [`Amazon: your order has shipped. Track it at ${SQUAT} thanks`, `Amazon: your order has shipped. Track it at "${SQUAT}"`],
      [`Amazon: your order has shipped. Track it at ${SQUAT} thanks`, `Amazon: your order has shipped. Track it at \u201C${SQUAT}\u201D`],
      [`Amazon: your order has shipped. Track it at ${SQUAT} thanks`, `Amazon: your order has shipped [${SQUAT}]`],
      [
        "Amazon: your order has shipped. Track it at https://amazon.com.au.evil.tk thanks",
        "Amazon: your order has shipped. Track it at https://amazon.com.au.evil.tk, thanks",
      ],
    ]) {
      const expected = checkSms(plain, undefined, "AU");
      const r = checkSms(punctuated, undefined, "AU");
      expect(outcome(r), punctuated).toEqual(outcome(expected));
      expect(r.verdict, punctuated).toBe("likely_scam");
      expect(hasRow(r, DODGY_LINK), punctuated).toBe(true);
    }
  });

  it("gives an agency lookalike no exemption", () => {
    // ato-refund.top is suspicious by itself since url.nameAndSignIn, which adds 20.
    for (const [text, score] of [
      ["ATO: your refund is ready (https://ato-refund.top)", 75],
      ["ATO: your refund is ready at https://ato-refund.top, thanks", 75],
      ["ATO: your refund is ready (https://my.gov.au.evil.tk)", 55],
    ] as const) {
      const r = checkSms(text, undefined, "AU");
      expect(r.verdict, text).toBe("likely_scam");
      expect(r.score, text).toBe(score);
      expect(hasRow(r, "Says it's from a government agency — check with the agency yourself, through its official website or app"), text).toBe(true);
    }
  });
});

describe("the other entry points read the same host", () => {
  const mail = (body: string) =>
    `From: Amazon <shipment-tracking@amazon.com.au>\nSubject: Your order has shipped\n\n${body}`;

  it("checkEmail", () => {
    // main: 44/suspicious with the parenthesis or comma, 30 without.
    const plain = checkEmail(mail(`Your order has shipped. Track it at ${AMAZON} thanks`), undefined, "AU");
    for (const body of [`Your order has shipped (${AMAZON})`, `Your order has shipped. Track it at ${AMAZON}, thanks`]) {
      expect(outcome(checkEmail(mail(body), undefined, "AU")), body).toEqual(outcome(plain));
    }
    // A lookalike: 44 either way, on main and now.
    const squat = checkEmail(mail(`Your order has shipped. Track it at ${SQUAT} thanks`), undefined, "AU");
    expect(outcome(checkEmail(mail(`Your order has shipped (${SQUAT})`), undefined, "AU"))).toEqual(outcome(squat));
  });

  it("checkCustom", () => {
    // main: 22/suspicious for a genuine link with a comma or parenthesis (0
    // without), and 22 for a lookalike with one (37 without).
    const plain = checkCustom(`Track it at ${AMAZON} thanks`, undefined, "AU");
    expect(outcome(checkCustom(`Track it at ${AMAZON}, thanks`, undefined, "AU"))).toEqual(outcome(plain));
    expect(outcome(checkCustom(`(${AMAZON})`, undefined, "AU"))).toEqual(outcome(plain));

    const squat = checkCustom(`Track it at ${SQUAT} thanks`, undefined, "AU");
    expect(squat.score).toBeGreaterThan(plain.score);
    expect(outcome(checkCustom(`Track it at ${SQUAT}, thanks`, undefined, "AU"))).toEqual(outcome(squat));
    expect(outcome(checkCustom(`(${SQUAT})`, undefined, "AU"))).toEqual(outcome(squat));
  });

  it("analyzeContent", async () => {
    // main: the message card scored 55 with the parenthesis, 35 without.
    const card = async (text: string) => (await analyzeContent(text, undefined, "AU")).find((c) => c.kind === "message");
    const plain = await card(`Amazon: your order has shipped. Track it at ${AMAZON} thanks`);
    const r = await card(`Amazon: your order has shipped (${AMAZON})`);
    expect(r && outcome(r.result)).toEqual(plain && outcome(plain.result));
  });

  it("keeps a balanced parenthesis in the link it reports", async () => {
    // main: both gave ".../wiki/Scam_(fraud", trimming the link's own ")".
    const wiki = "https://en.wikipedia.org/wiki/Scam_(fraud)";
    const cards = await analyzeContent(`See (${wiki}) for more`, undefined, "AU");
    expect(cards.filter((c) => c.kind === "url").map((c) => c.value)).toEqual([wiki]);
    expect(extractIdentifiers(`See ${wiki}.`).scamUrl).toBe(wiki);
  });
});
