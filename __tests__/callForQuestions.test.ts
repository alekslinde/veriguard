// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";

// "Any questions? Call us on …" on a routine notice.
//
// The generic "asks you to call a number" row scored it 20, and that row then
// settled the sender's own name, so genuine notices read as scams: 40 for an
// energy supplier, 45 for Medicare, 65 for a postal operator, whose name sits
// in both the brand and the agency list. The row now waits for something else
// to score, and only where the message is recognisably routine.

const sms = (text: string, region: string) => checkSms(text, undefined, region);
const email = (text: string, region: string, domain: string) =>
  checkEmail(`From: Billing <billing@${domain}>\nSubject: Your account\n\n${text}`, undefined, region);

const CALL_ROW = /^Asks you to call a number/;
const OFFER_ROW = /^Gives a number to call if you have questions/;

describe("a number offered for questions on a routine notice", () => {
  it.each([
    ["GB", "Your direct debit has been set up with Octopus Energy for £64.00 a month. Any questions call us on 0808 164 1088."],
    ["GB", "Octopus Energy: your new tariff starts on 1 January. If you have any questions, please call us on 0808 164 1088."],
    ["GB", "British Gas: your engineer is booked for Tuesday. Questions? Call us on 0333 202 9802, 8am to 6pm Mon to Fri."],
    ["GB", "Royal Mail: your redelivery is booked for Friday. For any queries call us on 03457 740 740."],
    ["AU", "Medibank: your new membership card is in the mail. Any questions about your cover? Call us on 13 23 31."],
    ["AU", "Medicare: your new card has been posted. If you have any questions, call us on 132 011."],
    ["IE", "An Post: your mail redirection starts Monday. Any queries, call us on 01 705 7600."],
    ["AU", "Medicare: your appointment is booked for Friday. Any questions, call us on 132 011 before 5pm."],
    ["AU", "Medicare: your appointment is booked for Friday. Any questions, call us on 132 011 before your visit."],
    ["AU", "Medicare: your appointment is booked. Any questions, call us on 132 011 and press 1 for bookings."],
    ["AU", "Medicare: your appointment is booked. Any questions, call us on 132 011 and have your Medicare card handy."],
    ["AU", "Medicare: your letter is in the mail. You can also sign in to myGov to read it. Any questions, call us on 132 011."],
    ["AU", "Medibank: your statement has been posted. Log in to the app to see it sooner. Any questions? Call us on 13 23 31."],
    ["AU", "Medicare: your new card has been posted to your new address. Any questions, call us on 132 011."],
    ["AU", "Medicare: your new card has been posted. If you have moved to a new address, tell myGov. Any questions, call us on 132 011."],
    ["AU", "Australia Post: your mail redirection to your new address starts Monday. Any questions, call us on 13 76 78."],
    ["AU", "Medicare: your appointment is booked. The clinic did not request any tests. Any questions, call us on 132 011."],
    ["GB", "Royal Mail: your redirection to your new address is set up. Any queries call us on 03457 740 740."],
    ["GB", "Octopus Energy: your direct debit has been set up. The first payment of £64 will leave your account on 3 January. Any questions call us on 0808 164 1088."],
    ["GB", "Octopus Energy: your new tariff starts on 1 January. The first payment will leave your account on 3 January. Any questions call us on 0808 164 1088."],
    ["GB", "British Gas: your engineer is booked for Tuesday, whether or not you are home. Questions? Call us on 0333 202 9802."],
    ["GB", "British Gas: your engineer is booked for Tuesday. We did not book a time, so allow all day. Questions? Call us on 0333 202 9802."],
    ["US", "USPS: your delivery is scheduled for Friday (5 pounds). Any questions, call us at 1-800-275-8777."],
    ["AU", "Medicare: your new card has been posted to the address we have for you. Any questions, call us on 132 011."],
    ["AU", "Medicare: your appointment is booked. Allow 20 minutes. Any questions, call us on 132 011 and quote reference 4471."],
    ["GB", "Octopus Energy: your direct debit has been set up for 64 pounds a month. Any questions call us on 0808 164 1088."],
    ["US", "USPS: your mail hold starts Monday. Any questions, call us at 1-800-275-8777."],
    ["US", "USPS: your mail hold starts Monday. Any questions, call us at 1.800.275.8777. We are open today."],
    ["GB", "Royal Mail: your redelivery is booked for Friday. For any queries call us on 03457 740 740 before we close at 6pm."],
    ["GB", "British Gas: your engineer is booked for Tuesday. Questions? Call us on 0333 202 9802 before we close for Christmas."],
    ["GB", "British Gas: your engineer is booked for Tuesday. Questions? Call us on 0333 202 9802 before your appointment if you can't be in."],
    ["GB", "British Gas: your engineer is booked for Tuesday. Questions? Call us on 0333 202 9802 or your local office."],
    ["GB", "Octopus Energy: your direct debit has been set up. The first payment will leave your account within the next 10 days. Any questions call us on 0808 164 1088."],
    ["GB", "Octopus Energy: your direct debit is set up. The first payment of £64 will leave your account today. Any questions call us on 0808 164 1088."],
    ["GB", "Octopus Energy: your new tariff starts on 1 January. The first payment will leave your account shortly. Any questions call us on 0808 164 1088."],
    ["AU", "Medicare: your appointment is booked for Friday. If you did not request this, please ignore this message. Any questions, call us on 132 011."],
    ["AU", "Medicare: your appointment is booked for Friday. Please ignore this message if you did not request it. Any questions, call us on 132 011."],
    ["GB", "British Gas: your engineer is booked for Tuesday. You did not book a time, so allow all day. Questions? Call us on 0333 202 9802."],
    ["AU", "Medicare: your new card has been posted. Do not ask for another one. Any questions, call us on 132 011."],
    ["AU", "Medicare: your new card has been posted. You do not need to ask us for it. Any questions, call us on 132 011."],
    ["GB", "Royal Mail: your redelivery is booked. It will be delivered to a new address you gave. Any questions call us on 03457 740 740."],
    ["AU", "Australia Post: your redelivery is booked for Friday. As you asked, it will be delivered to a different address. Any questions, call us on 13 76 78."],
    ["GB", "BT: your engineer is booked. Questions? Call us on 0800 800 150 before your account closes for the move."],
    ["GB", "BT: your engineer is booked. Questions? Call us on 0800 800 150 before your account is closed at your request."],
  ])("scores nothing, and still says what to do: %s %s", (region, text) => {
    const r = sms(text, region);
    expect(r.score).toBe(0);
    expect(r.verdict).toBe("safe");
    expect(r.flags.some((f) => OFFER_ROW.test(f))).toBe(true);
  });

  // Many have a scam's version of the same sentence in the next block.
  it.each([
    // The reader chose the address.
    "As requested, it was sent to a new address.",
    "At your request it was posted to another address.",
    "It was sent to a new address, as you asked.",
    "It was sent to a different address you've given us.",
    "Your redirection means it was sent to a new address.",
    // How to read it, not who has been in.
    "You can also read it once you have logged in from the myGov app.",
    "You can see it when you're logged in from the app.",
    "Make sure you are signed in from the myGov app to see it.",
    "You can track it when signed in from the app.",
    // Nothing to do.
    "If you did not request this, no action is needed.",
    "If you didn't request this, you don't need to do anything.",
    "If you didn't request this, you do not have to take any further action.",
    "If you did not ask for it, there is nothing you need to do.",
    "If you did not ask for it, take no action.",
    "If you didn't ask for this reminder, reply STOP.",
    "If you did not sign up for this, text STOP to 0400 000 000.",
    "If you did not sign up for these texts, you can unsubscribe below.",
    "Didn't request this? Please ignore this message.",
    "Not you? No further action is required.",
    "No action is needed if you did not request this.",
    "You don't need to do anything if you didn't ask for it.",
    // Advice.
    "Never request or share a code by text.",
    "Never authorise a payment by text.",
    "Never apply for a card through a link.",
    "Never authorise this, whoever asks.",
    "Never request it, even if asked.",
    "If the clinic did not request this, your doctor did.",
    "As it was redirected, it was sent to a different address.",
    // What the reader did not choose, or missed.
    "You did not ask for paper bills, so we will email them.",
    "You did not ask for a text reminder but we send one to everyone.",
    "If you did not ask for a particular vet, you will see the duty vet.",
    "If you did not apply for a slot, one has been given to you.",
    "Didn't make it last time? Please tell us.",
    "You never need to ask us for a new one.",
    "You did not make your last payment by the due date, so we added it on.",
    "You did not make any changes this year.",
    "You did not submit your meter reading, so we estimated it.",
    "You did not request the change by post, so we took it as read.",
    "If you didn't make a booking online, your usual slot applies.",
    "If you didn't sign up for the second session, you need not attend.",
    "If you did not ask to change your slot, it stays the same.",
    "If you did not sign in, the page may look different.",
    "You will not get anything you did not ask for.",
    // It explains itself.
    "If you did not request it, your GP referred you.",
    "If you did not book a check-up this year, ring reception to arrange one.",
    "If you did not request a meal, you can tell us up to 24 hours before.",
    "If you did not sign up for roadside cover, tell us and we will add it.",
    "If you did not ask for one, it is part of routine screening.",
    "If you did not ask for it, we have replaced it because your old one is expiring.",
    "If you did not request this appointment, it was made following your referral.",
    "If you did not book this, your dentist did it at your last check-up.",
    "If you did not make this booking yourself, a family member may have made it for you.",
    "If you did not ask for it, someone at your clinic did.",
    "If you do not recognise the card, it's our new design.",
    "If you don't recognise the code on your statement, see our guide online.",
    "You never requested this? No worries, everyone moves over automatically.",
    "Didn't ask for this? No problem, it costs nothing.",
    "Didn't request your meal? Choose one on the day.",
    "If you don't recognise the sender name, it is our new print partner.",
    "A new log-in on our app is coming soon.",
  ])("scores nothing with: %s", (line) => {
    expect(sms(`Medicare: your new card has been posted. ${line} Any questions, call us on 132 011.`, "AU").score).toBe(0);
  });

  const line = (text: string) => sms(`Medicare: your new card has been posted. ${text} Any questions, call us on 132 011.`, "AU").score;

  it.each(["Once", "When", "Whenever", "After", "If", "Unless", "While", "As soon as", "Until", "Make sure"])(
    "%s you have signed in from a computer",
    (when) => {
      for (const you of ["you have ", "you've ", "you are ", "you're ", "you ", ""])
        expect(line(`${when} ${you}signed in from a computer, you can see it there.`)).toBe(0);
      expect(line("You have signed in from Leeds.")).toBe(45);
    },
  );
  it.each(["the app", "the myGov app", "the login page", "the member portal", "the site", "the website", "our page", "your phone"])(
    "you are signed in from %s",
    (where) => {
      expect(line(`Members signed in from ${where} can see it.`)).toBe(0);
      expect(line("Members signed in from Leeds can see it.")).toBe(45);
    },
  );

  it.each([
    "you asked for", "you chose", "you entered", "you gave", "you've given us", "you nominated", "you picked",
    "you provided", "you requested", "you told us", "as asked", "as requested", "as instructed", "at your request",
  ])("a different address %s", (whose) => {
    expect(line(`It was sent to a different address ${whose}.`)).toBe(0);
    expect(line("It was sent to a different address.")).toBe(45);
  });

  it.each([
    "As you've asked,", "As you have asked,", "As you requested,", "As instructed,", "As you've just moved,",
    "As you have moved,", "As you've moved,", "As you're moving,", "As you are moving,", "Now that you have recently moved,",
    "Following your change of address,", "Per your request,", "As per your instructions,", "Following your recent instruction,",
    "Because of your move,", "Because of your redirection,",
  ])("%s it was sent to a different address", (why) => {
    expect(line(`${why} it was sent to a different address.`)).toBe(0);
  });

  it.each(["you added online", "that you updated on 3 May", "you've changed it to", "you registered", "that you have registered", "of your choice", "of your choosing", "nearby"])(
    "sent to another address %s",
    (which) => {
      expect(line(`It was sent to another address ${which}.`)).toBe(0);
    },
  );

  it.each([
    "If you have not logged in from the app yet, you can download it.",
    "Once you have successfully signed in from the app, tap Cards.",
    "After you have first logged in from your phone, tap Cards.",
    "Customers who are logged in from the myGov app can track it.",
    "It can be read by anyone logged in from our website.",
  ])("%s", (how) => {
    expect(line(how)).toBe(0);
  });

  it.each([
    "please ignore this", "disregard this", "delete this", "no further action is required", "no action needed", "take no action",
    "no further steps are needed", "no other steps are required", "no response is necessary", "no reply is needed", "we take no action", "you don't need to do anything",
    "you do not have to do a thing", "there's no need to do anything", "no need to take any action", "you needn't do anything",
    "you need not reply", "you don't need to respond", "please do nothing", "you can do nothing", "you need do nothing",
    "you need to do nothing", "just do nothing", "simply do nothing", "there is nothing to do", "there is nothing more you need to do",
    "there is nothing further for you to do", "there is nothing else that you need to do", "there is nothing you have to do", "nothing further is required",
    "nothing else is needed", "nothing more is needed from you", "nothing will change",
    "nothing changes", "nothing has changed", "reply STOP", "reply STOP to opt out", "text STOP to 0400 000 000", "you can unsubscribe",
  ])("if you did not request this, %s", (what) => {
    expect(line(`If you did not request this, ${what}.`)).toBe(0);
    expect(line("If you did not request this, tell us.")).toBe(45);
  });

  // Mail programs wrap a line wherever 76 characters fall.
  it("reads a sentence over a line break", () => {
    const body = (text: string) => email(`Your direct debit is set up. ${text} Any questions, call us on 1300 000 111.`, "AU", "agl.com.au").score;
    expect(body("If you did not request this, you can\nsafely ignore this email.")).toBe(0);
    expect(body("If you did not request this, you can \r\nsafely ignore this email.")).toBe(0);
    expect(body("If you did\nnot request this, tell us.")).toBe(34);
    expect(body("If you did not request this\nTell us.")).toBe(34);
  });

  it.each(["for the move", "for your move", "at your request", "as you asked", "when you move", "once you have moved"])(
    "before an account closes %s",
    (why) => {
      const text = "British Gas: your engineer is booked for Tuesday. Questions? Call us on 0333 202 9802 before your account closes";
      expect(sms(`${text} ${why}.`, "GB").score).toBe(0);
      expect(sms(`${text}.`, "GB").score).toBeGreaterThanOrEqual(20);
    },
  );

  it("scores nothing by email from the company's own domain", () => {
    const r = email("Your direct debit has been set up with Octopus Energy for £64.00 a month. Any questions call us on 0808 164 1088.", "GB", "octopus.energy");
    expect(r.score).toBe(0);
  });
});

describe("the same courtesy does not disarm a lure", () => {
  const offer = " Any questions call us on 0808 164 1088.";

  it.each([
    // The claim is not routine.
    ["HMRC: there is a warrant in your name.", 45],
    ["HMRC: a case has been opened in your name.", 45],
    ["Octopus Energy: a new device was added to your account.", 40],
    ["Octopus Energy: disconnection is scheduled for Friday.", 40],
    ["HMRC: your home visit by bailiffs is booked.", 45],
    ["Amazon: a login from Leeds is confirmed.", 40],
    // Routine in form, with a reason to ring at once.
    ["Octopus Energy: your direct debit is set up and your compensation is ready.", 40],
    ["Octopus Energy: your direct debit is set up. A new payee was added.", 40],
    ["Amazon: your delivery is booked for your £499 iPhone.", 40],
    ["Amazon: your order delivery is booked.", 40],
    ["Octopus Energy: your new card has been posted. Didn't ask for it?", 40],
    ["Octopus Energy: your new card has been posted. If you did not request it, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If this was not you, tell us.", 40],
    ["Octopus Energy: your new card has been posted. Not you? Tell us.", 40],
    ["Octopus Energy: your new card has been posted. If this wasn't you, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you never made this request, or did not book it, tell us. You never ordered it.", 40],
    ["Octopus Energy: your engineer is booked. If you did not book this, tell us.", 40],
    ["Octopus Energy: your card has been posted. It was sent to a new address.", 40],
    ["Octopus Energy: your card has been posted. We noticed a sign-in from Leeds.", 40],
    ["Octopus Energy: your card has been posted. Someone logged in from Leeds.", 40],
    ["Octopus Energy: your card has been posted. You were signed in from Leeds.", 40],
    ["Octopus Energy: your card has been posted. Somebody has just signed in.", 40],
    ["Octopus Energy: your booking is confirmed. The money will leave your account tonight.", 40],
    ["Octopus Energy: your booking is confirmed at 899 pounds.", 40],
    ["Octopus Energy: your booking is confirmed at 1,899.50 pounds.", 40],
    ["Octopus Energy: your plan is now confirmed for 3 years at 499.99 USD.", 40],
    ["Octopus Energy: your booking is confirmed at GBP 899.", 40],
    // The same reasons, reworded.
    ["Octopus Energy: your booking is confirmed. If you don't recognise it, tell us.", 40],
    ["Octopus Energy: your booking is confirmed. Wasn't you? Tell us.", 40],
    ["Octopus Energy: your booking is confirmed. If you did not make the booking, tell us.", 40],
    ["Octopus Energy: your booking is confirmed. If you did not authorise this, tell us.", 40],
    ["Octopus Energy: your booking is confirmed. If you did not request this, do not ignore this message.", 40],
    ["Octopus Energy: your booking is confirmed. Do not delete this if you did not request it.", 40],
    ["Octopus Energy: your new card has been posted. We noticed a sign-in to your account from Leeds.", 40],
    ["Octopus Energy: your new card has been posted. Someone else has logged in.", 40],
    ["Octopus Energy: your new card has been posted. We've sent it to a new billing address.", 40],
    ["Octopus Energy: your booking is confirmed. The money will leave your Barclays account today.", 40],
    ["Octopus Energy: your booking is confirmed. The money will be taken from your account in the next 2 hours.", 40],
    ["Octopus Energy: your booking is confirmed. The payment is 899€.", 40],
    ["Octopus Energy: your booking is confirmed at 899 US dollars.", 40],
    // The scam's version of a line a genuine notice has too.
    ["Octopus Energy: your new card has been posted. It was sent to a different address you did not add.", 40],
    ["Octopus Energy: your new card has been posted. As requested, a code was made. It was sent to a new address.", 40],
    ["Octopus Energy: your new card has been posted. You have just logged in from a new phone.", 40],
    ["Octopus Energy: your new card has been posted. Your account was signed in from Leeds.", 40],
    ["Octopus Energy: your new card has been posted. Didn't request this?", 40],
    ["Octopus Energy: your new card has been posted. Never requested this?", 40],
    ["Octopus Energy: your new card has been posted. Never made this booking?", 40],
    ["Octopus Energy: your new card has been posted. Never actually applied for one?", 40],
    ["Octopus Energy: your new card has been posted. If you never made this request, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you never applied for these, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not ask for a new bank card, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not apply for any loan, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you didn't make a payment, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not set this up, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not sign up for this, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you never submitted this, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not arrange it, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not ask - tell us.", 40],
    ["Octopus Energy: your new card has been posted. Not you? Call us and ignore the letter.", 40],
    ["Octopus Energy: your new card has been posted. If this wasn't you, you can't ignore it.", 40],
    ["Octopus Energy: your new card has been posted. If this wasn't you, you cannot afford to ignore it.", 40],
    ["Octopus Energy: your new card has been posted. If you did not request this, reply STOP to block it.", 40],
    ["Octopus Energy: your new card has been posted. If you did not request this, reply STOP and we will freeze it.", 40],
    ["Octopus Energy: your new card has been posted. If you did not make this, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not make this payment yourself, it may be fraudulent.", 40],
    ["Octopus Energy: your new card has been posted. If you did not request any of this, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not ask for such a change, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not ask to change your email, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not request to close your account, get in touch.", 40],
    ["Octopus Energy: your new card has been posted. If you did not ask for your details to be changed, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not try to sign in, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you did not request a new card.", 40],
    ["Octopus Energy: your new card has been posted. If you did not make a payment today.", 40],
    ["Octopus Energy: your new card has been posted. If the letter surprised you and you did not request it, tell us.", 40],
    ["Octopus Energy: your new card has been posted. Didn't make a payment?", 40],
    ["Octopus Energy: your new card has been posted. You did not ask for a new card?", 40],
    ["Octopus Energy: your new card has been posted. You did not request this.", 40],
    ["Octopus Energy: your new card has been posted. You never ordered this card.", 40],
    ["Octopus Energy: your new card has been posted. Did not order this card.", 40],
    ["Octopus Energy: your new card has been posted. If you do not recognise the recent sign-in, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If you don't recognise the new card, tell us.", 40],
    ["Octopus Energy: your new card has been posted. If this wasn't you, do not simply ignore this.", 40],
    ["Octopus Energy: your new card has been posted. Don't just delete this if you did not request it.", 40],
    ["Octopus Energy: your new card has been posted. Didn't request it? No action has been taken.", 40],
    ["Octopus Energy: your new card has been posted. Ignore this if it was you, if it wasn't you tell us.", 40],
    ["Octopus Energy: your new card has been posted. Ignore this if it was you; if it wasn't you tell us.", 40],
    ["Octopus Energy: your new card has been posted. Ignore this if it was you - if it wasn't you tell us.", 40],
    ["Octopus Energy: your new card has been posted. Ignore this if it was you – if it wasn't you tell us.", 40],
  ])("keeps the score of: %s", (claim, score) => {
    const r = sms(claim + offer, "GB");
    expect(r.score).toBe(score);
    expect(r.flags.some((f) => CALL_ROW.test(f))).toBe(true);
  });

  const line = (text: string) => sms(`Octopus Energy: your new card has been posted. ${text}${offer}`, "GB").score;

  it.each(["this", "that", "it", "these", "those", "them", "one", "the card", "your card", "a card", "any change"])("did not request %s", (what) => {
    expect(line(`If you did not request ${what}, tell us.`)).toBe(40);
  });

  it.each([
    "request", "ask for", "order", "apply for", "arrange", "authorise", "authorize", "book", "recognise", "submit", "sign up for",
  ])("did not %s this", (verb) => {
    for (const what of ["this", "that", "it", "these", "those", "them", "one", "any of this", "any of these", "any of it", "such a card"])
      expect(line(`If you did not ${verb} ${what}, tell us.`)).toBe(40);
    for (const what of ["this card", "that card", "these cards", "those new cards", "this very new card"])
      expect(line(`If you did not ${verb} ${what} yourself, it may not be safe.`)).toBe(40);
  });

  it.each(["requested", "asked for", "ordered", "applied for", "arranged", "booked", "submitted", "signed up for"])("never %s it", (verb) => {
    expect(line(`If you never ${verb} it, tell us.`)).toBe(40);
    expect(line(`Never ${verb} it?`)).toBe(40);
    expect(line(`You never ${verb} it.`)).toBe(40);
  });

  it.each([
    "act now", "act fast", "your account may be at risk", "it may be blocked", "we will block it", "your account is compromised",
    "it may be frozen", "we will freeze it", "it may be fraudulent", "you may have been hacked", "move your money immediately",
    "it may be misused", "it is not safe", "it may not be safe", "someone may have your details", "someone else has used your name",
    "somebody could have your card", "someone is using your name", "it may be stolen", "it was unauthorised", "it was unauthorized",
    "your money is unsafe", "this is urgent", "check it urgently", "do not just ignore it", "never delete it", "you can't disregard it",
    "don't delete it", "someone might be using your name",
  ])("did not request it, %s", (what) => {
    expect(line(`If you did not request it, ${what}.`)).toBeGreaterThanOrEqual(40);
    expect(line(`If you did not request this card, ${what}.`)).toBeGreaterThanOrEqual(40);
  });
  it.each(["renewal", "auto-renewal", "autorenewal"])("did not authorise this %s", (what) => {
    expect(line(`If you did not authorise this ${what}, tell us.`)).toBe(40);
  });

  it.each(["that card", "these cards", "those cards", "this new bank card"])("never requested %s", (what) => {
    expect(line(`You never requested ${what}.`)).toBe(40);
  });

  it("did not request it, as the last words", () => {
    expect(sms("Octopus Energy: your new card has been posted. Any questions call us on 0808 164 1088. Didn't request it", "GB").score).toBe(40);
  });

  it("did not request it, wherever that is said", () => {
    const notice = "Octopus Energy: your new card has been posted.";
    for (const text of [
      `Didn't request this? ${notice}${offer}`,
      `${notice}${offer} You did not request this`,
      `${notice}${offer} If you did not request this`,
      `${notice} If you did not request a card, let us know.${offer}`,
      `${notice} If you have this letter and did not request it, tell us.${offer}`,
      `${notice} If you got this but never asked for it, tell us.${offer}`,
      `${notice} If you moved or did not ask for it, tell us.${offer}`,
    ])
      expect(sms(text, "GB").score, text).toBe(40);
  });

  it.each(["this", "that", "these", "those", "this card", "that card", "the card", "a card", "any card"])("did not make %s", (what) => {
    expect(line(`If you did not make ${what}, tell us.`)).toBe(40);
  });
  it.each(["this", "that", "it"])("did not set %s up", (what) => {
    expect(line(`If you did not set ${what} up, tell us.`)).toBe(40);
  });

  it.each(["change", "close", "move", "reset", "switch", "transfer", "update", "withdraw"])("did not ask to %s anything", (verb) => {
    for (const ask of ["did not ask", "did not request", "did not apply", "never asked", "never requested"])
      expect(line(`If you ${ask} to ${verb} anything, tell us.`)).toBe(40);
  });
  it.each(["did not sign in", "did not log in", "did not try to log in", "never signed in", "never logged in"])("%s", (what) => {
    expect(line(`If you ${what}, tell us.`)).toBe(40);
  });

  it.each(["to your account", "on your account", "from Leeds", "on 3 May", "at 09:40", "attempt", "was blocked"])("a sign-in %s", (how) => {
    for (const which of ["A sign-in", "A new login", "A recent sign-in", "Another sign-in", "A failed log-in"])
      expect(line(`${which} ${how}`)).toBe(40);
  });
  it.each(["Someone has signed in", "Someone have logged in", "Somebody signed in", "Someone else just logged in"])("%s", (who) => {
    expect(line(`${who}.`)).toBe(40);
  });

  it.each(["sent", "posted", "mailed", "delivered"])("%s to another address", (how) => {
    for (const where of ["it to a new address", "them to a different address", "to another address", "to a new postal address"])
      expect(line(`We ${how} ${where}.`)).toBe(40);
  });

  it.each(["If this was not you", "If that wasn't you", "If it isn't you", "If this is not you", "Not you?", "Wasn't you?"])("%s", (who) => {
    expect(line(`${who} tell us.`)).toBe(40);
  });

  it.each(["this", "that", "it", "the card", "the activity", "the recent log-in", "the new sign in"])("do not recognise %s", (what) => {
    expect(line(`If you do not recognise ${what}, tell us.`)).toBe(40);
  });

  it.each(["has been taken", "have you taken", "was taken", "yet", "will be taken", "may be taken", "can be taken", "could be taken"])(
    "no action %s",
    (what) => {
      expect(line(`Didn't request this? No action ${what}`)).toBe(40);
    },
  );
  it.each(["block", "dispute", "freeze", "report", "reverse", "secure"])("reply STOP to %s it", (what) => {
    expect(line(`If you did not request this, reply STOP to ${what} it.`)).toBe(40);
  });
  it.each(["do not", "don't", "never", "can't", "cannot", "you must not"])("%s ignore it", (not) => {
    expect(line(`If you did not request this, ${not} ignore it.`)).toBeGreaterThanOrEqual(40);
  });

  it.each(["a new SIM", "a withdrawal", "a new signatory", "your replacement", "any new device"])("did not authorise %s", (what) => {
    expect(line(`If you did not authorise ${what}, tell us.`)).toBe(40);
  });

  it.each(["call", "contact", "get in touch with", "phone", "reply to", "report it to", "respond to", "ring", "speak to", "tell"])(
    "did not request a card, %s somebody",
    (how) => {
      expect(line(`If you did not request a card, please ${how} our team.`)).toBe(40);
      expect(line("If you did not request a card, your usual one still works.")).toBe(0);
    },
  );

  // "Ignore it" after being told to ring is no reason not to.
  it.each(["call 0808 164 1088", "ring us", "phone us", "contact us", "tell us", "let us know"])("%s and ignore the letter", (what) => {
    expect(line(`If you did not request it, ${what} and ignore the letter.`)).toBe(40);
  });

  it.each([", ", "; ", " - ", " – "])("ignore this if it was you%swasn't you?", (stop) => {
    expect(line(`Ignore this if it was you${stop}wasn't you? Tell us.`)).toBe(40);
  });

  it.each([
    ["a hurry", "Any questions call us now on 0808 164 1088."],
    ["a purpose", "Any questions call us on 0808 164 1088 to verify your details."],
    ["a threat", "Any questions call us on 0808 164 1088 before your account closes."],
    ["a threat after a dotted number", "Any questions call us on 0808.164.1088 before your account is closed."],
    ["a threat put as a choice", "Any questions call us on 0808 164 1088 or your account closes."],
    ["a threat with a kind reason", "Any questions call us on 0808 164 1088 before your account is blocked for your safety."],
    ["a threat with a price", "Any questions call us on 0808 164 1088 before your account expires at your cost."],
    ["a card to have ready", "Any questions call us on 0808 164 1088 and have your card number ready."],
    ["a payment card to have ready", "Any questions call us on 0808 164 1088 and have your debit card number ready."],
    ["either card to have ready", "Any questions call us on 0808 164 1088 and have your credit or debit card ready."],
    ["its long number to have ready", "Any questions call us on 0808 164 1088 and have your 16 digit number ready."],
    ["a second, plain prompt", "Any questions call us on 0808 164 1088. Call back on 0808 164 1088."],
    ["no question at all", "Please call us on 0808 164 1088."],
  ])("treats %s as a demand", (_, prompt) => {
    expect(sms(`Octopus Energy: your direct debit is set up. ${prompt}`, "GB").score).toBe(40);
  });

  it("scores the number once anything else does", () => {
    const r = sms("Octopus Energy: your direct debit is set up. Manage it at https://octopus-energy-billing.top/x. Any questions call us on 0808 164 1088.", "GB");
    expect(r.verdict).toBe("likely_scam");
    expect(r.signals?.find((s) => CALL_ROW.test(s.text))?.points).toBe(20);
  });
});

// The fake-transaction callback needs a transaction, a way to disown it and a
// number. This notice has all three, but whoever disowns it is told to do
// nothing, and the number is for questions.
describe("a notice that says to ignore it if it was not you", () => {
  const CALLBACK_ROW = /^Says you paid for something/;
  const notice = (rest: string) => `Your direct debit has been set up. ${rest}`;
  const offer = "Any questions, call us on 0808 164 1088.";

  it.each([
    `If this was not you, please ignore this message. ${offer}`,
    `If this wasn't you, no action is needed. ${offer}`,
    `If you did not authorise this, please disregard this message. ${offer}`,
    `If this was not you, please ignore this message. Any questions,\ncall us on 0808 164 1088.`,
    `If this was not you, please\nignore this message. ${offer}`,
  ])("scores nothing: %s", (rest) => {
    for (const r of [sms(notice(rest), "GB"), email(notice(rest), "GB", "octopus.energy")]) {
      expect(r.score).toBe(0);
      expect(r.flags.some((f) => CALLBACK_ROW.test(f))).toBe(false);
      expect(r.flags.some((f) => OFFER_ROW.test(f))).toBe(true);
    }
  });

  it.each([
    // Another way to the phone.
    ["ring", `If this was not you, please ignore this message, or ring 0808 164 1088 to stop it. ${offer}`],
    ["phone", `If this was not you, please ignore this message, or phone us on 0808 164 1088. ${offer}`],
    ["dial", `If this was not you, please ignore this message, or dial 0808 164 1088. ${offer}`],
    ["contact", `If this was not you, please ignore this message, or contact us on 0808 164 1088. ${offer}`],
    ["call", `If this was not you, please ignore this message, or call 0808 164 1088 to stop it. ${offer}`],
    ["call, the number elsewhere", `If this was not you, please ignore this message, or call our team to stop it before the first payment goes out. ${offer}`],
    // Not a courtesy at all.
    ["no 'ignore this'", `If this was not you, tell us. ${offer}`],
    ["'do not ignore this'", `If this was not you, do not ignore this message. ${offer}`],
    ["a demand to call", "If this was not you, please ignore this message. Call us on 0808 164 1088."],
    ["a purpose", `If this was not you, please ignore this message. Any questions, call us on 0808 164 1088 to cancel it.`],
    ["a hurry", `If this was not you, please ignore this message. Any questions, call us now on 0808 164 1088.`],
  ])("still warns, with %s", (_, rest) => {
    for (const r of [sms(notice(rest), "GB"), email(notice(rest), "GB", "octopus.energy")]) {
      expect(r.score).toBe(30);
      expect(r.flags.some((f) => CALLBACK_ROW.test(f))).toBe(true);
    }
  });

  it.each([
    "A new direct debit has been set up.",
    "Your card has been charged $499.99.",
    "Your order has been placed.",
    "Payment of $220.00 processed for invoice #4471.",
  ])("still warns when the claim itself is a reason to ring: %s", (claim) => {
    const r = sms(`${claim} If this was not you, please ignore this message. ${offer}`, "GB");
    expect(r.score).toBeGreaterThanOrEqual(30);
    expect(r.flags.some((f) => CALLBACK_ROW.test(f))).toBe(true);
  });
});

describe("recall is not call", () => {
  it.each(["Do you recall us meeting at the conference?", "I recall now that you left it at mine.", "Recall this number: 4471."])(
    "%s",
    (text) => {
      expect(sms(text, "AU").score).toBe(0);
    },
  );

  it.each(["Call us on 0400 000 000.", "Please call back on 0400 000 000.", "Pleasecall us on 0400 000 000.", "Do you recall us? Call now on 0400 000 000."])(
    "still reads the prompt in: %s",
    (text) => {
      const r = sms(text, "AU");
      expect(r.score).toBe(20);
      expect(r.flags.some((f) => CALL_ROW.test(f))).toBe(true);
    },
  );
});

describe("the email discount still applies to the settled row", () => {
  // 20 on SMS, 14 by email. The exemption other settled rows get is for rows
  // that restate the rest of the evidence, and this one is a keyword.
  it("when the sender settles it, after the body pass", () => {
    const r = email("Your direct debit has been set up with Octopus Energy for £64.00 a month. Any questions call us on 0808 164 1088.", "GB", "billing-dept.top");
    expect(r.signals?.find((s) => CALL_ROW.test(s.text))?.points).toBe(14);
    expect(r.score).toBe(64);
  });

  it("when the body settles it", () => {
    const r = email("Octopus Energy: your direct debit is set up. Manage it at https://octopus-energy-billing.top/x. Any questions call us on 0808 164 1088.", "GB", "octopus.energy");
    expect(r.signals?.find((s) => CALL_ROW.test(s.text))?.points).toBe(14);
  });
});
