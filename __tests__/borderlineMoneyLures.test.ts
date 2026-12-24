// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Lures a real person could nearly have written, so they warn (suspicious) and do
// not accuse (likely scam) on their own. Probed 2026-12-24.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import { INVESTMENT_GROUP_FLAG, INVESTMENT_MENTOR_FLAG } from "../packages/detect/src/signals/investmentTip";

const JOB = "Task/job recruitment pattern";
const PAYROLL = "Payment details presented as recently changed";
const FLAGS = [JOB, PAYROLL, INVESTMENT_GROUP_FLAG, INVESTMENT_MENTOR_FLAG];

const both = (text: string) => [
  checkSms(text, undefined, "US"),
  checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, "US"),
];

describe("lures that warn", () => {
  it.each([
    [JOB, "Hello, I am a recruiter. We have a part-time remote position, 60-90 minutes a day, earn $200-$500 daily. Are you interested?"],
    [JOB, "Hiring now! Work 1 hour a day from home and get $300 per day. Text me on WhatsApp."],
    [JOB, "Make £250 a day in your spare time. Message Anna to start."],
    [JOB, "You will be rating hotels online to help merchants boost their visibility. Training is provided and commission is paid daily. Reply YES to start."],
    [JOB, "We need people to like videos. You are paid per task. Contact our manager on Telegram."],
    [JOB, "Part-time: help optimise apps and receive a commission on each order."],
    [PAYROLL, "I switched banks. Can you update my direct deposit before the next pay run? I will send the routing and account numbers now."],
    [PAYROLL, "Hi, I have changed banks. Please change my salary to the new account. The account details are below."],
    [INVESTMENT_GROUP_FLAG, "You have been added to our private stock group. Professor Allen shares one share to buy each morning and members made 40 percent last month."],
    [INVESTMENT_GROUP_FLAG, "Join our trading community. Coach Lee posts stock picks daily."],
    [INVESTMENT_GROUP_FLAG, "Our stock chat made 25% last week. Want in?"],
    [INVESTMENT_GROUP_FLAG, "Our investors club tripled their money this spring. Want in?"],
    [INVESTMENT_MENTOR_FLAG, "My uncle is a trader and showed me how to double my savings in three weeks. I can teach you. You only need to start with 500 and I will guide you."],
    [INVESTMENT_MENTOR_FLAG, "I make 20% a week from crypto. Let me show you, it's easy."],
  ])("%s: %s", (flag, text) => {
    const [sms, email] = both(text);
    for (const r of [sms, email]) {
      expect((r.signals ?? []).filter((s) => s.text.startsWith(flag))).toHaveLength(1);
    }
    expect(email.verdict).toBe("suspicious");
    // By text, the payroll lure's account numbers and deadline add their own rows.
    expect(["suspicious", ...(flag === PAYROLL ? ["likely_scam"] : [])]).toContain(sms.verdict);
  });

  it("counts a group with a mentor in it once", () => {
    const [r] = both("Join our crypto group. I can teach you to double your money in two weeks.");
    const flags = (r.signals ?? []).map((s) => s.text);
    expect(flags.filter((f) => f.startsWith(INVESTMENT_GROUP_FLAG))).toHaveLength(1);
    expect(flags.filter((f) => f.startsWith(INVESTMENT_MENTOR_FLAG))).toHaveLength(0);
  });
});

describe("genuine messages near each lure", () => {
  it.each([
    // Jobs
    "Hello, I am a recruiter with Hays. We have a part-time remote role, 20 hours a week at $38 an hour. Are you interested?",
    "Contract Java developer, remote, £450 a day, six months. Interested? Reply with your CV.",
    "Dog walker needed, 30 minutes a day, $25 per day. Text me if you can help.",
    "Can you do the school run? It's 40 minutes a day and Dad's day rate is $600 a day so he can't.",
    // Ratings
    "Thanks for staying with us. Would you mind rating the hotel online? It helps other guests.",
    "Review our products and earn 200 points on your next order.",
    "Our agents review hotels before listing them and charge no commission. Contact us any time.",
    "Your affiliate commission has been paid. See the products report in your account.",
    "We're hiring a sales rep. Commission is paid monthly. Contact us.",
    "Guests rate restaurants on our site, and owners get daily payouts.",
    // Payroll
    "Could you change my pay slip address? My account number is the same as before.",
    "Can you tell me where in the HR portal I can update my direct deposit? I switched banks.",
    "I switched banks last month, so please ignore the old account number on my form.",
    "I changed banks. How do I update my direct deposit?",
    // Investing
    "I can show you how to double your savings by cooking at home.",
    "You have been added to our book group. Allen picks one book each month and members meet on the last Friday.",
    "Our investment club meets on Tuesday. Mr Shaw will talk about pensions.",
    "The fund returned 4 percent last year. Join our investor community webinar on Thursday.",
    "My uncle taught me to save. Start with 500 in the bank and add a bit each week.",
    "I can teach you to trade, but it took me years and most people lose money.",
    "Sales of our trading cards group rose 30% last month.",
    "Beware of scams: a new friend may offer to show you how to double your money by trading crypto.",
    "ASIC warns that scammers run WhatsApp investment groups promising 30% a week.",
  ])("stays quiet: %s", (text) => {
    for (const r of both(text)) {
      for (const flag of FLAGS) {
        expect((r.signals ?? []).filter((s) => s.text.startsWith(flag)), flag).toEqual([]);
      }
    }
  });
});
