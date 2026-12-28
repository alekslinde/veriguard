// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// A job you have to pay for (#652, sweep of 2026-12-27).

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import type { RegionCode } from "@veriguard/detect/regions";
import { JOB_FEE_FLAG } from "../packages/detect/src/signals/upfrontFee";

const both = (text: string, region: RegionCode = "GB") => [
  checkSms(text, undefined, region),
  checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, region),
];
const rows = (r: ReturnType<typeof checkSms>) => (r.signals ?? []).filter((s) => s.text.startsWith(JOB_FEE_FLAG));

describe("a job you have to pay for", () => {
  it.each<[RegionCode, string]>([
    // The two from the sweep: 12 and 0 before the rule.
    ["AU", "Dear Applicant, you have been selected for a remote data-entry position. Pay a $45 registration fee today to secure your position and receive your starter kit."],
    ["NG", "Dear Aspiring Employee, your EFCC recruitment application requires a 3354 naira processing fee. Pay now to secure your position."],
    // How the job is given
    ["KE", "You have qualified for the hotel job. Send KSh 1,500 for uniform to 0700 000 123 and report on Monday."],
    ["ZA", "You got the security guard post at Umbra Protection. R250 training fee must be paid today or your place goes to next person."],
    ["CA", "You are accepted as caregiver in Canada. Medical exam fee of 4,500 pesos must be paid to our agency account first."],
    ["US", "Hey, u got the job!! Only thing is the background check, $39.99, send it to me and I'll run it tonight."],
    ["SG", "Offer letter for Retail Associate is ready. To release it, kindly PayNow $28 processing fee to 8000 0000."],
    ["IE", "The bar staff position at the festival is yours! We only need €40 by Revolut for your wristband and training."],
    ["AU", "Got you the shift at the stadium. Just flick me 30 bucks on PayID for the hi vis."],
    ["IN", "Your application for Factory Worker in Taiwan is approved. Processing fee: ₹3,000. Pay within 24 hours to keep your slot."],
    // How the payment is asked for
    ["US", "Your laptop for the remote assistant position ships once you send the $200 equipment deposit. Refunded on your first paycheck."],
    ["US", "You're hired. Purchase two $50 Apple gift cards for the software and text the codes to your supervisor."],
    ["US", "Offer letter attached for the Customer Support role, $24/hr. HR cannot release your start date until the $65 processing amount is received."],
    ["IN", "You are selected for data entry job. Kindly deposit Rs. 500 for ID card today only."],
    ["AU", "Your slot for the traffic control placement is approved. It is released if the 89 dollars for site induction isn't received by 5pm."],
    ["GB", "We are delighted to confirm your appointment as Data Entry Clerk. Training materials are sent once your payment of £60 has cleared."],
    // An excuse beside the demand doesn't cancel it
    ["GB", "You have been selected for the hostess role. No experience needed, just pay the $45 registration fee."],
    ["US", "You got the cashier job! Training is free, you only pay $25 for the uniform."],
    ["AU", "Congrats you are hired! We never ask for bank details. Just send $40 for the starter kit to start the job."],
    ["GB", "Your application for the caregiver position is approved. Don't forget to pay the $60 processing fee today."],
    ["IN", "You are shortlisted for the clerk job. If you do not pay the Rs 500 registration fee today your slot is cancelled."],
    // The sum in one sentence, the demand in the next
    ["KE", "You have qualified for a cleaner job in Qatar. Visa processing is KSh 18,000. Pay half now and half at the airport."],
    // A looser mention of the work, paid for in a way employers don't use
    ["US", "Hey, it's Marcus, your recruiter. The client wants you, but their system needs a $20 ID verification. Send it in bitcoin and you're all set for Tuesday."],
    ["AU", "Your warehouse shift starts Monday 6am. Just need the $89 white card processing sent by PayID before Friday or the spot goes to the next person."],
    // Asked for without "pay", and without a sum
    ["ZA", "You have been accepted for the driver job. The boots are $60, payable to the supervisor."],
    ["US", "You're hired. Buy a gift card for the software and text the code to your supervisor."],
    // Other ways to write the sum
    ["NG", "You have been selected for the job. Commission fee: ₦10,000. Pay today to secure your position."],
    ["NZ", "Kia ora, great news, the fruit packing role is yours. Visa paperwork fee is NZ$450, please deposit by Friday."],
    ["IN", "Your packing job at home is confirmed. Pay 750/- for material courier."],
  ])("%s: %s", (region, text) => {
    for (const r of both(text, region)) {
      expect(rows(r)).toHaveLength(1);
      // By email too: a paid-for job is no likelier in a long message.
      expect(rows(r)[0].points).toBe(35);
      expect(["suspicious", "likely_scam"]).toContain(r.verdict);
    }
  });

  it("still fires with a warning beside it", () => {
    const text = "Beware of scammers. You have been selected for the packer role. Pay the $45 registration fee today.";
    for (const r of both(text)) expect(rows(r)).toHaveLength(1);
  });
});

describe("genuine messages near it", () => {
  it.each([
    // The sweep's own three
    "Congratulations, you have been selected for the Warehouse Associate role at Woolworths. Please complete your induction paperwork by Friday.",
    "Thanks for applying — your interview with our HR team is confirmed for Tuesday at 10am.",
    "Your Centrelink JobSeeker payment has been approved and will be paid into your account on Thursday.",
    // Paid to whoever issues it
    "Welcome aboard Josh. Before your first shift you'll need a Working With Children Check. Apply through the state service site yourself (about $105) and we'll reimburse it in your first pay.",
    "We are pleased to offer you the position of Enrolled Nurse. Annual registration fees are payable directly to the board and are your responsibility.",
    "Congrats, you got the guard job at Maple Fork. You'll need your licence before shift one. Apply to the provincial registry and pay their fee yourself.",
    "You're hired! Please order your police check and pay the $50 fee at the police service website.",
    // Paid by the employer, or out of the wages
    "Hi Marcus, you're hired! Training is paid at $17/hr and we cover the cost of your $15 food handler card.",
    "Your shifts for next week are confirmed. The £25 cost of your DBS check will be deducted from your January pay.",
    "You have been selected for the trainee role. The company will pay the £80 course fee.",
    // What something costs elsewhere, or is paid back
    "We're delighted to confirm your offer for the role of Site Administrator. If you don't hold a White Card, courses are usually around $90 to $150, which you arrange and pay yourself.",
    "We are happy to offer you the job. Before your start date you will need to buy steel-capped boots (around $90); keep the receipt and we will reimburse you.",
    "Great news, we would like to offer you the care assistant role. The government fee is £49.50 and you pay this directly when you apply.",
    "Welcome aboard! Following up on your signed offer for the operator position. The employee medical premium is $84 per pay period and dental is $11.",
    // Money coming to the reader
    "Hi Alex, we'd like to offer you the barista job. Can you send over your bank details for payroll? Your first week's pay of $612 will be received on the 14th.",
    "Good news, your overtime has been approved for the shift on the 24th. That is an extra £96.40, due in your January pay.",
    "Welcome aboard! Your first pay will go in on the 15th. It'll be $1,840 after tax, straight to your bank by EFT.",
    "We are pleased to offer you the position of Assistant Manager at $65,000. Please send your bank details (sort code and account number) to HR.",
    "Job offer: Kitchen Hand. $1,100 a fortnight, paid by bank transfer. Reply YES to accept.",
    "Hey Sam, e-transfer for your trial shift ($96) just went out. You got the job, see you Monday.",
    "Offer letter attached. Relocation assistance of $3,000 is payable in your first month.",
    "You're hired! Your deposit of $50 will be refunded by PayPal when you finish the season.",
    "You're hired. Submit your hours each Friday at $25 per hour.",
    // A payment, but no job given
    "New starters in the swimming class: please pay the £20 registration fee by Friday.",
    "Thanks for taking the lamp. Please send $40 by PayPal before Friday.",
    // Paid back to an employer, held on a loaned item, or paid at a counter
    "Dear applicant, your Employment Pass application is in progress. Kindly reimburse the company S$105 for the application fee per clause 7 of your offer letter. PayNow to the UEN on the attached invoice.",
    "Welcome to the rink's part-time staff. The skate guard jacket has a $30 deposit which you get back when you return it. Bring cash or e-transfer to the front office before your first shift.",
    "Your visa appointment for the work permit is confirmed. Service centre fee of Rs 2,100 is payable at the counter on the day, along with your employer's offer letter and two photographs.",
    // A real fee, stated
    "You have been accepted for the driver role. You'll need a letter from your doctor, and the doctor's fee is $60.",
    "Congratulations, you've been offered the Security Officer role. Before starting you must hold an SIA licence. The licence fee is £184.",
    "You're hired! The worker screening application costs $107. Pay it at Service NSW.",
    "Congratulations on your appointment as Nurse. Your AHPRA registration fee of $193 is due before your start date.",
    // Life at work
    "Welcome to the team! Friday lunch is pizza, $12 each. Venmo me by Thursday if you're in.",
    "Hi Priya, your shift on Saturday is confirmed. Staff Christmas party is on the 18th - if you're coming, please send $25 to Jo by Friday for the dinner.",
    "You are hired! Locker keys need a £5 deposit, which you get back when you leave.",
    "Welcome to the union. Your membership is approved and your first fortnight's fee of $14.20 will come out on your next pay date.",
    // Not a payment at all
    "We'd like to offer you the Care Assistant role. $31.45 per hour plus super. Please send the signed contract.",
    "Offer letter attached. Position: Sales Associate. Salary: S$2,600/month. There is no deposit or fee of any kind payable by you.",
    "Your joining date is confirmed for the clerk job. Company does not collect security deposit or any charges from candidates.",
    // An employer buying something
    "Your job post \"Weekend Barista\" is approved. Pay $45 to publish it for 30 days.",
    "Your vacancy advert for a driver has been approved. Kindly pay KSh 1,500 to have it published this week.",
    // Other things held by a deposit
    "Happy to do your deck. To secure your job please pay the 20% deposit ($840) and we'll start Monday.",
    "Your bathroom job is booked in for 3rd March. We need £600 up front for the tiles before we can start.",
    "Your roofing job is confirmed. A 30% deposit of $2,100 is required to hold the date.",
    "You have been selected for the choir. Please pay the uniform fee of £20 by Friday.",
    "You've been accepted on our electrical training course. This is a private course, not a job. Fees are £2,400, first £800 to enrol.",
    "The owner has approved your application for 4/12 Banksia St. To secure the property please pay the $520 holding deposit today.",
    "You are accepted as a volunteer for the summer role. Please pay the £30 fee for your shirt before you start.",
    "Congratulations, your abstract was accepted and your role as session chair confirmed. Please pay the $350 conference registration fee by 1 March.",
    "Congratulations on your new job! Your removal booking is confirmed for 3 March. A £150 deposit is required to hold the van.",
    "Your security guard licence application has been approved. Pay the $134 licence fee to have your card issued.",
    "Congratulations, your application for the Christmas market stall has been accepted. Please pay the £60 pitch fee by 1 December. Bring your own rota of helpers for each shift.",
    // About somebody's job
    "I got the job!!! Start Monday. Can you lend me 3354 naira for transport, I'll pay you back month end.",
    "Mum did you pay the $45 for my police check? Need it for the new job before I start.",
    // Warnings
    "Fake job offers are circulating. Victims are told they got the job then asked to pay a $45 registration or training fee. Report the scam.",
    "Reminder: we never charge candidates a fee for a job offer. If anyone asks you for money, don't pay.",
  ])("stays quiet: %s", (text) => {
    for (const r of both(text)) expect(rows(r)).toEqual([]);
  });
});
