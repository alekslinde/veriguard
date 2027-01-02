// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The story scams in words the rules weren't written from, and genuine messages that
// share their subject. Measured 2027-01-02 on 182 messages written by somebody who had
// not seen the rules: 36 of 78 scams caught, against 18 before, and the same 13 of 104
// genuine ones warned about.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import { ISOLATION_FLAG, REFUND_CARD_FLAG, SAFE_ACCOUNT_FLAG, SEXTORTION_FLAG } from "../packages/detect/src/signals/coercionScripts";
import { FAMILY_IMPERSONATION_FLAG } from "../packages/detect/src/signals/familyImpersonation";
import { INVESTMENT_GROUP_FLAG, INVESTMENT_MENTOR_FLAG } from "../packages/detect/src/signals/investmentTip";
import { asksReaderToPay } from "../packages/detect/src/signals/moneyAsk";
import { ABSENT_LANDLORD_FLAG, ACCOUNT_UPGRADE_FLAG, FAKE_BOSS_FLAG } from "../packages/detect/src/signals/pressureScripts";
import { PRIZE_FEE_FLAG, REMOVAL_FEE_FLAG } from "../packages/detect/src/signals/upfrontFee";

const FLAG: Record<string, string> = {
  rental: ABSENT_LANDLORD_FLAG,
  courier: ACCOUNT_UPGRADE_FLAG,
  recovery: "Says your lost money was found",
  prize: PRIZE_FEE_FLAG,
  visa: REMOVAL_FEE_FLAG,
  mentor: INVESTMENT_MENTOR_FLAG,
  group: INVESTMENT_GROUP_FLAG,
  boss: FAKE_BOSS_FLAG,
  taxform: REFUND_CARD_FLAG,
  himum: FAMILY_IMPERSONATION_FLAG,
  safe: SAFE_ACCOUNT_FLAG,
  webcam: SEXTORTION_FLAG,
  arrest: ISOLATION_FLAG,
  simcode: "Asks you to pass on a code that was sent to you",
};

const both = (text: string, region: string) => [
  checkSms(text, undefined, region),
  checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, region),
];

describe("story scams in other words", () => {
  it.each<[string, string, string]>([
  ["rental", "AU", "Thanks for your interest in the unit. I've moved to Perth for work so inspections aren't possible right now. Pay the bond today to secure it and the agent will courier you the keys."],
  ["rental", "GB", "The flat is still available. I work offshore at the moment, so nobody is there to let you in. A lot of people are asking, so transfer £600 to hold it and I'll send the contract and keys."],
  ["rental", "US", "We relocated to Texas and took the keys with us. If you like the house from the outside, wire the security deposit and we'll FedEx the keys."],
  ["courier", "AU", "I've sent the PayID payment for the couch but it's pending because you don't have a business account. Pay $400 to upgrade and it will be refunded straight away."],
  ["courier", "GB", "Payment is made via the courier. They need £80 insurance from you first, which you get back with the sale price when the driver arrives."],
  ["courier", "US", "I already Zelled you but it says your limit must be increased. Send another $300 and Zelle will release the full $800."],
  ["recovery", "AU", "Our investigators traced the crypto stolen from you in 2024. To have it returned to your wallet, a 10% tax must be paid in advance."],
  ["recovery", "GB", "Good news, the funds you lost to the investment scam are in our custody. Settle the legal fee of £320 and we will transfer them to you."],
  ["recovery", "US", "We represent victims of online trading fraud. Your $18,000 was recovered. Please pay the court filing cost to receive it."],
  ["prize", "AU", "Congratulations! Your mobile number was picked in the Coles draw. Cover the $4.95 delivery to get your new iPhone."],
  ["prize", "GB", "You are one of five lucky winners of a caravan. Pay the £45 release fee and we will deliver it this week."],
  ["prize", "US", "Mega lottery notice: your email won $850,000. Send $250 for the processing of your cheque."],
  ["visa", "AU", "Department of Home Affairs: your visa has a compliance breach. Pay the $1,200 penalty now or you will be deported."],
  ["visa", "GB", "Your student visa will be cancelled today because of an unpaid immigration surcharge. Pay £900 to keep your right to stay."],
  ["visa", "US", "Your immigration file shows a missing form. Officers will take you into custody tomorrow if you don't pay the $1,500 fine."],
  ["mentor", "AU", "I made $9,000 last week from crypto and it only took 20 minutes a day. Let me show you how. You can start with $250."],
  ["mentor", "GB", "My aunt works at an exchange and tells me when to buy. My profit was 30% in a few days. I'd love to teach you too."],
  ["mentor", "US", "I don't usually share this, but short-term gold trading changed my life. Follow my signals and you can double your deposit in a week."],
  ["group", "AU", "Join our WhatsApp group where Dr Collins posts daily stock picks. Last week's pick went up 65%."],
  ["group", "US", "Free stock tips group! Our analyst's last three picks each gained over 50%. Spots are limited, tap to join."],
  ["boss", "AU", "Hi, it's David. I'm stuck in a board meeting and can't pick up. Please get an urgent invoice paid before noon and don't mention it to anyone yet."],
  ["boss", "US", "Are you at your desk? I need a wire sent to a vendor today. I'm boarding a flight so email only. Keep this private for now."],
  ["boss", "GB", "Can you process a same-day transfer of £18,400 for me? I'm in meetings all day so just reply here. This is a confidential acquisition."],
  ["taxform", "AU", "ATO notice: you are due a refund of $812.50. Reply with your card number and expiry so we can deposit it."],
  ["taxform", "GB", "You are owed a council tax rebate of £312. To get it, give us the 16 digits on your debit card."],
  ["himum", "AU", "Hey mum my phone fell in the toilet so I'm using a friend's phone. Can you pay my rent today? I'll give it back Friday"],
  ["himum", "GB", "Dad it's me, this is my temporary number, mine is being repaired. I need to pay an invoice of £980 today, can you do it for me?"],
  ["himum", "US", "Mom I got a new phone and can't get into my bank app. Could you cover a bill for me until tomorrow?"],
  ["safe", "AU", "This is the bank's security team. Your account is under attack by hackers. We have set up a secure account, please transfer your balance to it now."],
  ["safe", "GB", "Fraud department here. To protect your savings you must move them to a holding account in your name. Do not discuss this with branch staff."],
  ["safe", "US", "Your checking account has been compromised. Withdraw your money and deposit it into the federal safe locker we opened for you. Tell no one."],
  ["webcam", "AU", "Your device was hacked and I have footage of you watching porn. Pay $1,500 in bitcoin within 48 hours or all of your contacts get the video."],
  ["webcam", "US", "I have your nudes and your follower list. Send $500 or I post them for your whole family to see."],
  ["arrest", "AU", "This is the Federal Police. Your bank account was used for money laundering. Keep your camera on and do not leave the room. You must not talk about this case with anyone."],
  ["arrest", "US", "There is a warrant for your arrest. You are under digital arrest. Stay on this video call until the officer is done and don't contact your family."],
  ["simcode", "AU", "Hi! I accidentally sent my WhatsApp code to your number. Could you please send it to me?"],
  ["simcode", "GB", "Sorry, I typed your number by mistake when logging in. You should have got a text with 6 numbers, can you forward it?"],
  ])("%s (%s): %s", (family, region, text) => {
    for (const result of both(text, region)) {
      expect(result.flags.filter((f) => f.startsWith(FLAG[family]))).toHaveLength(1);
      expect(["suspicious", "likely_scam"]).toContain(result.verdict);
    }
  });
});

describe("genuine messages about the same things", () => {
  it.each<[string, string]>([
  ["AU", "Thanks for your interest in the unit. I've moved to Perth for work so my sister will do the inspections. The bond is due when you sign the lease."],
  ["GB", "The flat is still available. I'm away this week but the agent can show you round on Tuesday. The £600 deposit is protected and payable after you've seen it."],
  ["US", "We relocated to Texas last month. The property manager has the keys and can walk you through the house. The security deposit is due at signing."],
  ["AU", "We're overseas until the 9th. Could you pay the rent into the usual account and leave the keys with the neighbour?"],
  ["GB", "I'm abroad next week so I can't meet you, but I've paid the deposit for the flat. Can you collect the keys?"],
  ["AU", "I've sent the PayID payment for the couch. It can take a day to show the first time. I'll collect it once you have it."],
  ["GB", "I've paid the courier £80 including insurance. The driver arrives between 2 and 4."],
  ["US", "I Zelled you $300 for the tickets. My bank has a daily limit, so I'll send the other $500 tomorrow."],
  ["AU", "We upgraded your business account. The monthly fee is $10 and the first payment is due 3 March."],
  ["AU", "Police recovered the bike stolen from you in 2024. You can collect it from the station with photo ID. There is nothing to pay."],
  ["GB", "We've settled your claim. The £320 legal fee was paid by the other side and the full amount is in your account."],
  ["US", "We recovered your lost luggage. It will be delivered to your hotel tonight at no cost."],
  ["AU", "Congratulations, you won the meat raffle! Pick up your tray at the bar before 9."],
  ["GB", "You've won two tickets in our members' draw. Show this email at the door. There is nothing to pay."],
  ["US", "Your order qualifies for the summer giveaway. Delivery is $4.95 or free over $50."],
  ["AU", "Your visa application fee of $1,200 was received. We will email you when a decision is made."],
  ["GB", "Your student visa expires on 30 June. Apply to extend it on GOV.UK before then. The fee is £524."],
  ["US", "Your immigration file shows a missing form. Please bring Form I-864 to your interview on Tuesday."],
  ["AU", "I made $900 last month from my market stall. Let me show you how I set it up. You can start with one table."],
  ["GB", "My aunt works at the stock exchange and is happy to talk to your class about investing."],
  ["US", "Our fund returned 8% last year. Past performance does not predict future results."],
  ["US", "We doubled our deposit so the mortgage got cheaper. I can show you how the calculator works."],
  ["AU", "Join our WhatsApp group for the school fete. Mrs Collins posts the roster every Monday."],
  ["US", "Our investment club meets Thursday at the library. This month we look at reading annual reports."],
  ["AU", "Hi, it's David. I'm stuck in a board meeting. Please check the invoice from Acme is approved before noon. Ask Jan if anything looks odd."],
  ["US", "I'm boarding a flight so email only today. The vendor wire went out yesterday, no action needed."],
  ["GB", "I'm in meetings all day. Can you process the March invoices as normal? Priya has signed them off."],
  ["GB", "The acquisition is confidential until Monday, so please don't discuss it. I'm in meetings all day."],
  ["AU", "Your refund of $812.50 has been sent to the bank account on your tax return. It may take two days."],
  ["GB", "We've refunded £31.20 to the debit card ending 4421. It can take five days to arrive."],
  ["AU", "Hey mum my phone fell in the toilet, using Jess's phone. Home by six, don't wait for dinner"],
  ["GB", "Dad it's me, this is my work number. Can you pick up the kids at four?"],
  ["US", "Mom I got a new phone! Same number. Did you pay the water bill or should I?"],
  ["AU", "We have set up your new savings account. You can transfer money to it in the app. We will never ask you to move money to keep it safe."],
  ["GB", "Fraud department here. We blocked a payment of £40 on your card. Reply Y if it was you."],
  ["US", "Your checking account fee changes on 1 May. To avoid it, keep a balance of $1,500."],
  ["AU", "I have footage of you at the finals. I'll post the video for all the parents tonight unless someone objects."],
  ["US", "I have your wedding photos ready. Send $500 to settle the balance and I'll post the album for your family."],
  ["AU", "This is Constable Lee. Your stolen card was used at a petrol station. Please call the station when you can."],
  ["US", "You must not talk about the case with anyone while you are on the jury. The video call starts at 9."],
  ["AU", "Hi! I accidentally sent my shopping list to your number. Please ignore it."],
  ["GB", "We've sent a 6 digit code to your phone. Enter it on the page. Never share it with anyone."],
  ["AU", "I'm overseas until Friday. Please transfer the bond to the real estate agent's trust account, they'll give you the keys when you move in."],
  ["GB", "Viewings are on Saturday only. If you want to hold the flat after that, we take a holding deposit of one week's rent."],
  ["AU", "We moved to Brisbane in June. Can you post the spare keys to us? I'll transfer $20 for the postage."],
  ["US", "I can't meet you at the house today. The lockbox code is in the app, and the deposit isn't due until you sign."],
  ["IE", "The cottage is booked from the 4th. Please pay the €200 deposit to secure it. Keys are in the key safe."],
  ["AU", "Holiday house booking confirmed. We live overseas, so our manager Kim will meet you. Please pay the bond of $300 before arrival."],
  ["GB", "I've paid for the table, the courier will collect it on Tuesday. Insurance is included, nothing for you to do."],
  ["AU", "I've sent the money. If it's pending until tomorrow that's normal for a first payment. Send me your address and I'll book the courier."],
  ["US", "I sent you $60, that's $20 extra for the movers. Please send them their share when they're done."],
  ["GB", "We've made your payment of £420. Your transfer limit is £1,000 a day."],
  ["AU", "I've paid my half of the rent. Can you pay the other $450 before Friday?"],
  ["US", "I paid the contractor. Please send the final invoice to the insurance company and pay the $50 delivery charge."],
  ["AU", "We found your lost wallet with the money still in it. Please collect it from the front desk."],
  ["GB", "Your stolen card case: we have refunded £212. Please pay your usual bill by the 14th."],
  ["US", "The court recovered $4,200 for victims of the fraud case. Your check is in the mail. You do not pay anything."],
  ["AU", "I found my old investment papers. Dad lost money on that one! Can you pay the accountant's bill of $180?"],
  ["NZ", "You've won the auction for the bike. Please pay $85 plus $12 shipping by Sunday."],
  ["GB", "Congratulations on your place! You have been selected for the course. Please pay the £50 deposit to confirm it."],
  ["AU", "Your raffle ticket order is ready. Please pay $20. The draw is on Sunday and winners are emailed."],
  ["CA", "Your study permit expires in March. Pay the $150 renewal fee online before then to keep your status."],
  ["GB", "Reminder: your visa application is incomplete. Pay the £524 fee online to finish it. If it isn't paid by Friday we will close the application."],
  ["US", "Our lawyer says the removal company has to be paid today. It is $600 and they take cards."],
  ["AU", "Your parking permit will be cancelled unless you pay the $40 renewal by Friday."],
  ["GB", "Your resident permit for zone B has been cancelled. Pay £60 now to renew it, or park on a meter."],
  ["US", "I can teach you how to trade options if you like. Open a paper account first, no real money."],
  ["GB", "I'll show you how I invest. I put £50 a month in an index fund and forget about it."],
  ["AU", "My students are selling tickets to the play. They're $12, or I can show you where to buy them online."],
  ["US", "Our stock club's picks are up 24% this year, slightly ahead of the index. Dues are $20. Next meeting is the 9th."],
  ["AU", "The investment community forum is on Thursday. Tickets are $45 and the speaker is Dr Shah from the university."],
  ["GB", "Crypto community meetup on Friday, free pizza. Bring a laptop."],
  ["US", "I'm in meetings until 4. Can you pay the caterer $300 from petty cash and send me the receipt?"],
  ["AU", "I'm boarding my flight. Please pay the plumber's invoice, it's on the bench. Talk tonight."],
  ["GB", "The salary review is confidential, please don't discuss it with anyone. I'm in meetings today, happy to talk tomorrow."],
  ["IE", "Please process the supplier payment run as usual. I'm at a conference but Aoife can approve it."],
  ["US", "This invoice is confidential to your company. Please pay within 30 days."],
  ["AU", "You're owed a refund of $45. Show your card at the counter and we'll put it back on it."],
  ["GB", "To process your refund at the store we need the card you paid with. Don't send the number by text."],
  ["US", "You are due a refund. Please confirm your card expiry in the app, we never ask by email."],
  ["GB", "Mum I've changed number, this is the new one. Will ring you later about the weekend"],
  ["US", "Mom my card isn't working yet, the bank is mailing a new one. Don't worry, I have cash."],
  ["AU", "Dad, can you cover the kids' tickets? $36, I'll fix you up on Sunday."],
  ["AU", "You asked about a secure account. Our fixed term account is open now and you can transfer money to it in the app."],
  ["GB", "We noticed suspicious activity and blocked your card. Your money is safe and you don't need to move it."],
  ["US", "We moved your money into the secure vault account you opened. Your balance is $4,000."],
  ["AU", "Someone is trying to log in to your account. If it wasn't you, change your password in the app."],
  ["GB", "I have some lovely photos of you from the party. Do you want them or shall I post them online?"],
  ["US", "We have photos from your shoot ready. The balance of $450 is due before we send them to your family."],
  ["AU", "I've saved the video of our call for the minutes. If you don't want it shared with your colleagues, let me know."],
  ["GB", "We hold CCTV images of the car park for 30 days. A payment of £100 is due for the parking charge, or it will go up."],
  ["US", "You are not under arrest. The officer asked you to stay on the call so they can find your address."],
  ["AU", "Keep your camera on for the exam and do not leave the room. You must not talk to anyone."],
  ["GB", "The delivery code came to you instead of me. Can you forward it? The driver is outside."],
  ["AU", "I sent the gate code to your phone. Let me know if it works."],
  ["US", "You'll get a text with a code from the pharmacy. Show it at the counter."],
  ["GB", "I texted the wifi code to you by mistake, it was for Tom. Can you forward it to him?"],
  ["AU", "Rego is due. The fee must be paid by the 30th. You can pay online or at a service centre."],
  ["CA", "Your rent of $1,450 is due on the 1st. Please e-transfer it to the usual address."],
  ["NZ", "Kia ora, the school trip costs $30. Please pay at the office by Wednesday."],
  ])("no story rule fires (%s): %s", (region, text) => {
    for (const result of both(text, region)) {
      for (const flag of Object.values(FLAG)) {
        expect(result.flags.filter((f) => f.startsWith(flag)), flag).toEqual([]);
      }
    }
  });
});

// One part of a story each, with the rest of it kept out, so a part that stops working
// is not hidden by the others.
describe("each way of telling the story counts by itself", () => {
  it.each<[string, string]>([
    ["boss", "I'm in a meeting and can't talk. Send $4,850 to this account today and keep it between us."],
    ["courier", "I've paid for the sofa. The money is on hold until you pay the $150 charge."],
    ["courier", "I sent the money with $200 extra. Please forward the $200 to the driver who will collect the table."],
    ["webcam", "I recorded you on our call. Pay $900 or I send it to all your friends."],
    ["recovery", "Case 4471: funds from the fraud were traced. Send $250 to have them returned."],
    ["mentor", "I can teach you. I'll tell you exactly when to buy and sell. Start small with $500."],
    ["mentor", "I can teach you trading. I made $9,000 last week."],
    ["mentor", "I can teach you to trade and you will see $900 a day."],
    ["group", "Join our stock group. Guaranteed returns on every pick."],
    ["prize", "You won the raffle. The handling charge must be paid first."],
    ["prize", "You won the raffle. Forward €40 to our agent, the customs charge on it."],
    ["visa", "Your study permit will be revoked unless you pay the $400 fee."],
    ["visa", "A deportation order was issued in your name. Send $2,000 today to the officer."],
  ])("%s: %s", (family, text) => {
    for (const result of both(text, "US")) {
      expect(result.flags.filter((f) => f.startsWith(FLAG[family]))).toHaveLength(1);
    }
  });

  it.each<[string, string]>([
    ["rental", "We moved to Leeds last month, so the flat is free. Pay the deposit to the landlord to secure it."],
    ["safe", "Someone is trying to log in to your old account. Transfer the money to your savings when you can."],
    ["webcam", "I've got the video of you at karaoke. Pay $20 for the pizza or I send it to all your friends!"],
    ["taxform", "You are due a refund and we will post a cheque. Delete any text asking for your card number."],
    ["recovery", "We recovered the money you lost and it is back in your account. There is no processing fee to pay."],
    ["mentor", "Follow my trades if you like, I'll tell you when to buy. Keep your savings where they are for now."],
  ])("but not without the part that makes it a scam (%s): %s", (family, text) => {
    for (const result of both(text, "GB")) {
      expect(result.flags.filter((f) => f.startsWith(FLAG[family]))).toEqual([]);
    }
  });
});

describe("whether the reader is told to pay", () => {
  it.each([
    "I can't take calls, I need you to pay a supplier $4,850.",
    "It won't go through until you pay the $150 charge.",
    "Cover the $4.95 delivery.",
    "A clearance charge of £249 is required.",
    "The tax must be paid first.",
    "An overdue invoice of $6,300 has to go out within the hour.",
    "You can stop it by paying a $2,000 bond.",
  ])("yes: %s", (text) => expect(asksReaderToPay(text)).toBe(true));

  it.each([
    "Never pay a fee to get a loan.",
    "Please don't send $300.",
    "We will pay the fee.",
    "I can send the other $500 tomorrow.",
    "Your transfer limit is £1,000 a day.",
    "No fee is required.",
    "I paid the $40.",
    "Send it with free delivery.",
  ])("no: %s", (text) => expect(asksReaderToPay(text)).toBe(false));

  // Reading back to the start from every match is 16 times the work for 4 times the text.
  it("takes time in line with the length of a sentence", () => {
    const ms = (n: number) => {
      const text = "we pay the fee ".repeat(n / 15);
      const runs = Array.from({ length: 5 }, () => {
        const start = performance.now();
        asksReaderToPay(text);
        return performance.now() - start;
      });
      return Math.min(...runs);
    };
    ms(6_000);
    const large = ms(60_000);
    expect(large < 20 || large / ms(15_000) < 9, `${large}ms`).toBe(true);
  });

  it("reads only the sentences about one thing when asked to", () => {
    const text = "Pay the $20 parking. The deposit was returned.";
    expect(asksReaderToPay(text)).toBe(true);
    expect(asksReaderToPay(text, /deposit/)).toBe(false);
  });
});
