// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { parseEmailHeaders } from "@veriguard/detect/emailHeaders";
import { resolveRegionPack } from "@veriguard/detect/regions";
import { checkEmail } from "@veriguard/detect/scamDetector";
import { registryScore } from "@veriguard/detect/signalRegistry";
import { SENDER_SIGNALS } from "@veriguard/detect/signals/emailSender";

// What the rules only an email has score today, pinned before they move into the
// signal registry: the sender's address, a greeting without a name, attachments,
// a sign-in code for a device, and a fake bill. Read off the running engine, not
// derived from the code.
//
// These rules run after the body's discount, so each keeps its full weight. Three
// kinds of row name different sources, so the source is pinned as well.
//
// The rows below MAYBE_BILL belong to other rules. They are here for the order of
// the evidence. `svgAttachmentPinned.test.ts` covers which .svg files count.

type Row = [start: string, points: number, source: string];

const ENDING = "The sender's address ends in";
const PRETENDS = "Says it's an official sender, but the address doesn't match";
const NO_NAME = "Doesn't use your name";
const OPEN = "Asks you to open an attachment";
const SVG = "Has an .svg file attached";
const AS_DOCUMENT = "The attachment is described as a document";
const SVG_LINK = "Links to an .svg file inside the message";
const DEVICE = "Asks you to enter a sign-in code on Microsoft's website";
const BILL = "Looks like a fake bill that wants you to call";
const MAYBE_BILL = "May be a fake bill that wants you to call";
const REPLY_TO = "Replies go to a different address";
const MASKED = "Says it's from \"";
const AGENCY = "Says it's from a government agency";
const URGENT = "Uses words that push you to act";
const TYPOS = "Has spelling or grammar mistakes";
const CALLBACK = "Says you paid for something, and gives a number to call";
const PINNED = [ENDING, PRETENDS, NO_NAME, OPEN, SVG, AS_DOCUMENT, SVG_LINK, DEVICE, BILL, MAYBE_BILL, REPLY_TO, MASKED, AGENCY, URGENT, TYPOS, CALLBACK];

/** Scores are the whole email's; rows are only the ones named above. */
const cases: Array<{ label: string; text: string; region?: string; score: number; rows: Row[] }> = [
  // ── The sender's address ending ──
  {
    label: "The sender's address ending: an ending scammers use",
    text: "From: Sam <sam@example.tk>\nSubject: hi\n\nSee you soon.",
    score: 30,
    rows: [[ENDING, 30, "sender"]],
  },
  {
    label: "The sender's address ending: the same in capitals",
    text: "From: Sam <SAM@EXAMPLE.TK>\nSubject: hi\n\nSee you soon.",
    score: 30,
    rows: [[ENDING, 30, "sender"]],
  },
  {
    label: "The sender's address ending: a bare address",
    text: "From: sam@example.top\nSubject: hi\n\nSee you soon.",
    score: 30,
    rows: [[ENDING, 30, "sender"]],
  },
  {
    label: "The sender's address ending: an ordinary ending",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nSee you soon.",
    score: 0,
    rows: [],
  },
  {
    label: "The sender's address ending: the ending inside the name",
    text: "From: Sam <sam@example.tk.org>\nSubject: hi\n\nSee you soon.",
    score: 0,
    rows: [],
  },
  {
    label: "The sender's address ending: the ending only in Reply-To",
    text: "From: Sam <sam@example.org>\nReply-To: sam@example.tk\nSubject: hi\n\nSee you soon.",
    score: 40,
    rows: [[REPLY_TO, 40, "sender"]],
  },
  {
    label: "The sender's address ending: the ending only in the body",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nWrite to sam@example.tk soon.",
    score: 0,
    rows: [],
  },
  {
    label: "The sender's address ending: no sender",
    text: "See you soon.",
    score: 0,
    rows: [],
  },
  {
    label: "The sender's address ending: in a region we don't cover",
    text: "From: Sam <sam@example.tk>\nSubject: hi\n\nSee you soon.",
    region: "ZZ",
    score: 30,
    rows: [[ENDING, 30, "sender"]],
  },
  // ── Says it's an official sender ──
  {
    label: "Says it's an official sender: in the display name",
    text: "From: Medicare <a@example.org>\nSubject: hi\n\nSee you soon.",
    score: 100,
    rows: [[AGENCY, 25, "message"], [PRETENDS, 40, "sender"], [MASKED, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: in the subject",
    text: "From: Desk <a@example.org>\nSubject: Medicare: your claim\n\nSee you soon.",
    score: 65,
    rows: [[AGENCY, 25, "message"], [PRETENDS, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: in the body",
    text: "From: Desk <a@example.org>\nSubject: hi\n\nThis is Medicare.",
    score: 65,
    rows: [[AGENCY, 25, "message"], [PRETENDS, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: about the reader's account",
    text: "From: Desk <a@example.org>\nSubject: hi\n\nIt is about your Westpac account.",
    score: 40,
    rows: [[PRETENDS, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: only mentioned",
    text: "From: Desk <a@example.org>\nSubject: hi\n\nI rang Medicare today.",
    score: 0,
    rows: [],
  },
  {
    label: "Says it's an official sender: from its own address",
    text: "From: Medicare <a@medicare.gov.au>\nSubject: hi\n\nThis is Medicare.",
    score: 0,
    rows: [],
  },
  {
    label: "Says it's an official sender: from the brand's own site",
    text: "From: Westpac <a@westpac.com.au>\nSubject: hi\n\nThis is Westpac.",
    score: 0,
    rows: [],
  },
  {
    label: "Says it's an official sender: from a lookalike of it",
    text: "From: Westpac <a@westpac.com.au.example.org>\nSubject: hi\n\nThis is Westpac.",
    score: 40,
    rows: [[PRETENDS, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: with no address",
    text: "Subject: hi\n\nThis is Medicare.",
    score: 0,
    rows: [],
  },
  {
    label: "Says it's an official sender: in a forward, by the inner sender",
    text: "From: Sam <sam@example.org>\nSubject: Fwd: hi\n\n---------- Forwarded message ----------\nFrom: Medicare <a@example.net>\nSubject: hi\n\nSee you soon.",
    score: 65,
    rows: [[AGENCY, 25, "message"], [PRETENDS, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: in a forward, quoted",
    text: "From: Sam <sam@example.org>\nSubject: Fwd: hi\n\n> ---------- Forwarded message ----------\n> From: Medicare <a@example.net>\n> Subject: hi\n\nSee you soon.",
    score: 65,
    rows: [[AGENCY, 25, "message"], [PRETENDS, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: in a forward, from an official outer address",
    text: "From: Desk <a@health.gov.au>\nSubject: Fwd: hi\n\n---------- Forwarded message ----------\nFrom: Medicare <a@example.net>\nSubject: hi\n\nSee you soon.",
    score: 40,
    rows: [[PRETENDS, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: in a forward, by an official inner sender",
    text: "From: Sam <sam@example.org>\nSubject: Fwd: hi\n\n---------- Forwarded message ----------\nFrom: Medicare <a@medicare.gov.au>\nSubject: hi\n\nSee you soon.",
    score: 0,
    rows: [],
  },
  {
    label: "Says it's an official sender: in a forward, with no inner address",
    text: "From: Desk <a@health.gov.au>\nSubject: Fwd: hi\n\n---------- Forwarded message ----------\nFrom: Medicare\nSubject: hi\n\nSee you soon.",
    score: 0,
    rows: [],
  },
  {
    label: "Says it's an official sender: in a forward, where the outer sender claims it",
    text: "From: Medicare <a@example.org>\nSubject: Fwd: hi\n\n---------- Forwarded message ----------\nFrom: Sam <sam@example.net>\nSubject: hi\n\nSee you soon.",
    score: 100,
    rows: [[AGENCY, 25, "message"], [PRETENDS, 40, "sender"], [MASKED, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: in a forward, with no outer sender",
    text: "Subject: Fwd: hi\n\nFrom: Medicare <a@example.net>\n\nSee you soon.",
    score: 0,
    rows: [],
  },
  {
    label: "Says it's an official sender: twice over, scored once",
    text: "From: Medicare <a@example.org>\nSubject: Fwd: hi\n\n---------- Forwarded message ----------\nFrom: Westpac <a@example.net>\nSubject: hi\n\nSee you soon.",
    score: 100,
    rows: [[AGENCY, 25, "message"], [PRETENDS, 40, "sender"], [MASKED, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: in the region's own names",
    text: "From: HMRC <a@example.org>\nSubject: hi\n\nSee you soon.",
    region: "GB",
    score: 65,
    rows: [[AGENCY, 25, "message"], [PRETENDS, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: in another region's names",
    text: "From: HMRC <a@example.org>\nSubject: hi\n\nSee you soon.",
    score: 0,
    rows: [],
  },
  {
    label: "Says it's an official sender: in a region we don't cover",
    text: "From: Medicare <a@example.org>\nSubject: hi\n\nSee you soon.",
    region: "ZZ",
    score: 40,
    rows: [[MASKED, 40, "sender"]],
  },
  {
    label: "Says it's an official sender: and the address has a bad ending",
    text: "From: Medicare <a@example.tk>\nSubject: hi\n\nSee you soon.",
    score: 100,
    rows: [[AGENCY, 25, "message"], [ENDING, 30, "sender"], [PRETENDS, 40, "sender"], [MASKED, 40, "sender"]],
  },
  // ── No name in the greeting ──
  {
    label: "No name in the greeting: dear customer",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear Customer, hello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  {
    label: "No name in the greeting: dear user",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear user, hello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  {
    label: "No name in the greeting: dear member",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDEAR MEMBER, hello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  {
    label: "No name in the greeting: dear valued",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear valued guest, hello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  {
    label: "No name in the greeting: dear account holder",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear account holder, hello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  {
    label: "No name in the greeting: dear sir",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear Sir, hello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  {
    label: "No name in the greeting: dear madam",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear Madam, hello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  {
    label: "No name in the greeting: dear Sam",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear Sam, hello.",
    score: 0,
    rows: [],
  },
  {
    label: "No name in the greeting: dear old friend",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear old friend, hello.",
    score: 0,
    rows: [],
  },
  {
    label: "No name in the greeting: in the subject",
    text: "From: Sam <sam@example.org>\nSubject: Dear customer\n\nHello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  {
    label: "No name in the greeting: twice, scored once",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nDear Sir, hello. Dear Madam, hello.",
    score: 15,
    rows: [[NO_NAME, 15, "sender"]],
  },
  // ── Open an attachment ──
  {
    label: "Open an attachment: open the attachment",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPlease open the attachment.",
    score: 25,
    rows: [[OPEN, 25, "sender"]],
  },
  {
    label: "Open an attachment: open the file",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPlease open the file.",
    score: 25,
    rows: [[OPEN, 25, "sender"]],
  },
  {
    label: "Open an attachment: open the document",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPlease open the document.",
    score: 25,
    rows: [[OPEN, 25, "sender"]],
  },
  {
    label: "Open an attachment: open the invoice",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPlease OPEN the invoice.",
    score: 25,
    rows: [[OPEN, 25, "sender"]],
  },
  {
    label: "Open an attachment: opening it",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nOpening this document takes a while.",
    score: 25,
    rows: [[OPEN, 25, "sender"]],
  },
  {
    label: "Open an attachment: just near enough",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nOpen it: 12345678901234 file",
    score: 25,
    rows: [[OPEN, 25, "sender"]],
  },
  {
    label: "Open an attachment: just too far",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nOpen it: 123456789012345 file",
    score: 0,
    rows: [],
  },
  {
    label: "Open an attachment: on the next line",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPlease open\nthe attachment.",
    score: 0,
    rows: [],
  },
  {
    label: "Open an attachment: see the attachment",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPlease see the attachment.",
    score: 0,
    rows: [],
  },
  {
    label: "Open an attachment: twice, scored once",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nOpen the file. Open the invoice.",
    score: 25,
    rows: [[OPEN, 25, "sender"]],
  },
  // ── An .svg file ──
  {
    label: "An .svg file: attached",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour receipt.svg is attached.",
    score: 20,
    rows: [[SVG, 0, "sender"], [AS_DOCUMENT, 20, "attachment"]],
  },
  {
    label: "An .svg file: attached, and opened",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPlease open the attached invoice.svg",
    score: 25,
    rows: [[OPEN, 25, "sender"], [SVG, 0, "sender"]],
  },
  {
    label: "An .svg file: opened, with the file just near enough",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nOpen the file, here now: receipt.svg",
    score: 25,
    rows: [[OPEN, 25, "sender"], [SVG, 0, "sender"]],
  },
  {
    label: "An .svg file: opened, with the file too far on",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nOpen the file, which you will find right here: receipt.svg",
    score: 45,
    rows: [[OPEN, 25, "sender"], [SVG, 0, "sender"], [AS_DOCUMENT, 20, "attachment"]],
  },
  {
    label: "An .svg file: one to open, and another",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nOpen the attachment.\nYour receipt.svg is enclosed.",
    score: 45,
    rows: [[OPEN, 25, "sender"], [SVG, 0, "sender"], [AS_DOCUMENT, 20, "attachment"]],
  },
  {
    label: "An .svg file: attached, with .svg inside its name too",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour receipt.svgs.svg is attached.",
    score: 20,
    rows: [[SVG, 0, "sender"], [AS_DOCUMENT, 20, "attachment"]],
  },
  {
    label: "An .svg file: beside a word that holds a cue",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nAn understatement: logo.svg is lovely.",
    score: 0,
    rows: [],
  },
  {
    label: "An .svg file: a logo",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\n<img src=\"logo.svg\"> your statement",
    score: 0,
    rows: [],
  },
  {
    label: "An .svg file: linked, whole",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\n<a href=\"data:image/svg+xml;base64,PHN2Zz4=\">See it</a>",
    score: 20,
    rows: [[SVG_LINK, 20, "link"]],
  },
  {
    label: "An .svg file: linked, with a comma",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\n<a href=\"DATA:image/svg+xml,PHN2Zz4=\">See it</a>",
    score: 20,
    rows: [[SVG_LINK, 20, "link"]],
  },
  {
    label: "An .svg file: embedded as a picture",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\n<img src=\"data:image/svg+xml;base64,PHN2Zz4=\">",
    score: 0,
    rows: [],
  },
  {
    label: "An .svg file: embedded as a background",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\n<p style=\"background:url(data:image/svg+xml;base64,PHN2Zz4=)\">Hello</p>",
    score: 0,
    rows: [],
  },
  {
    label: "An .svg file: embedded once, and linked once",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\n<img src=\"data:image/svg+xml;base64,PHN2Zz4=\"> <a href=\"data:image/svg+xml;base64,PHN2Zz4=\">See it</a>",
    score: 20,
    rows: [[SVG_LINK, 20, "link"]],
  },
  {
    label: "An .svg file: attached and linked, scored once",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour receipt.svg is attached. <a href=\"data:image/svg+xml;base64,PHN2Zz4=\">See it</a>",
    score: 20,
    rows: [[SVG, 0, "sender"], [AS_DOCUMENT, 20, "attachment"]],
  },
  {
    label: "An .svg file: linked, and an attachment to open",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nOpen the file. <a href=\"data:image/svg+xml;base64,PHN2Zz4=\">See it</a>",
    score: 45,
    rows: [[OPEN, 25, "sender"], [SVG_LINK, 20, "link"]],
  },
  // ── A sign-in code for a device ──
  {
    label: "A sign-in code for a device: enter this device code",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nEnter this device code: ABCD.",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  {
    label: "A sign-in code for a device: enter device code",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nEnter device code ABCD.",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  {
    label: "A sign-in code for a device: your device code is",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour device code is ABCD.",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  {
    label: "A sign-in code for a device: the page itself",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nGo to microsoft.com/devicelogin today.",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  {
    label: "A sign-in code for a device: a device auth code",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nHere is a device auth code.",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  {
    label: "A sign-in code for a device: a device authorization code",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nHere is a device authorization code.",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  {
    label: "A sign-in code for a device: activate your new device",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nActivate your new device with this code.",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  {
    label: "A sign-in code for a device: verify new device",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nVerify new device with this code.",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  {
    label: "A sign-in code for a device: a device, and no code",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour new device is here.",
    score: 0,
    rows: [],
  },
  {
    label: "A sign-in code for a device: two of them, scored once",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nEnter this device code at microsoft.com/devicelogin",
    score: 30,
    rows: [[DEVICE, 30, "sender"]],
  },
  // ── A fake bill to call about ──
  {
    label: "A fake bill to call about: everything",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399.99. To cancel this order, ring the desk on 1800 123 456.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: with a link",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399.99. To cancel this order, ring the desk on 1800 123 456. https://example.org/a",
    score: 10,
    rows: [],
  },
  {
    label: "A fake bill to call about: with a link, and two brands",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399.99. To cancel this order, ring the desk on 1800 123 456. Paid with Bitcoin. https://example.org/a",
    score: 35,
    rows: [[MAYBE_BILL, 25, "sender"]],
  },
  {
    label: "A fake bill to call about: for a small amount",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $39.99. To cancel this order, ring the desk.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: for a small amount, and two brands",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton and McAfee renewal: $39.99. To cancel this order, ring the desk.",
    score: 25,
    rows: [[MAYBE_BILL, 25, "sender"]],
  },
  {
    label: "A fake bill to call about: the same brand twice is one brand",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton, yes Norton: $39.99. To cancel this order, ring the desk.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: two brands, and all of it",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton and McAfee renewal: $399.99. To cancel this order, ring the desk.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: two brands, and nothing to cancel",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton and McAfee renewal: $399.99.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: nothing to cancel",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399.99.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: no brand",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour renewal: $399.99. To cancel this order, ring the desk.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: from $200",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $ 200. To cancel this order, ring the desk.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: up to $199",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $199. To cancel this order, ring the desk.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: from $1000",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $1000. To cancel this order, ring the desk.",
    score: 53,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: call to dispute",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399. Call the desk to dispute it.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: call for a refund",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399. Call the desk for a refund.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: call if unauthorised",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399. Call the desk if unauthorised.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: call, too far from it",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399. Call the desk on any weekday, before noon, to dispute it.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: to reverse the charge",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399. To reverse the charge, ring.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: to dispute this invoice",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399. To dispute this invoice, ring.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: to cancel the booking",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399. To cancel the booking, ring.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: PayPal as the subject",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour PayPal account was charged $399. To dispute this charge, ring 1800 123 456.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: QuickBooks as the subject",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nQuickBooks subscription: $399. To dispute this charge, ring 1800 123 456.",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: PayPal, and no number",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour PayPal account was charged $399. To dispute this charge, ring.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: paid with PayPal",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPaid with PayPal from your account: $399. To cancel this order, ring 1800 123 456.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: PayPal in another sentence",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nPayPal took $399! Your account is fine. To cancel this order, ring 1800 123 456.",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: an Irish brand",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nEir bill: $399. To dispute this charge, ring.",
    region: "IE",
    score: 65,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: a brand inside a word",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nTheir bill: $399. To dispute this charge, ring.",
    region: "IE",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: an Australian brand",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nCoinSpot: $399. To dispute this charge, ring.",
    score: 65,
    rows: [[BILL, 45, "sender"]],
  },
  {
    label: "A fake bill to call about: an Australian brand elsewhere",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nCoinSpot: $399. To dispute this charge, ring.",
    region: "GB",
    score: 0,
    rows: [],
  },
  {
    label: "A fake bill to call about: in a region we don't cover",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nNorton renewal: $399. To dispute this charge, ring.",
    region: "ZZ",
    score: 45,
    rows: [[BILL, 45, "sender"]],
  },
  // ── Together, for the order of the rows ──
  {
    label: "Together, for the order of the rows: everything",
    text: "From: Medicare <a@example.tk>\nSubject: hi\n\nDear Customer, open the file.\nYour receipt.svg is enclosed.\nEnter this device code. Norton renewal: $399.99. To cancel this order, ring the desk on 1800 123 456.",
    score: 100,
    rows: [[AGENCY, 25, "message"], [ENDING, 30, "sender"], [PRETENDS, 40, "sender"], [MASKED, 40, "sender"], [NO_NAME, 15, "sender"], [OPEN, 25, "sender"], [SVG, 0, "sender"], [AS_DOCUMENT, 20, "attachment"], [DEVICE, 30, "sender"], [BILL, 45, "sender"]],
  },
  {
    label: "Together, for the order of the rows: everything, with Reply-To",
    text: "From: Medicare <a@example.tk>\nReply-To: b@example.net\nSubject: hi\n\nDear Customer, hello.",
    score: 100,
    rows: [[AGENCY, 25, "message"], [ENDING, 30, "sender"], [PRETENDS, 40, "sender"], [REPLY_TO, 40, "sender"], [MASKED, 40, "sender"], [NO_NAME, 15, "sender"]],
  },
  {
    label: "Together, for the order of the rows: with a linked picture",
    text: "From: Medicare <a@example.tk>\nSubject: hi\n\nDear Customer, open the file. <a href=\"data:image/svg+xml;base64,PHN2Zz4=\">See it</a> Verify new device with this code.",
    score: 100,
    rows: [[AGENCY, 25, "message"], [ENDING, 30, "sender"], [PRETENDS, 40, "sender"], [MASKED, 40, "sender"], [NO_NAME, 15, "sender"], [OPEN, 25, "sender"], [SVG_LINK, 20, "link"], [DEVICE, 30, "sender"]],
  },
  {
    label: "Together, for the order of the rows: after what the body says",
    text: "From: Sam <sam@example.tk>\nSubject: hi\n\nAct now, this is urgent. Kindly open the file. Dear Sir.",
    score: 91,
    rows: [[URGENT, 14, "message"], [TYPOS, 7, "message"], [ENDING, 30, "sender"], [NO_NAME, 15, "sender"], [OPEN, 25, "sender"]],
  },
  {
    label: "Together, for the order of the rows: after the call rules",
    text: "From: Sam <sam@example.org>\nSubject: hi\n\nYour card has been charged $399 by Norton. If this wasn't you, call us on 1800 123 456 to cancel this order.",
    score: 75,
    rows: [[CALLBACK, 30, "message"], [BILL, 45, "sender"]],
  },
];

describe("email rules, pinned before the registry conversion", () => {
  it.each(cases)("$label", ({ text, region = "AU", score, rows }) => {
    const result = checkEmail(text, undefined, region);
    const pinned = (result.signals ?? []).flatMap((s): Row[] => {
      const start = PINNED.find((p) => s.text.startsWith(p));
      return start ? [[start, s.points, s.source]] : [];
    });
    expect({ score: result.score, rows: pinned }).toEqual({ score, rows });
  });
});

describe("an official name on the wrong address", () => {
  // No region is in this state today, so no email shows it.
  it("isn't judged where the region lists no official endings", () => {
    const original = "From: Medicare <a@example.org>\n\nHello.";
    const score = (trustedHostSuffixes: string[]) =>
      registryScore(
        {
          channel: "email",
          pack: { ...resolveRegionPack("AU"), trustedHostSuffixes },
          original,
          body: original.toLowerCase(),
          headers: parseEmailHeaders(original),
        },
        SENDER_SIGNALS,
      ).map((row) => row.id);
    expect(score([".gov.au"])).toEqual(["sender.mismatch"]);
    expect(score([])).toEqual([]);
  });
});
