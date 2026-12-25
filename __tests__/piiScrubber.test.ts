// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { scrubPii, scrubUrlPii, stripReporterHeaders, findPii } from "@/lib/piiScrubber";
import { distillEmailContent } from "@/lib/emailDistiller";

describe("scrubPii", () => {
  it("redacts email addresses", () => {
    expect(scrubPii("Contact me at alice@example.com please")).toBe(
      "Contact me at [email removed] please"
    );
  });

  it("redacts email with plus-sign alias", () => {
    expect(scrubPii("user+tag@mail.co.uk")).toBe("[email removed]");
  });

  it("redacts Australian mobile numbers (spaced)", () => {
    expect(scrubPii("My number is 0412 345 678")).toBe(
      "My number is [phone removed]"
    );
  });

  it("redacts Australian mobile numbers (dashed)", () => {
    expect(scrubPii("Call 0412-345-678")).toBe("Call [phone removed]");
  });

  it("redacts Australian mobile numbers (no spacing)", () => {
    expect(scrubPii("Ring 0412345678 thanks")).toBe("Ring [phone removed] thanks");
  });

  it("redacts Australian landline numbers", () => {
    expect(scrubPii("Office: 02 9876 5432")).toBe("Office: [phone removed]");
  });

  it("redacts international phone numbers", () => {
    expect(scrubPii("Call +44 1234 567 890")).toBe("Call [phone removed]");
  });

  it("redacts IPv4 addresses", () => {
    expect(scrubPii("Server at 192.168.1.1 is down")).toBe(
      "Server at [IP removed] is down"
    );
  });

  it("redacts Australian TFN (space-separated 3-3-3)", () => {
    expect(scrubPii("My TFN is 123 456 789")).toBe("My TFN is [TFN removed]");
  });

  it("redacts BSB (xxx-xxx)", () => {
    expect(scrubPii("BSB 062-123")).toBe("BSB [BSB removed]");
  });

  it("redacts credit card numbers (space-separated groups)", () => {
    expect(scrubPii("Card: 4532 1234 5678 9012")).toBe("Card: [card removed]");
  });

  it("redacts credit card numbers (dash-separated groups)", () => {
    expect(scrubPii("Card: 4532-1234-5678-9012")).toBe("Card: [card removed]");
  });

  it("redacts multiple PII types in a single string", () => {
    const input = "Email alice@example.com, phone 0412 345 678, IP 10.0.0.1";
    const result = scrubPii(input);
    expect(result).toContain("[email removed]");
    expect(result).toContain("[phone removed]");
    expect(result).toContain("[IP removed]");
    expect(result).not.toContain("alice@example.com");
    expect(result).not.toContain("0412 345 678");
    expect(result).not.toContain("10.0.0.1");
  });

  it("leaves text with no PII unchanged", () => {
    const clean = "This message contains no personal information.";
    expect(scrubPii(clean)).toBe(clean);
  });

  it("does not modify empty string", () => {
    expect(scrubPii("")).toBe("");
  });

  // ── Email header content scenarios (as submitted by the report API) ──────────

  it("scrubs the reporter's email address embedded in raw headers", () => {
    const headers = [
      "Delivered-To: victim@gmail.com",
      "From: myGov <noreply@au-taxrefund.click>",
      "Subject: Your account is locked",
    ].join("\n");
    // The Delivered-To header is stripped at the route layer; scrubPii catches
    // any address that slips through (e.g. in X-Received or the body).
    const result = scrubPii(headers);
    expect(result).not.toContain("victim@gmail.com");
    expect(result).toContain("[email removed]");
    // Scammer address also redacted — that's expected at this layer; the route
    // stores scamEmail separately and doesn't need it preserved in content.
    expect(result).not.toContain("noreply@au-taxrefund.click");
  });

  it("scrubs an origin IP from Authentication-Results / Received-SPF headers", () => {
    const header = "Received-SPF: fail (domain of evil.tk) client-ip=203.0.113.42";
    const result = scrubPii(header);
    expect(result).not.toContain("203.0.113.42");
    expect(result).toContain("[IP removed]");
  });

  it("scrubs a full IPv6 address", () => {
    const result = scrubPii("relay 2001:0db8:85a3:0000:0000:8a2e:0370:7334 seen");
    expect(result).not.toContain("2001:0db8:85a3:0000:0000:8a2e:0370:7334");
    expect(result).toContain("[IP removed]");
  });

  it("scrubs a compressed IPv6 address whole (no remnant)", () => {
    // The full-then-compressed form must be consumed entirely, leaving no "::1".
    expect(scrubPii("from 2002:a05:6512:31c3::1 by mx")).toBe("from [IP removed] by mx");
  });

  it("scrubs a short compressed IPv6 (link-local fe80::)", () => {
    expect(scrubPii("relay fe80::1234:5678 hop")).toBe("relay [IP removed] hop");
  });

  it("scrubs a trailing-compressed IPv6 (2001:db8::)", () => {
    const result = scrubPii("via 2001:db8:: now");
    expect(result).not.toContain("2001:db8");
    expect(result).toContain("[IP removed]");
  });

  it("scrubs a bracketed IPv6 whole, leaving no digit remnant", () => {
    // Regression: must not leave a stray "1]" — the whole address goes.
    expect(scrubPii("from [2001:db8::1]:25 by mx")).toBe("from [[IP removed]]:25 by mx");
  });

  it("does not mistake an HH:MM:SS timestamp for an IPv6 address", () => {
    const line = "Date: Tue, 21 Jun 2026 01:00:00 -0700";
    expect(scrubPii(line)).toBe(line);
    expect(scrubPii("sent at 12:30:45")).toBe("sent at 12:30:45");
  });

  it("does not mistake a short-decimal sequence for an IPv6 address", () => {
    // Regression: "1:2:3:4" (4 one-digit groups) is not an address.
    expect(scrubPii("grid 1:2:3:4 cols")).toBe("grid 1:2:3:4 cols");
    expect(scrubPii("ratio 16:9 screen")).toBe("ratio 16:9 screen");
  });

  it("scrubs the IPv6 in a Received header", () => {
    const result = scrubPii("Received: by 2002:a05:6512:31c3 with SMTP id x");
    expect(result).not.toContain("2002:a05:6512:31c3");
    expect(result).toContain("[IP removed]");
  });

  it("leaves an ordinary hex word untouched", () => {
    // A single hex group with no colon must not be mistaken for an IPv6 address.
    expect(scrubPii("order deadbeef confirmed")).toBe("order deadbeef confirmed");
  });

  it("redacts an AU mobile written in fullwidth Unicode digits", () => {
    // ０-９ are fullwidth 0-9 — visually a phone number, invisible to \d.
    expect(scrubPii("Call ０４１２ ３４５ ６７８ now")).toBe(
      "Call [phone removed] now"
    );
  });

  it("redacts an AU mobile with zero-width characters spliced between digits", () => {
    expect(scrubPii("Ring 0412​345​678 thanks")).toBe("Ring [phone removed] thanks");
  });
});

describe("scrubPii — ways the same number is written", () => {
  it.each([
    "0412.345.678",
    "0412 34 56 78",
    "(02) 9876 5432",
    "+61 (0)412 345 678",
    "+61412345678",
    "0061 412 345 678",
    "61412345678",
    "1300 123 456",
    "1800 123 456",
    "(555) 123-4567",
    "555-123-4567",
    "1-555-123-4567",
    "07700 900123",
    "07700900123",
    "020 7946 0958",
    "0161 496 0000",
    "085 123 4567",
    "01 234 5678",
    "021 123 4567",
  ])("redacts the phone number %s whole", (number) => {
    expect(scrubPii(`Call ${number} today`)).toBe("Call [phone removed] today");
  });

  it.each([
    ["4111111111111111", "[card removed]"],
    ["3782 822463 10005", "[card removed]"],
    ["378282246310005", "[card removed]"],
    ["123456782", "[TFN removed]"],
    ["123-45-6789", "[SSN removed]"],
    ["123 45 6789", "[SSN removed]"],
    ["AB 12 34 56 C", "[NI number removed]"],
    ["AB123456C", "[NI number removed]"],
    ["josé@example.com", "[email removed]"],
    ["victim%40gmail.com", "[email removed]"],
  ])("redacts %s", (value, label) => {
    expect(scrubPii(`Mine is ${value} thanks`)).toBe(`Mine is ${label} thanks`);
  });

  it("redacts an unbroken SSN when the text names it", () => {
    expect(scrubPii("My SSN is 123456789")).toBe("My SSN is [SSN removed]");
    expect(scrubPii("Social Security Number: 123456789")).toBe("Social Security Number: [SSN removed]");
  });

  it.each([
    "Your appointment is 01-02-2026 12:30",
    "Due 09.12.2026 10:15",
    "Sent 2026-12-22 08:00",
    "Order 1234567890123456", // sixteen digits that fail the card checksum
    "Reference 123456789", // nine digits that fail the TFN checksum
    "Lifeline is 13 11 14 and emergencies are 000",
    "Pay $1,300.50 for 123 items",
  ])("leaves %s alone", (text) => {
    expect(scrubPii(text)).toBe(text);
  });
});

describe("scrubUrlPii — chat links", () => {
  it("still redacts a number the link carries as message text", () => {
    expect(scrubUrlPii("https://wa.me/61412345678?text=call+0498765432")).toBe(
      "https://wa.me/61412345678?text=call[phone removed]",
    );
  });

  it("does not keep a number on a host that only looks like a chat link", () => {
    expect(scrubUrlPii("https://wa.me.evil.example/61412345678")).not.toMatch(/61412345678/);
  });
});

describe("scrubPii — the forms people and links write them in", () => {
  it.each([
    // Text-direction marks, as copied from a phone's contacts
    ["\u202A0412 345 678\u202C", "[phone removed]"],
    ["0412\u200E345\u200E678", "[phone removed]"],
    ["0\uFE0F\u20E34\uFE0F\u20E31\uFE0F\u20E32\uFE0F\u20E3 345 678", "[phone removed]"],
    // Other dashes, wider gaps, other digits
    ["0412\u2011345\u2011678", "[phone removed]"],
    ["0412 \u2013 345 \u2013 678", "[phone removed]"],
    ["0412  345  678", "[phone removed]"],
    ["+61  412  345  678", "[phone removed]"],
    ["\u0660\u0664\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668", "[phone removed]"],
    ["(555)  123 - 4567", "[phone removed]"],
    ["1300  123  456", "[phone removed]"],
    // Joined to the word in front
    ["Ph0412345678", "Ph[phone removed]"],
    ["call0412 345 678", "call[phone removed]"],
    ["user_0412345678_x", "user_[phone removed]_x"],
    ["cc4111111111111111", "cc[card removed]"],
    ["card_4111111111111111", "card_[card removed]"],
    ["cc4111 1111 1111 1111", "cc[card removed]"],
    ["4111%20%201111%20%201111%20%201111", "[card removed]"],
    // A digit that takes two UTF-16 units must not shift what follows it
    ["\u{1E950} 0412 345 678.", "\u{1E950} [phone removed]."],
    ["4111.1111.1111.1111", "[card removed]"],
    ["4111\u20131111\u20131111\u20131111", "[card removed]"],
    ["3782  822463  10005", "[card removed]"],
    // Written so a machine won't read it
    ["sam(at)example.com", "[email removed]"],
    ["mail sam.lee [at] example [dot] co [dot] uk now", "mail [email removed] now"],
    ["sam[@]example[.]com", "[email removed]"],
    ["sam[.]lee[@]example[.]com", "[email removed]"],
    ["sam [dot] lee [at] example [dot] com", "[email removed]"],
    ["Mail sam (at) example.com.", "Mail [email removed]."],
    ["+61 412 \u2013 345 \u2013 678", "[phone removed]"],
    ["sam@example\u3002com", "[email removed]"],
    // Bank and government numbers
    ["GB29 NWBK 6016 1331 9268 19 thanks", "[bank account removed] thanks"],
    ["de89370400440532013000", "[bank account removed]"],
    ["12-34-56 12345678", "[bank account removed]"],
    ["BSB 062-000 account no. 1234 5678", "BSB [bank account removed]"],
    ["Medicare 2123 45670 1", "Medicare [Medicare number removed]"],
    ["123  456  782", "[TFN removed]"],
    ["Sort code: 12-34-56 - Account number: 12345678", "Sort code: 12-34-56 - Account number: [account number removed]"],
    ["Sort code 12-34-56, Account No.: 12345678", "Sort code [bank account removed]"],
    ["Sort code is 12-34-56 and account number is 12345678", "Sort code is 12-34-56 and account number is [account number removed]"],
    ["BSB: 062-000\nAccount name: Kim\nAcc. No. 1234 5678", "BSB: [BSB removed]\nAccount name: Kim\nAcc. No. [account number removed]"],
    ["BSB 062 000 a/c 123456789", "BSB [bank account removed]"],
    ["Acct: 123-456-7", "Acct: [account number removed]"],
    ["Sort code 123456 account 12345678", "Sort code [bank account removed]"],
    ["BSB: 123456, 123456789", "BSB: [bank account removed]"],
    // A sort code that could be a date needs naming, or an account after it.
    ["Sort code: 12-05-26 00012345", "Sort code: [bank account removed]"],
    ["Sortcode: 12-05-26 00012345", "Sortcode: [bank account removed]"],
    ["Sort code is 12-05-26 00012345", "Sort code is [bank account removed]"],
    ["*Sort code:* 12-05-26 00012345", "*Sort code:* [bank account removed]"],
    ["Sort code\n12-05-26 00012345", "Sort code\n[bank account removed]"],
    ["Sort code - 12-05-26 00012345", "Sort code - [bank account removed]"],
    ["Sortcode 123456 12345678", "Sortcode [bank account removed]"],
    // A currency after a number that is named as an account's
    ["Account number: 12345678 GBP", "Account number: [account number removed] GBP"],
    ["Account num 12345678", "Account num [account number removed]"],
    ["Acct # 12345678", "Acct # [account number removed]"],
    ["Account: 12345678 25000 USD", "Account: [account number removed] 25000 USD"],
    ["Account: 12345678 - 500 GBP due", "Account: [account number removed] - 500 GBP due"],
    ["My account number is 12345678 AUD account", "My account number is [account number removed] AUD account"],
    ["12-05-26 account 00012345", "[bank account removed]"],
    ["31-04-23 12345678", "[bank account removed]"],
    ["32-12-26 12345678", "[bank account removed]"],
    ["13-13-26 12345678", "[bank account removed]"],
    ["Call 0400 - 500 - 600", "Call [phone removed]"],
    ["Call 555 - 120 - 4560", "Call [phone removed]"],
    ["Call 550 - 123 - 4560", "Call [phone removed]"],
    ["Call 550 - 120 - 4567", "Call [phone removed]"],
    ["078.05.1120", "[SSN removed]"],
    ["ab123456c", "[NI number removed]"],
  ])("redacts %j", (text, expected) => {
    expect(scrubPii(text)).toBe(expected);
  });

  it.each([
    "2026-12-24 14:05",
    "Seen 24-12-26 at 10:30:00",
    "Order 123456789012",
    "Ref AB0412345678",
    "Commit 3f0412345678ab",
    "Commit 0123456789abcdef",
    "Serial 4111111111111111abc",
    "Costs $150\u2013400 AUD",
    "\u26A0\uFE0F Be careful",
    "Total $1,234,567.89",
    "Meet us (at) noon",
    "Look at [example] today",
    "GB29 NWBK 6016 1331 9268 18",
    "GB is 29 years old",
    "https://evil.tk/verify-account-now-please",
    "VerifyYourAccountToday",
    "Your code is 482913",
    "It costs \u20131200\u2013 or so",
    // Figures set apart from each other, rather than one number
    "Received 24.03.2026 - 1430",
    "Received 24-03-2026  1430",
    "Open 0900 - 1200 - 1300 - 1700",
    "2023 - 2024 - 2025 - 2026",
    "4111  1111  1111  1112 parts",
    "3782  822463  10006 parts",
    "101  200  300 units",
    "Salary 120 000 / 150 000 per year",
    "24 12 26 120 000",
    "I closed my account 2026-12-24",
    "We paid into your account 250000 today",
    "My account number no longer works",
    "Your account: 5 messages",
    // What an account holds, or a date
    "Your account: 250000 points expire today",
    "Your account: 2500000 points expire today",
    "Account: 1000000 NGN credited",
    "Account: 250 000 points",
    "Account: 1 250 000 points",
    "Account: 1000000NGN credited",
    "Account: 250000.00 credited",
    "Account: 250000,00 credited",
    "Account: 2026-12-24",
    "Txn 12-05-26 00012345 declined",
    "Txn 12-31-26 00012345 declined",
    "Draw 24-12-26, 25000000 jackpot",
    "Draw date: 24-12-26\n12345678",
    "By 31-12-26 1800 1234",
    // A choice of amounts
    "Deposit plans 200 - 500 - 1000 USDT",
    "Earn 250 - 500 - 1000 daily",
    // A sentence and a link
    "Look (at) www.fake-bank.example",
    "Look (at) fake-bank.example/login now",
    "https://evil.example/parcel/ab123456c",
    "Open ab123456c.pdf",
  ])("leaves %j alone", (text) => {
    expect(scrubPii(text)).toBe(text);
  });

  it.each([
    "points", "pts", "coins", "credits", "miles", "rewards", "tokens", "dollars", "euros", "pounds", "naira", "rand", "rupees",
    "USD", "USDT", "AUD", "NZD", "CAD", "GBP", "EUR", "SGD", "NGN", "ZAR", "INR", "BTC", "ETH",
  ])("leaves an account's %s alone", (unit) => {
    expect(scrubPii(`Account: 250000 ${unit} credited`)).toBe(`Account: 250000 ${unit} credited`);
  });

  // One example per country, from each one's own published format.
  it.each([
    "AE070331234567890123456", "AT611904300234573201", "BE68539007547034", "BG80BNBG96611020345678",
    "BR1800360305000010009795493C1", "CH9300762011623852957", "CY17002001280000001200527600",
    "CZ6508000000192000145399", "DE89370400440532013000", "DK5000400440116243", "EE382200221020145685",
    "ES9121000418450200051332", "FI2112345600000785", "FR1420041010050500013M02606",
    "GB29NWBK60161331926819", "GR1601101250000000012300695", "HR1210010051863000160",
    "HU42117730161111101800000000", "IE29AIBK93115212345678", "IL620108000000099999999",
    "IS140159260076545510730339", "IT60X0542811101000000123456", "LI21088100002324013AA",
    "LT121000011101001000", "LU280019400644750000", "LV80BANK0000435195001", "MC5811222000010123456789030",
    "MT84MALT011000012345MTLCAST001S", "NL91ABNA0417164300", "NO9386011117947", "PL61109010140000071219812874",
    "PT50000201231234567890154", "RO49AAAA1B31007593840000", "SA0380000000608010167519", "SE4550000000058398257466",
    "SI56263300012039086", "SK3112000000198742637541", "TR330006100519786457841326",
  ])("redacts the IBAN %s, spaced or not", (iban) => {
    expect(scrubPii(`${iban} thanks`)).toBe("[bank account removed] thanks");
    expect(scrubPii(`${iban.replace(/(.{4})(?=.)/g, "$1 ")} thanks`)).toBe("[bank account removed] thanks");
  });

  it("keeps the rest of the text as it was written", () => {
    expect(scrubPii("Pay now \u2014 \u0663 days left\u3002Call 0412 345 678")).toBe(
      "Pay now \u2014 \u0663 days left\u3002Call [phone removed]",
    );
  });

  it("changes nothing the second time", () => {
    const once = scrubPii("To: Sam Example <sam@example.com>\nPh0412345678, 12-34-56 12345678");
    expect(scrubPii(once)).toBe(once);
  });
});

describe("scrubPii — who an email was sent to", () => {
  it.each([
    ["To: Sam Example <sam@example.com>", "To: [recipient removed]"],
    ["Cc: \"Example, Kim\" <kim@example.com>, Lee <lee@example.com>", "Cc: [recipient removed]"],
    ["From: ATO <x>\nTo: Sam Example\nSubject: Refund", "From: ATO <x>\nTo: [recipient removed]\nSubject: Refund"],
    ["> Sent: Monday\n> To: Sam Example\n> Hi", "> Sent: Monday\n> To: [recipient removed]\n> Hi"],
    ["*From:* ATO\n*To:* Sam Example\n*Subject:* Refund", "*From:* ATO\n*To:* [recipient removed]\n*Subject:* Refund"],
    ["*To:* Sam Example <sam@example.com>", "*To:* [recipient removed]"],
    ["From: ATO\n\nSent: Monday\n\n\nTo: Sam Example\n\nHi", "From: ATO\n\nSent: Monday\n\n\nTo: [recipient removed]\n\nHi"],
    ["From: ATO\n\nTo: Sam Example\n\nSubject: Refund", "From: ATO\n\nTo: [recipient removed]\n\nSubject: Refund"],
    ["To: Sam Example <sam@example.com>,\nKim Example <kim@example.com>\nHi", "To: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: Sam Example;\n Kim Example\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: Sam Example,\nSubject: Refund", "Sent: Monday\nTo: [recipient removed]\nSubject: Refund"],
    ["To: Sam Example <\nsam@example.com>\nHi", "To: [recipient removed]\nHi"],
    // Over several lines, and broken inside a name
    ["To: Sam <sam@example.com>, Kim\nExample <kim@example.com>\nHi", "To: [recipient removed]\nHi"],
    ["To: Sam <sam@example.com>, Kim\nExample <[email removed]>\nHi", "To: [recipient removed]\nHi"],
    ["To: \"Example, Sam\" <sam@example.com>, \"Example,\n Kim\" <kim@example.com>\nHi", "To: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: sam@example.com,\nkim99@example.com,\n[email removed]\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: Sam Example,\nA/Prof Kim O'Brien-Example, J. Example,\nMaria del Carmen Example\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: Sam Example <\nsam@example.com>, Kim <\nkim@example.com>\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: Sam [mailto:sam@example.com],\nKim [mailto:kim@example.com]\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: sam@example.com,\nReply-To:refund@evil.tk", "Sent: Monday\nTo: [recipient removed]\nReply-To:[email removed]"],
    ["Sent: Monday\nTo: Sam <sam@example.com>,\n Kim I. Example <kim@example.com>, Lee <lee@example.com>,\n Pat <pat@example.com>\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: Sam <sam@example.com>\nKim Example <kim@example.com>\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: Sam;\n Kim van der Example de la Cruz Santos;\n I. Example, Lee Example\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: \u9673\u5927\u6587;\n \u674E\u5C0F\u660E\nHi", "Sent: Monday\nTo: [recipient removed]\nHi"],
    ["SENT: MONDAY\nTO: SAM EXAMPLE;\n KIM EXAMPLE\nCC: LEE EXAMPLE\nHI", "SENT: MONDAY\nTO: [recipient removed]\nCC: [recipient removed]\nHI"],
    ["Sent: Monday\nTo: Sam Example; Kim Example;\n Lee Example\nCc: Jo Example; Pat Example\nHi", "Sent: Monday\nTo: [recipient removed]\nCc: [recipient removed]\nHi"],
    ["Sent: Monday\nTo: Sam Example;\n Kim Example;\n Lee Example\nCc: Jo Example;\n Pat Example\nHi", "Sent: Monday\nTo: [recipient removed]\nCc: [recipient removed]\nHi"],
    // A letter that opens like one
    ["Date: Tuesday\nTo: Valued Customer,\nFinal warning,\nBuy Apple gift cards", "Date: Tuesday\nTo: [recipient removed]\nFinal warning,\nBuy Apple gift cards"],
    ["Date: Tuesday\nTo: Dear Friend,\nGreetings in Christ,\nx", "Date: Tuesday\nTo: [recipient removed]\nGreetings in Christ,\nx"],
    ["Date: Tuesday\nTo: sam@example.com\nApple Support <help@evil.example>\nx", "Date: Tuesday\nTo: [recipient removed]\nApple Support <[email removed]>\nx"],
    ["Date: Tuesday\nTo: Customer\nContact Barrister Example <help@evil.example>\nx", "Date: Tuesday\nTo: [recipient removed]\nContact Barrister Example <[email removed]>\nx"],
    ["Date: Tuesday\nTo: Dear Friend,\nStatus: blocked,\nreply to x", "Date: Tuesday\nTo: [recipient removed]\nStatus: blocked,\nreply to x"],
    ["Date: Tuesday\nTo: Dear Friend,\nI know this will come as a surprise,\nreply to x", "Date: Tuesday\nTo: [recipient removed]\nI know this will come as a surprise,\nreply to x"],
    ["Date: Tuesday\nTo: Dear Friend,\nyou have won $4,000,000,\nreply to x", "Date: Tuesday\nTo: [recipient removed]\nyou have won $4,000,000,\nreply to x"],
    ["Date: Tuesday\nTo: Dear Friend,\nwon $4000000,\nreply to x", "Date: Tuesday\nTo: [recipient removed]\nwon $4000000,\nreply to x"],
    ["Date: Tuesday\nTo: Dear Friend,\nvisit evil.example,\nreply to x", "Date: Tuesday\nTo: [recipient removed]\nvisit evil.example,\nreply to x"],
    ["Date: Tuesday\nTo: Dear Friend,\nvisit evil.example/pay,\nreply to x", "Date: Tuesday\nTo: [recipient removed]\nvisit evil.example/pay,\nreply to x"],
    ["Date: Tuesday\nTo: Dear Friend,\nApex Bank Lagos holds money owed to Dear Friend,\nreply to x", "Date: Tuesday\nTo: [recipient removed]\nApex Bank Lagos holds money owed to Dear Friend,\nreply to x"],
    ["ATO Refunds <[email removed]>\nTo: Sam Example", "ATO Refunds <[email removed]>\nTo: Sam Example"],
    ["ATO Refunds <refund@evil.tk>\nTo: Sam Example", "ATO Refunds <[email removed]>\nTo: [recipient removed]"],
    ["De : ATO\nEnvoyé : mardi 21 juin 2026\nÀ : Sam Example\nObjet : Avis", "De : ATO\nEnvoyé : mardi 21 juin 2026\nÀ : [recipient removed]\nObjet : Avis"],
    ["Gesendet: Dienstag\nAn: Sam Example\nBetreff: Zahlung", "Gesendet: Dienstag\nAn: [recipient removed]\nBetreff: Zahlung"],
    ["Enviado: martes\nPara: Sam Example\nAsunto: Pago", "Enviado: martes\nPara: [recipient removed]\nAsunto: Pago"],
    ["Inviato: martedì\nA: Sam Example\nOggetto: Avviso", "Inviato: martedì\nA: [recipient removed]\nOggetto: Avviso"],
    ["Verzonden: dinsdag\nAan: Sam Example\nOnderwerp: Betaling", "Verzonden: dinsdag\nAan: [recipient removed]\nOnderwerp: Betaling"],
  ])("removes the name in %j", (text, expected) => {
    expect(scrubPii(text)).toBe(expected);
  });

  // Whatever a mail program shows as the name
  it.each([
    "Kim Example (Dept for Education)", "Kim Example (Unit 4)", "Kim Example - L3", "Kim @ Acme", "J.de Example",
    "Our Lady School", "kim", "The Example Family", "Contact Centre", "Pay Example",
  ])('takes "%s" for one of the people it was sent to', (name) => {
    expect(scrubPii(`Sent: Monday\nTo: Sam <sam@example.com>,\n ${name} <kim@example.com>\nHi`)).toBe(
      "Sent: Monday\nTo: [recipient removed]\nHi",
    );
  });

  it.each([
    "al", "and", "bin", "binti", "da", "de", "del", "della", "den", "der", "des", "di", "do", "dos", "du", "el", "ibn", "la", "le",
    "of", "ter", "van", "von", "y", "zu", "&",
  ])('takes "Kim %s Example" for a name', (particle) => {
    expect(scrubPii(`Sent: Monday\nTo: Sam;\n Kim ${particle} Example\nHi`)).toBe("Sent: Monday\nTo: [recipient removed]\nHi");
  });

  // Words of a letter, inside an address
  it.each(["kim@me.com", "kim@act.gov.au", "kim@email.com", "kim@pay.example", "kim@example.me", "kim.act@example.com", "act_now@example.com"])(
    'takes "%s" for an address',
    (address) => {
      expect(scrubPii(`Sent: Monday\nTo: Sam;\n Kim <${address}>,\n Lee <lee@example.com>\nHi`)).toBe(
        "Sent: Monday\nTo: [recipient removed]\nHi",
      );
    },
  );

  it.each([
    "van den Berg, Klaas; Els Bakker", "de Souza, Maria", "d'Angelo Marco", "Kim Lee - External; Jo Bloggs", "Kim Lee [C]",
    "Example, Kim | Acme", "Kim Example (she/her)", "Jan van 't Example",
  ])('takes "%s" for names', (names) => {
    expect(scrubPii(`Sent: Monday\nTo: Sam;\n${names}\nHi`)).toBe("Sent: Monday\nTo: [recipient removed]\nHi");
  });

  it("takes a surname that starts like a letter's word for a name", () => {
    expect(scrubPii("Sent: Monday\nTo: Sam;\n Kim Callan, Lee Payne, Jo Acton\nHi")).toBe("Sent: Monday\nTo: [recipient removed]\nHi");
  });

  it.each([
    "You", "Your", "We", "My", "Me", "Please", "Dear", "Contact", "Reply", "Send", "Write", "Email", "Call", "Click", "Pay",
    "Verify", "Act", "Final", "Urgent", "Notice", "Immediately", "Greetings", "Account", "Attention", "Beneficiary", "Kindly",
    "Suspended",
  ])('takes a line with "%s" for part of a letter', (word) => {
    const letter = `${word} Barrister Example <help@evil.example>,\nreply to x`;
    expect(scrubPii(`Date: Tuesday\nTo: Dear Friend,\n${letter}`)).toBe(
      `Date: Tuesday\nTo: [recipient removed]\n${letter.replace("help@evil.example", "[email removed]")}`,
    );
  });

  // After an address and a comma, only a line that has an address too is excused
  it("keeps a letter that starts right after an address and a comma", () => {
    expect(scrubPii("Date: Tuesday\nTo: Sam <sam@example.com>,\nFINAL NOTICE,\nPay Today")).toBe(
      "Date: Tuesday\nTo: [recipient removed]\nFINAL NOTICE,\nPay Today",
    );
  });

  it("covers text whose address is already redacted", () => {
    expect(scrubPii("To: Sam Example <[email removed]>")).toBe("To: [recipient removed]");
    expect(scrubPii("To: Sam <[email removed]>,\nPay Example <[email removed]>")).toBe("To: [recipient removed]");
  });

  it.each([
    "To: claim your prize, reply YES",
    "Reply to: claims team",
    "From: ATO Refunds <x>",
    "Q: Is this real?\nA: No, delete it",
    "You owe $50\nTo: pay, reply YES",
    "On Friday the ATO wrote: pay now",
    "On 21 June 2026 the ATO wrote: pay now",
    "At 01:00 the ATO wrote: pay now",
    "On 1 June 2026 at 09:00, Australia Post wrote: pay now",
    "On 1 June 2026 at 09:00, the pop-up wrote:\nPay now",
    "On 1 June 2026, Australia Post wrote:\nPay now",
    "On Mon, 1 Jun 2026, Australia Post wrote: pay now",
    "To: claim your prize <click here> now",
    "From: Alerts\nTo: pay, visit https://evil.example",
    "From: DHL\nTo: reschedule delivery pay $2.99 at dhl-fee.example/pay",
    "From: DHL\nTo: reschedule delivery go to www.dhl-fee.example",
    "From: DHL\nTo: reschedule [scam link removed]",
    "From: DHL\n\nTo: reschedule, pay at dhl-fee.example/pay\n\nSubject: Parcel",
    "From: DHL\n\nSubject: Parcel\n\nTo: reschedule, pay at dhl-fee.example/pay",
    "Subject: Refund\n\nA: fee of $50 applies",
    "Subject: Refund\nDate: Tuesday\n\nTo: claim your prize, reply YES",
  ])("leaves %j alone", (text) => {
    expect(scrubPii(text)).toBe(text);
  });

  // A scammer's reply quotes the reporter's own message, under their name.
  it.each([
    ["On Tue, 21 Jun 2026 at 01:00, Sam Example <sam@example.com> wrote:", "On Tue, 21 Jun 2026 at 01:00, [name removed] <[email removed]> wrote:"],
    ["On Tue, Jun 21, 2026 at 1:00 AM Sam Example <sam@example.com> wrote:", "On Tue, Jun 21, 2026 at 1:00 AM [name removed] <[email removed]> wrote:"],
    ["> On 21 Jun 2026, at 1:00 am, Sam Example <sam@example.com> wrote:", "> On 21 Jun 2026, at 1:00 am, [name removed] <[email removed]> wrote:"],
    ["On Tuesday, June 21, 2026 at 01:00:09 AM GMT+10, Example, Sam wrote:", "On Tuesday, June 21, 2026 at 01:00:09 AM GMT+10, [name removed] wrote:"],
    ["On 21/06/2026 01:00, Sam Example wrote:", "On 21/06/2026 01:00, [name removed] wrote:"],
    ["On Tue, Jun 21, 2026 at 01:00:09AM +1000, Sam Example wrote:", "On Tue, Jun 21, 2026 at 01:00:09AM +1000, [name removed] wrote:"],
    ["On Tue, 21 Jun 2026 at 01:00, Sam Example <\nsam@example.com>\nwrote:", "On Tue, 21 Jun 2026 at 01:00, [name removed] <\n[email removed]>\nwrote:"],
    ["On Tue, Jun 21, 2026 at 1:00 AM Sam Alexander Example-Longname\n> <sam@example.com> wrote:", "On Tue, Jun 21, 2026 at 1:00 AM [name removed] <[email removed]> wrote:"],
    ["On Tue, 21 Jun 2026 at 01:00, Sam\nExample <sam@example.com> wrote:", "On Tue, 21 Jun 2026 at 01:00, [name removed] <[email removed]> wrote:"],
    ["On Tue, 21 Jun 2026 at 01:00, sam <sam@example.com> wrote:", "On Tue, 21 Jun 2026 at 01:00, [name removed] <[email removed]> wrote:"],
    ["Le mar. 21 juin 2026 à 01:00, Sam Example <sam@example.com> a écrit :", "Le mar. 21 juin 2026 à 01:00, [name removed] <[email removed]> a écrit :"],
    ["---- On Tue, 21 Jun 2026 01:00:00 +1000 Sam Example <sam@example.com> wrote ----", "---- On Tue, 21 Jun 2026 01:00:00 [name removed] <[email removed]> wrote ----"],
    ["---- On Tue, 21 Jun 2026 01:00:00 +1000 Sam Example wrote ---", "---- On Tue, 21 Jun 2026 01:00:00 +1000 [name removed] wrote ---"],
    ["On Tue, 21 Jun 2026, Sam Example <sam@example.com> wrote:", "On Tue, 21 Jun 2026, [name removed] <[email removed]> wrote:"],
    ["On Tue, 21 Jun 2026, Sam Example wrote:", "On Tue, 21 Jun 2026, [name removed] wrote:"],
    ["On Tue, 21 Jun 2026, 01:00 Sam Example, <sam@example.com> wrote:", "On Tue, 21 Jun 2026, 01:00 [name removed] <[email removed]> wrote:"],
    ["On Tue, 21 Jun 2026, at 01:00, Sam Example <sam@example.com> wrote:", "On Tue, 21 Jun 2026, at 01:00, [name removed] <[email removed]> wrote:"],
  ])("removes the name in %j", (text, expected) => {
    expect(scrubPii(text)).toBe(expected);
  });

  it("holds for an email report", () => {
    const raw = "From: ATO <refund@evil.tk>\nTo: Sam Example <sam@example.com>\nSubject: Refund\n\nPay now";
    expect(scrubPii(distillEmailContent(raw))).not.toMatch(/Sam|example\.com/);
  });
});

describe("scrubPii — numbers side by side", () => {
  // The international rule takes up to 15 digits, so it can run into whatever
  // follows. Nothing of the second number may be left behind.
  it.each([
    "+61 412 345 678 0498 765 432",
    "+61 412 345 678\n0498 765 432",
    "+61412345678 0498765432",
    "+61 412 345 678 123 456 782",
    "+61 412 345 678 192.168.10.25",
    "+1 555 123 4567 555 987 6543",
    "0412 345 678 0498 765 432",
    "in 2026 5555 5555 5555 4444",
    "415-555-0132  0412 345 678",
    "0123 - 0412 345 678",
    "415-555-0132 - 020 7946 0958",
    "0412 345 678 - 0498 765 432",
  ])("leaves no digit of %j", (text) => {
    expect(scrubPii(text)).not.toMatch(/\d/);
  });

  // Another figure close in front must not be taken for the number's first group.
  it.each([
    ["Order 2024\n\n4111 1111 1111 1111", "Order 2024\n\n[card removed]"],
    ["Exp 2027 - 4111 1111 1111 1111", "Exp 2027 - [card removed]"],
    ["In 2026 - 5555 5555 5555 4444 was charged", "In 2026 - [card removed] was charged"],
    ["Txn 4821 - 3782 822463 10005", "Txn 4821 - [card removed]"],
    ["02 9876 5432\n\n4111 1111 1111 1111", "[phone removed]\n\n[card removed]"],
    ["Open 0900 - 1700 0412 345 678", "Open 0900 - 1700 [phone removed]"],
    ["Room 101  123 456 782", "Room 101  [TFN removed]"],
    ["id=2027%20%204111%201111%201111%201111", "id=2027%20%20[card removed]"],
  ])("takes the whole number in %j", (text, expected) => {
    expect(scrubPii(text)).toBe(expected);
  });
});

describe("scrubPii — cost", () => {
  // Each unit once made a pattern rescan the rest of the run from every
  // position in it: 400KB took between 5 and 135 seconds, and takes about 20ms
  // now. The bound leaves room for a loaded machine, not for a square.
  it.each(["a", "a-", "a.", "ab:", "a:", "f", "1", "1 ", "0", "04", "+1", "(0", "a@", "a%40", "::", "a [at] ", "to:", "from:x\nto: a", "from:\n\n\nto:", "@\nto:x", "*to:*", "on 1st 1:00 a", "on 1st 1:00, a <a> ", "to:a,\n", "to:a,\na", "to:a <a@b.c>,\na a, ", "to:a <a@b.c>,\na@b.c ", "to:a <a@b.c>\na <a@", "to:a <a@b.c>,\n[a removed] ", "sort code 123456 ", "account: 1", "200 - 500 - ", "a (dot) ", "account no. ", "account no 1", "0412 ", "4111 ", "123 ", "GB29", "12-34-56 ", "%20", "\u0664", "c2Ft"])(
    "stays linear on %j repeated",
    (unit) => {
      const text = unit.repeat(Math.ceil(400_000 / unit.length));
      const started = performance.now();
      scrubPii(text);
      expect(performance.now() - started).toBeLessThan(2000);
    },
  );
});

describe("scrubUrlPii", () => {
  it.each([
    ["https://evil.tk/x?email=victim@gmail.com&s=1", "https://evil.tk/x?email=[email removed]&s=1"],
    ["https://evil.tk/x?email=victim%40gmail.com", "https://evil.tk/x?email=[email removed]"],
    ["https://evil.tk/#victim@gmail.com", "https://evil.tk/#[email removed]"],
    ["https://victim@gmail.com@evil.tk/", "https://[email removed]@evil.tk/"],
    ["evil.tk/pay?to=%2B61412345678", "evil.tk/pay?to=[phone removed]"],
    ["https://evil.tk/?e=victim%2540gmail.com", "https://evil.tk/?e=[email removed]"],
    ["https://evil.tk/#dmljdGltQGdtYWlsLmNvbQ==", "https://evil.tk/#[email removed]"],
    ["https://evil.tk/?d=eyJlbWFpbCI6InZpY3RpbUBnbWFpbC5jb20ifQ", "https://evil.tk/?d=[email removed]"],
    [`https://evil.tk/?d=${Buffer.from("~~~victim@gmail.com").toString("base64url")}`, "https://evil.tk/?d=[email removed]"],
    ["https://evil.tk/?p=0412%20345%20678", "https://evil.tk/?p=[phone removed]"],
    ["https://evil.tk/?p=0412+345+678", "https://evil.tk/?p=[phone removed]"],
    ["https://wa.me/61412345678?text=I'm%20Sam%200412345678", "https://wa.me/61412345678?text=I'm%20Sam%20[phone removed]"],
  ])("removes the recipient's details from %s", (url, expected) => {
    expect(scrubUrlPii(url)).toBe(expected);
  });

  it.each([
    "http://203.0.113.5/login",
    "http://[2001:db8::1]:8080/login",
    "https://ato.gov.au@evil.tk/refund",
    "https://bit.ly/AbC123",
    "https://wa.me/61412345678",
    "https://api.whatsapp.com/send?phone=61412345678",
    "viber://chat?number=%2B61412345678",
    "",
  ])("keeps the scam's own address intact in %s", (url) => {
    expect(scrubUrlPii(url)).toBe(url);
  });
});

describe("stripReporterHeaders", () => {
  const phishHeaders = [
    "Delivered-To: victim@gmail.com",
    "X-Original-To: victim@gmail.com",
    "X-Forwarded-To: forward@gmail.com",
    "X-Google-Original-To: victim@googlemail.com",
    "X-Received: by 2002:a05:6512:31c3 with SMTP",
    "From: myGov <noreply@au-taxrefund.click>",
    "Reply-To: scammer@evil.ru",
    "Subject: Your account is locked",
    "Authentication-Results: mx.google.com; spf=fail",
    "",
    "Click here to verify.",
  ].join("\n");

  it("removes Delivered-To header", () => {
    expect(stripReporterHeaders(phishHeaders)).not.toMatch(/^Delivered-To:/im);
  });

  it("removes X-Original-To header", () => {
    expect(stripReporterHeaders(phishHeaders)).not.toMatch(/^X-Original-To:/im);
  });

  it("removes X-Forwarded-To header", () => {
    expect(stripReporterHeaders(phishHeaders)).not.toMatch(/^X-Forwarded-To:/im);
  });

  it("removes X-Google-Original-To header", () => {
    expect(stripReporterHeaders(phishHeaders)).not.toMatch(/^X-Google-Original-To:/im);
  });

  it("removes X-Received header", () => {
    expect(stripReporterHeaders(phishHeaders)).not.toMatch(/^X-Received:/im);
  });

  it("removes a Received header and its folded continuation lines", () => {
    const withReceived = [
      "Delivered-To: victim@gmail.com",
      "Received: from mail.evil.tk (mail.evil.tk [203.0.113.9])",
      "        by mx.google.com with ESMTPS id abc123",
      "        for <victim@gmail.com>; Tue, 21 Jun 2026 01:00:00 -0700 (PDT)",
      "Received: from [2001:db8::1] by relay.example.com",
      "From: myGov <noreply@au-taxrefund.click>",
      "Subject: Locked",
      "",
      "Body here.",
    ].join("\n");
    const result = stripReporterHeaders(withReceived);
    expect(result).not.toMatch(/^Received:/im);
    expect(result).not.toContain("mx.google.com");
    expect(result).not.toContain("2001:db8::1");
    expect(result).not.toContain("203.0.113.9");
    // Scammer-side headers and the body survive.
    expect(result).toContain("From: myGov");
    expect(result).toContain("Body here.");
  });

  it("does not strip a body line that begins with a header-like word", () => {
    // Regression: "received"/"delivered-to" are ordinary words; a body sentence
    // starting with one (and a colon) must survive — stripping is header-only.
    const email = [
      "From: myGov <noreply@evil.tk>",
      "Subject: Action required",
      "",
      "Dear customer,",
      "Received: your parcel could not be delivered.",
      "Delivered-To: confirm your address at the link below.",
      "Click https://evil.tk to confirm.",
    ].join("\n");
    const result = stripReporterHeaders(email);
    expect(result).toContain("Received: your parcel could not be delivered.");
    expect(result).toContain("Delivered-To: confirm your address");
    expect(result).toContain("Click https://evil.tk to confirm.");
  });

  it("preserves the CRLF separator and body when stripping headers", () => {
    const email = "Delivered-To: me@x.com\r\nFrom: a@b.com\r\n\r\nBody line.";
    const result = stripReporterHeaders(email);
    expect(result).not.toMatch(/Delivered-To:/i);
    expect(result).toContain("From: a@b.com");
    expect(result).toContain("\r\n\r\nBody line.");
  });

  it("removes X-Originating-IP and Received-SPF but keeps Authentication-Results", () => {
    const headers = [
      "X-Originating-IP: [203.0.113.42]",
      "Received-SPF: fail (evil.tk) client-ip=203.0.113.42",
      "Authentication-Results: mx.google.com; spf=fail dkim=fail",
      "From: x@y.com",
    ].join("\n");
    const result = stripReporterHeaders(headers);
    expect(result).not.toMatch(/^X-Originating-IP:/im);
    expect(result).not.toMatch(/^Received-SPF:/im);
    expect(result).toContain("Authentication-Results:");
  });

  it("preserves scammer-side headers (From, Reply-To, Subject, Authentication-Results)", () => {
    const result = stripReporterHeaders(phishHeaders);
    expect(result).toContain("From: myGov");
    expect(result).toContain("Reply-To: scammer@evil.ru");
    expect(result).toContain("Subject: Your account is locked");
    expect(result).toContain("Authentication-Results:");
  });

  it("preserves the email body", () => {
    expect(stripReporterHeaders(phishHeaders)).toContain("Click here to verify.");
  });

  it("is case-insensitive on header names", () => {
    const mixed = "DELIVERED-TO: me@example.com\nx-received: by server\nFrom: x@y.com";
    const result = stripReporterHeaders(mixed);
    expect(result).not.toMatch(/DELIVERED-TO:/i);
    expect(result).not.toMatch(/x-received:/i);
    expect(result).toContain("From: x@y.com");
  });

  it("leaves non-email content unchanged", () => {
    const sms = "Your parcel is on hold. Pay $3.50 at https://auspost-fee.cc/pay";
    expect(stripReporterHeaders(sms)).toBe(sms);
  });
});

describe("findPii", () => {
  it("returns nothing for clean text", () => {
    expect(findPii("Your parcel is on board for delivery today")).toEqual([]);
  });

  it("returns each identifier as its own exact span", () => {
    expect(findPii("a@victim.com and c@evil.tk")).toEqual(["a@victim.com", "c@evil.tk"]);
  });

  it("keeps adjacent identifiers separate", () => {
    // Two addresses one character apart. The span must not run from the first
    // to the end of the second.
    expect(findPii("From: evil@scam.tk <victim@gmail.com>")).toEqual([
      "evil@scam.tk",
      "victim@gmail.com",
    ]);
  });

  it("separates identifiers whose own pattern spans whitespace", () => {
    expect(findPii("Call 0412 345 678 or 0412 999 111 today")).toEqual([
      "0412 345 678",
      "0412 999 111",
    ]);
  });

  it("reports spans in order of appearance across pattern kinds", () => {
    expect(findPii("mail a@b.com then call 0412 345 678")).toEqual(["a@b.com", "0412 345 678"]);
  });

  it("does not double-report a span an earlier pattern already consumed", () => {
    // scrubPii runs IPv4 before IPv6 so a mapped address has its tail redacted
    // first; findPii mirrors that rather than reporting both.
    expect(findPii("relay ::ffff:1.2.3.4 hop")).toEqual(["1.2.3.4"]);
  });

  it("agrees with scrubPii on whether anything matched", () => {
    for (const text of [
      "nothing here",
      "TFN 123 456 789",
      "BSB 062-123",
      "Card: 4532 1234 5678 9012",
      "Server at 192.168.1.1",
      "sent at 12:30:45",
    ]) {
      expect(findPii(text).length > 0).toBe(scrubPii(text) !== text);
    }
  });

  it("returns spans that are literal substrings of already-normal input", () => {
    const text = "From: \"myGov\" <noreply@evil.tk> ring 0412 345 678";
    for (const hit of findPii(text)) expect(text).toContain(hit);
  });

  it("reports a number written with other dashes in plain ones", () => {
    expect(findPii("Ring 0412\u2011345\u2011678")).toEqual(["0412-345-678"]);
  });

  it("reports normalised spans for fullwidth digits, not input substrings", () => {
    // Documented contract: spans mirror what scrubPii redacts, and it redacts
    // the normalised form. Reporting the raw fullwidth run instead would mean
    // callers comparing against ASCII-declared identifiers never match.
    const text = "Call ０４１２ ３４５ ６７８ now";
    expect(findPii(text)).toEqual(["0412 345 678"]);
  });
});
