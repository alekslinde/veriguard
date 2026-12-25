// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Locate the ORIGINAL scam message inside a forwarded email.
//
// When someone forwards a suspicious email to us, the top-level RFC822 headers
// describe *their* forward (their address, their provider's SPF/DKIM) — not the
// scam. Analysing those would be worse than useless: it'd vouch for the
// victim's own mail. The original lives in one of two shapes:
//
//   1. As a `message/rfc822` attachment (Apple Mail "Forward as Attachment",
//      Gmail/Outlook "forward as .eml"). The attachment body IS the original
//      raw message — headers and all. This is the high-fidelity case.
//   2. Quoted inline in the body, under a separator like
//      "---------- Forwarded message ---------" followed by lines such as
//      "From: ...", "Reply-To: ...", sometimes `>`-quoted. quotedEmail.ts reads
//      the layouts. We preserve the quoted headers AND the quoted body, so
//      sender analysis AND tracking analysis (pixels, CSS beacons, read
//      receipts, meta refresh) both work. The only loss versus an attachment is
//      the receiving-server SPF/DKIM/DMARC results, which clients don't carry
//      into the quote.
//
// A reply quotes a message in the same layout, and that one is the reader's
// own. Taking it for the original names the reader as the scammer, so
// `passesOn` tells the two apart by who wrote to whom.
//
// This module returns the best raw block to hand to parseEmailHeaders /
// analyseEmailTracking, plus how it was found, so callers can caveat the
// (slightly lower-fidelity) inline result.
//
// Pure string logic. No MIME library — a focused splitter covers the shapes
// real clients actually produce, and is auditable in one screen.

import { parseEmailHeaders, analyseEmailIdentities } from "@veriguard/detect/emailHeaders";
import {
  splitHeadersBody, headerValue, boundaryOf, multipartParts, htmlToText, textParts, decodeWords,
} from "@/lib/mime";
import { emailLines, headerIn, quotedMessages, separatorIn, type QuotedMessage } from "@/lib/quotedEmail";

// "body" only arises for a known forward (see UnwrapOptions): no original was
// found, so the forwarder's headers are dropped and the decoded body alone is
// analysed.
export type ForwardSource = "attachment" | "inline" | "toplevel" | "body";

export interface UnwrappedEmail {
  // Raw text to feed parseEmailHeaders — the innermost original we could find.
  raw: string;
  // The original's decoded HTML, for tracking analysis only (pixels, CSS
  // beacons, meta refresh live in markup). Kept apart from `raw` because `raw`
  // is also distilled into text people read and store, where markup is noise.
  // "" when there is none, or none that can be told apart from the forwarder's.
  markup: string;
  // How we found it. "toplevel" means nobody passed it on, so the input is the
  // original: a raw .eml the user exported, or a reply to them.
  // "body" means the same for a known forward, whose headers are dropped.
  source: ForwardSource;
  // Who passed the original on, starting with whoever sent it to the reader.
  // The From line in the original is typed text by then, which any of them
  // could have made up, so a reader has to be shown both. Empty where nobody
  // passed it on or the text doesn't say who did, and for a known forward,
  // where it is the person asking us.
  forwardedBy: string[];
  // Whether the input is an email, or text that quotes one.
  isEmail: boolean;
}

export interface UnwrapOptions {
  // The outer message is known to be someone forwarding a suspect email to us
  // (the forward-to-check inbox), not the suspect email itself (a pasted or
  // exported .eml). Its headers and its text above the forward marker belong
  // to the forwarder, so neither is ever part of what we analyse.
  forwarded?: boolean;
}

// Recursively descend through multipart containers looking for a
// message/rfc822 part. Returns its raw content (the embedded original), or "".
function findRfc822(raw: string, depth = 0): string {
  if (depth > 10) return ""; // guard against pathological nesting
  const { headerBlock, body } = splitHeadersBody(raw);
  // Match the type case-insensitively, but extract the boundary from the
  // original-case value — MIME boundaries are case-sensitive.
  const ctRaw = headerValue(headerBlock, "content-type");
  const ct = ctRaw.toLowerCase();

  if (ct.startsWith("message/rfc822")) {
    // The body of a message/rfc822 part is the embedded message verbatim.
    return body.trim();
  }
  if (ct.startsWith("multipart/")) {
    const boundary = boundaryOf(ctRaw);
    if (!boundary) return "";
    for (const part of multipartParts(body, boundary)) {
      const found = findRfc822(part, depth + 1);
      if (found) return found;
    }
  }
  return "";
}

// Where the quoted original starts in an HTML part, found without a regex
// over the markup: the text markers some clients write into it, then the
// wrappers others put around the quote.
const HTML_QUOTE_OPENERS = [
  'class="gmail_quote',   // Gmail
  'id="divrplyfwdmsg"',   // Outlook
  "id=divrplyfwdmsg",
  'type="cite"',          // Apple Mail
];

// The HTML part from where the quoted original starts, so tracking analysis
// sees the original's markup and not the forwarder's (whose signature can
// carry its own images). Falls back to the first mention of the original's
// sender, whose address or name every client writes into the quoted header
// block. "" when neither is found.
function quotedMarkup(html: string, sender: string): string {
  const lower = html.toLowerCase();
  const found: number[] = [];
  const separator = separatorIn(html);
  if (separator) found.push(separator.start);
  for (const opener of HTML_QUOTE_OPENERS) {
    const at = lower.indexOf(opener);
    if (at !== -1) found.push(lower.lastIndexOf("<", at));
  }
  if (found.length === 0 && sender) {
    const at = lower.indexOf(sender.toLowerCase());
    if (at !== -1) found.push(at);
  }
  return found.length ? html.slice(Math.max(0, Math.min(...found))) : "";
}

const ADDRESS = /[^\s<>()[\]"',;:@]{1,64}@[^\s<>()[\]"',;:@]{1,255}/g;

/** Whom a header names: by address, and by name in whatever order it is written. */
interface People {
  addresses: Set<string>;
  names: Set<string>;
}

/** The name in the text, whether "Example, Sam", "Sam Example" or "sam.example". */
const nameIn = (text: string) => (text.toLowerCase().match(/[\p{L}\p{M}\p{N}'’]+/gu) ?? []).sort().join(" ");

function people(...values: string[]): People {
  const text = values.map(decodeWords).join("; ").toLowerCase();
  const addresses = (text.match(ADDRESS) ?? []).map((address) => address.replace(/\+[^@]*/, ""));
  const isName = (part: string) => !/@|^\s*undisclosed/.test(part);
  // "Example, Sam" is one name, and "Sam Example, Kim Example" are two.
  const listed = text.replace(/[<([][^<([>)\]]*[>)\]]/g, "").split(";").flatMap((part) => [part, ...part.split(",")]);
  return { addresses: new Set(addresses), names: new Set(listed.filter(isName).map(nameIn).filter(Boolean)) };
}

const isKnown = (who: People) => who.addresses.size + who.names.size > 0;

/** Do they share someone? A name can be copied, so it counts only where one side has no address. */
function share(a: People, b: People): boolean {
  const by = a.addresses.size && b.addresses.size ? "addresses" : "names";
  return [...a[by]].some((who) => b[by].has(who));
}

/** A message in a chain of them: the one we were given, or one it quotes. */
interface Sent {
  from: People;
  to: People;
  subject: string;
  /** Its From, as written. */
  author: string;
}

/** The message we were given, which may quote others. */
interface Top extends Sent {
  /** The line its text starts on. */
  body: number;
  /** Without them, the rest comes from what a screen shows, if from anything. */
  hasHeaders: boolean;
}

function topMessage(headerBlock: string): Sent {
  const value = (name: string) => headerValue(headerBlock, name);
  return {
    from: people(value("from")),
    // Whose mailbox it was in, where "To" says "undisclosed recipients" or an alias.
    to: people(...["to", "cc", "bcc", "delivered-to", "x-original-to", "envelope-to", "x-forwarded-to"].map(value)),
    subject: decodeWords(value("subject")),
    author: decodeWords(value("from")),
  };
}

function quotedAs({ headers }: QuotedMessage): Sent {
  return { from: people(headers.From), to: people(headers.To, headers.Cc), subject: headers.Subject, author: headers.From };
}

/** What the subject's first prefix says. Company filters put a tag in front, "[External] RE: …". */
function prefixOf(subject: string): "reply" | "forward" | "" {
  const m = subject.match(/^\s*(?:\[[^\]]{1,40}\]\s*)*(?:(re|aw|antw|res|rif|r|réf)|(fwd?|wg|tr|rv|enc|i|doorst))\.?\s?(?:\[\d+\])?:/i);
  return m?.[1] ? "reply" : m?.[2] ? "forward" : "";
}

const LINK = /https?:\/\/|\bwww\.|\[scam link removed\]/i;
/** What a scam needs its reader to have: a link, an address or a phone number. */
const CONTACT = /https?:\/\/|\bwww\.|@|\d(?:[\s().-]?\d){6}/i;

/** How many of the first lines may be what a screen shows above the text, and how long they get. */
const MAX_SHOWN = 10;
const MAX_SHOWN_WIDTH = 100;

/** The title of a page Gmail prints, "Gmail - Your refund", up to the subject. */
const PRINTED = /^(?:Gmail|.{1,40} Mail) - /;

/**
 * What a paste without headers says of its own message. A mail program shows
 * the subject, "Pat Friend <pat@example.net>", a time and "to me" above the
 * text, each in its own layout. So this looks for such lines at the top, and
 * the text starts below the last. A long line or one with a link is text.
 */
function shownAbove(lines: string[], end: number): Top & { recipients: number[] } {
  let subject = "", body = 0, previous = "", inTitle = false, isPrinted = false;
  const authors: string[] = [], to: string[] = [], recipients: number[] = [];
  for (let i = 0, shown = 0; i < end && shown < MAX_SHOWN; i++) {
    const line = lines[i].replace(/\u200b/g, "").trim();
    if (line.length > MAX_SHOWN_WIDTH || LINK.test(line)) break;
    // Names may stand right below the subject, with nothing to tell them by.
    inTitle &&= line !== "";
    if (!line) continue;
    const header = headerIn(line);
    if (!shown++) {
      isPrinted = PRINTED.test(line);
      const title = line.replace(PRINTED, "");
      if (prefixOf(title)) {
        subject = title;
        inTitle = true;
      }
    }
    if (header?.name === "Subject") subject ||= header.value;
    // The time may be on the same line.
    const author = header?.name === "From" ? header.value : line.match(/^[^<>@]*<[^<>\s@]+@[^<>\s@]+>(?=$|\s.*\d[:.]\d\d)/)?.[0];
    if (author) authors.push(author);
    // "to Sam Example" stands below the time, or the sender's address.
    const isRecipient = header ? /^(?:To|Cc)$/.test(header.name) : /^to \S/.test(line) && /@|\d[:.]\d\d/.test(previous);
    if (isRecipient) {
      recipients.push(i);
      to.push(header?.value ?? line.slice(3));
    }
    if (inTitle || header || author || isRecipient || /^you$/i.test(line)) body = i + 1;
    previous = line;
  }
  // The first name on a printed page is whose mailbox it is.
  if (isPrinted && authors.length > 1) to.push(authors.shift()!);
  const author = authors[0] ?? "";
  return { from: people(author), to: people(...to), subject, author, body, hasHeaders: false, recipients };
}

/**
 * Does a paste without headers answer the message it quotes, the first or the
 * one at `i`? It does if it was sent to that message's author, or if its
 * subject says so. Failing that, the scam is the part with the link: above a
 * message of the reader's, or below a friend's note.
 */
function answers({ to, subject, body }: Top, lines: string[], quotes: QuotedMessage[], i = 0): boolean {
  const quote = quotes[i];
  if (!quote) return false;
  if (share(people(quote.headers.From), to)) return true;
  const prefix = prefixOf(subject);
  if (prefix) return prefix === "reply";
  const hasLink = (from: number, end?: number) => lines.slice(from, end).some((line) => LINK.test(line));
  return !quote.forwarded && hasLink(body, quote.start) && !hasLink(quote.body, quotes[i + 1]?.start);
}

/** Does the sender's name give them away? Nobody's friend writes as "PayPal <x@evil.example>". */
function isImpostor({ author }: Sent): boolean {
  const { fromDisplay, fromAddress } = parseEmailHeaders(`From: ${author}`);
  return analyseEmailIdentities({ fromDisplay, fromAddress }).flags.length > 0;
}

/**
 * Is `sent` passing on `quoted`, which someone else wrote? The other case is an
 * answer, which quotes what it answers: there the quoted author is the reader,
 * and it is the sender who should be looked at.
 *
 * Nothing in the text settles it, because a scam can quote anything: a block
 * "From: PayPal <service@paypal.com>" at the end of one costs nothing to add.
 * This asks what a mail program would have written, and `forwardedBy` tells the
 * reader the rest.
 *
 * `note` is what a message that was itself passed on says above its quote.
 * Scams invent whole threads, so there it has to say that it is a forward, and
 * a note may have nothing in it that a scam would need.
 */
function passesOn(sent: Sent, quoted: Sent, saysForwarded: boolean, note?: string): boolean {
  if (!isKnown(quoted.from) || share(quoted.from, sent.to)) return false;
  const prefix = prefixOf(sent.subject);
  if (prefix === "reply") return false;
  const saysSo = saysForwarded || prefix === "forward";
  const wasSentIt = share(quoted.to, sent.from);
  if (note !== undefined) {
    if (!saysSo || (note && isKnown(quoted.to) && !wasSentIt) || CONTACT.test(note)) return false;
  } else if (!(wasSentIt && isKnown(sent.to))) {
    // Only a whole list is ever passed what it was sent, and then the subject says so.
    if (!saysSo || (prefix === "" && share(quoted.to, sent.to))) return false;
  }
  return !isImpostor(sent);
}

/**
 * The quoted messages that were passed on, from the first to the original, by
 * index. Empty when the sender wrote the message themselves.
 */
function passedOn(top: Top, lines: string[], quotes: QuotedMessage[], forwarded: boolean): number[] {
  const chain: number[] = [];
  let sender: Sent = top;
  let body = top.body;
  for (const [i, quote] of quotes.entries()) {
    const quoted = quotedAs(quote);
    // In a thread, the sender's own earlier messages may come first.
    if (share(quoted.from, sender.from)) continue;
    const follows =
      chain.length ? passesOn(sender, quoted, quote.forwarded, lines.slice(body, quote.start).join("\n"))
      : top.hasHeaders ? forwarded || passesOn(sender, quoted, quote.forwarded)
      : !answers(top, lines, quotes, i) && !isImpostor(top);
    if (!follows) break;
    chain.push(i);
    sender = quoted;
    body = quote.body;
  }
  // A paste without headers has the sender's there, and nowhere else.
  if (!chain.length && !top.hasHeaders && quotes.length && share(quotedAs(quotes[0]).from, top.from)) chain.push(0);
  return chain;
}

const unquoted = (line: string) => line.replace(/^\s*>+\s?/, "");

/** An author as a reader is shown them: the address, or the name where there is none. */
export const shownAs = (author: string) => parseEmailHeaders(`From: ${author}`).fromAddress || author;

// Find the original message inside a (possibly) forwarded email. Tries the
// high-fidelity attachment path first, then inline quotes, then falls back to
// treating the whole input as the original — or, for a known forward, to its
// body alone.
//
// The body is decoded before it is searched. Mail clients routinely send it
// base64 or quoted-printable, and searching the encoded form found no marker,
// so a forwarded scam was scored as the forwarder's own message.
export function unwrapForwarded(raw: string, { forwarded = false }: UnwrapOptions = {}): UnwrappedEmail {
  const { headerBlock } = splitHeadersBody(raw);
  const hasSender = headerValue(headerBlock, "from").includes("@");
  // A paste may also start with the text, or with what a screen shows of an
  // email: names alone, or a blank line below every header. That has no source
  // to decode, and its headers are read as a quote's are.
  const isSource = forwarded || headerValue(headerBlock, "content-type") !== "" || (hasSender && headerBlock.includes("\n"));
  const { plain, html } = isSource ? textParts(raw) : { plain: raw, html: "" };
  // Links are kept as their hrefs: this text is analysed, not displayed.
  const text = plain.trim() ? plain : htmlToText(html, "keep");
  const lines = emailLines(text);
  const quotes = quotedMessages(lines);
  const own = !isSource && quotes.length > 0 && !lines.slice(0, quotes[0].start).some((line) => line.trim()) ? quotes.shift() : undefined;
  const sent = own ? quotedAs(own) : topMessage(headerBlock);
  const top: Top =
    own || isSource ? { ...sent, body: own?.body ?? 0, hasHeaders: isKnown(sent.from) } : shownAbove(lines, quotes[0]?.start ?? lines.length);
  const passedBy = (author: string, ...others: string[]) =>
    forwarded ? [] : [...new Set([top.author, ...others].filter(Boolean).map(shownAs))].filter((who) => who !== shownAs(author));

  const attachment = findRfc822(raw);
  const attached = topMessage(splitHeadersBody(attachment).headerBlock);
  if (attachment && (forwarded || passesOn(top, attached, true)))
    return { raw: attachment, markup: textParts(attachment).html, source: "attachment", forwardedBy: passedBy(attached.author), isEmail: true };

  const chain = passedOn(top, lines, quotes, forwarded);
  const last = chain[chain.length - 1];
  const original = quotes[last] ?? own;
  if (original) {
    const body = lines.slice(original.body).map(unquoted);

    // Keep whatever came above the original as well. Dropping it is an evasion
    // an attacker gets for free: append "---------- Forwarded message ---------"
    // plus an innocuous block to a scam, and the real content sits ABOVE the
    // marker and is discarded. Measured at the time of the fix, that took a
    // myGov phishing email from 100/likely_scam (with its URL flagged) to 10,
    // with the malicious link gone from the analysis entirely.
    //
    // In a known forward, the text above the first quote is the forwarder's
    // note and signature — outside the scam, and it carries the forwarder's own
    // name, address and number. Start below it. That does not reopen the hole:
    // the forwarder's client writes the first marker, so a marker the scam
    // planted comes after it.
    //
    // In any other, leave out only the headers of those who passed it on. This
    // text goes into a public report, and `forwardedBy` has their names.
    //
    // The original still leads, so header parsing — which reads the FIRST
    // header block — sees its headers. For the same reason the whole HTML part
    // goes to tracking, unless there is a forwarder's to keep out.
    const texts = chain.length ? [top.body, ...quotes.slice(0, last).map((quote) => quote.body)] : [];
    const above = forwarded
      ? lines.slice(quotes[chain[0]].start, original.start)
      : texts.flatMap((start, i) => lines.slice(start, quotes[i].start));
    return {
      raw: [original.headerLines, body, above].map((part) => part.join("\n").trim()).filter(Boolean).join("\n\n"),
      markup: forwarded ? quotedMarkup(html, shownAs(original.headers.From)) : html,
      source: "inline",
      forwardedBy: passedBy(original.headers.From, ...chain.map((i) => quotes[i].headers.From)),
      isEmail: true,
    };
  }

  // A redirect (bounce) re-sends the original with its headers intact and
  // records the redirector in Resent-* headers, so the top level IS the scam.
  const resent = /^resent-(from|sender)\s*:/im.test(headerBlock);
  if (forwarded && !resent) {
    // Nothing in it was written by anyone else. Analyse what they sent us — the
    // decoded body, or the message of their own that they quote — and nothing
    // about them.
    const theirs = quotes.length ? lines.slice(quotes[0].body).map(unquoted).join("\n") : text;
    return { raw: theirs.trim(), markup: html, source: "body", forwardedBy: [], isEmail: true };
  }

  return { raw, markup: html, source: "toplevel", forwardedBy: [], isEmail: isSource || hasSender || quotes.length > 0 };
}

/**
 * A line in parts: a label or a greeting, a name, an address and the rest. The
 * name ends where a bracket opens or the line does: "From: Sam Example", "Dear
 * Sam Example,", "Sam Example <sam@example.com> 9:00 AM".
 */
const PERSON =
  /^([>\s]*(?:[^<>@:]{1,30}:\s|(?:dear|hello|hi|bonjour)\s)?)((?:\s*[^\s<>@([])*)(\s*[<([][^\s<>()[\]@]+@[^\s<>()[\]@]+[>)\]])?(.*)$/is;
/** "Sam Example", or nothing, and not "Your mailbox". */
const looksLikeName = (text: string) => /^(?:["']?\p{Lu}\S*(?:\s+|$)){0,5}$/u.test(text);

/** The names someone goes by, "sam.example@example.com" being one too. */
const namesOf = ({ addresses, names }: People) =>
  [...names, ...[...addresses].map((address) => nameIn(address.split("@")[0]))].filter(Boolean);

/**
 * The text of an email as a report shows it, with each message it quotes marked
 * as only quoted. Two reasons. A quoted message that was answered is the
 * reader's own, and the report is public, so their name goes. And a report's
 * text is unwrapped again when it is submitted, with its links already taken
 * out, so what this email passed on must not be judged a second time.
 *
 * The reader's name also goes where a line has little else: at the top of a
 * printed page, in a greeting, or below what they wrote.
 *
 * `headerBlock` is "" for a paste without headers, where the text may start
 * with what a screen shows, down to the reader's name.
 */
export function markQuotes(headerBlock: string, text: string): string {
  const lines = emailLines(text);
  const quotes = quotedMessages(lines);
  const shown = headerBlock ? undefined : shownAbove(lines, quotes[0]?.start ?? lines.length);
  const sent = shown ?? topMessage(headerBlock);
  const isAnswer = shown ? answers(shown, lines, quotes) : prefixOf(sent.subject) === "reply";
  const quoted = quotes.map((quote) => ({ quote, ...quotedAs(quote) }));
  const answered = quoted.find(({ from, to }) => !share(from, sent.from) && (isAnswer || (!isKnown(sent.to) && share(to, sent.from))));
  const readers = [sent.to, ...(answered ? [answered.from] : [])];
  // Some scams are sent to their own sender, and to everybody else unseen.
  const isReader = (who: People) => !share(who, sent.from) && readers.some((reader) => share(who, reader));

  const names = new Set(readers.flatMap(namesOf));
  for (const name of namesOf(sent.from)) names.delete(name);
  const marked = lines.map((line) => {
    const [, start, name, address, rest] = line.match(PERSON)!;
    // The scrubber takes out a bare address, and needs all of it.
    const isTheirs = rest[0] !== "@" && (names.has(nameIn(name)) || (address && looksLikeName(name) && isReader(people(name + address))));
    return isTheirs ? `${start}[recipient removed]${rest}` : line;
  });
  for (const { quote, from, author } of quoted.reverse()) {
    const [first, last] = quote.author;
    marked.splice(first, last - first + 1, `${lines[first].match(/^[>\s]*/)![0]}Quoted from: ${isReader(from) ? "[recipient removed]" : author}`);
  }
  for (const i of shown?.recipients ?? []) marked[i] = lines[i].replace(/^([^:]*:|\s*to\b).*$/, "$1 [recipient removed]");
  return marked.some((line, i) => line !== lines[i]) ? marked.join("\n") : text;
}
