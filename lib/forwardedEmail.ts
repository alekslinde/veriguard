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
  splitHeadersBody, headerValue, boundaryOf, multipartParts, htmlToText, textParts, decodeWords, isMailSource, sourceBelow,
} from "@/lib/mime";
import { emailLines, headerIn, labelsOf, quotedMessages, separatorIn, type HeaderName, type QuotedMessage } from "@/lib/quotedEmail";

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
  // passed it on or the text doesn't say who did. In a known forward, the
  // person asking us is left out.
  forwardedBy: string[];
  // Those people again, and whom they sent it to. The original may greet any of
  // them, and a report names none.
  readers: People[];
  // What stood above the source of the email, for a report to keep. "" where
  // `raw` has everything.
  above: string;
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
export interface People {
  addresses: Set<string>;
  names: Set<string>;
}

const TITLES = /^\P{L}*(?:(?:dr|mrs?|ms|miss|prof|monsieur|madame|mme|mlle|herrn?|frau|sra?|señora?|senhora?|signora?|sig|heer|mevrouw)\.?\s+)+/u;
/** The name in the text, whether "Example, Sam", "Dr Sam Example", "'Sam Example'" or "sam.example". */
const nameIn = (text: string) => (text.toLowerCase().replace(TITLES, "").match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).sort().join(" ");

/** "Sam Example - Acme" is Sam Example, and so is "Sam Example via Acme". One word in front may be the company. */
function withoutCompany(name: string): string {
  const [first] = name.split(/\s(?:[-–|@]|via)\s/);
  return /\S\s+\S/.test(first) ? first : name;
}

/**
 * A line without a name, by what `remove` does with one. The name is the whole
 * line, or a part of it: "Sam Example | Acme", "Dear Sam Example, your account".
 */
function withoutName(line: string, remove: (part: string) => string): string {
  const whole = remove(line);
  return whole !== line ? whole : line.split(/(\s[-–|]\s|,\s)/).map((part) => remove(part)).join("");
}

function people(...values: string[]): People {
  const text = values.map(decodeWords).join("; ").toLowerCase();
  const addresses = (text.match(ADDRESS) ?? []).map((address) => address.replace(/\+[^@]*/, ""));
  const isName = (part: string) => !/\S@|^\s*undisclosed/.test(part);
  // "Example, Sam" is one name, and "Sam Example, Kim Example" are two. An
  // address ends one, and an iPhone prints "Sam Example sam@example.com".
  const listed = text
    .replace(/[<([][^<([>)\]]*[>)\]]|\s[^\s@,;]+@[^\s@,;]+/g, (part) => (part.includes("@") ? ";" : " "))
    .split(/;+/)
    .flatMap((part) => [part, ...part.split(/,+/)]);
  const names = listed.filter(isName).flatMap((name) => [name, withoutCompany(name)]).map(nameIn);
  return { addresses: new Set(addresses), names: new Set(names.filter(Boolean)) };
}

const isKnown = (who: People) => who.addresses.size + who.names.size > 0;

/** Do they share someone? A name can be copied, so it counts only where one side has no address. */
function share(a: People, b: People): boolean {
  const by = a.addresses.size && b.addresses.size ? "addresses" : "names";
  return [...a[by]].some((who) => b[by].has(who));
}

/** The words of their names that say who they are. An initial doesn't, nor does "Support". */
const wordsOf = (who: People) => new Set(namesOf(who).flatMap((name) => name.split(" ")).filter((word) => word.length > 1 && !ROLE.test(word)));

/** May they be the same person? "Sam" may be Sam Example, and so may "s.example@example.com". */
function mayBeSame(a: People, b: People): boolean {
  const words = wordsOf(b);
  return [...wordsOf(a)].some((word) => words.has(word));
}

/**
 * Did this person write it, to somebody else? Its From has their name or a part
 * of it, "Sam" or "s.example@example.com". A scam may borrow that, and
 * "Australia Post" is nobody's.
 */
function isBy(who: People, sent: Sent): boolean {
  const theirs = [...who.names].flatMap((name) => name.split(" "));
  const isTheirs = (name: string) =>
    name.split(" ").every((word) => theirs.some((other) => (word.length > 1 ? other === word : other.startsWith(word))));
  const { names, addresses } = sent.from;
  return isKnown(sent.to) && !mayBeSame(sent.to, who) && !isImpostor(sent) && namesOf({ names, addresses: names.size ? new Set() : addresses }).some(isTheirs);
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
  /** Its own text, above what it quotes. */
  note: string[];
  /** Without them, the rest comes from what a screen shows, if from anything. */
  hasHeaders: boolean;
  /** Where that shows two people, the first may be the reader. */
  isSure: boolean;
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

/** A link, also where it is written "refund.example/pay" or a report took it out. */
const LINK = /https?:\/\/|\bwww\.|[a-z\d]\.[a-z]{2,24}\/\w|\[scam link removed\]/i;
/** What a scam needs its reader to have: a link, an address or a number to call or pay. */
const CONTACT = new RegExp(`${LINK.source}|@|\\d(?:[\\s().-]?\\d){6}`, "i");
/** How much of that a text has: 2 for a link, 1 for only an address or a number. */
const reach = (text: string) => (LINK.test(text) ? 2 : CONTACT.test(text) ? 1 : 0);

/** What an email may be: "legit", "a scam", "a real email or not", but not "real leather". */
const DOUBT =
  "(?:an? )?(?:(?:legit\\w*|scam\\w*|spam|phish\\w*|hoax)(?: \\w{1,20})?|real|genuine|fake|fraud\\w*|dodgy|suspicious)(?: (?:e-?mail|message|or|do|to you)\\b[^.!?\\n]{0,30})?";
/** What a scam goes on with where it asks by itself, "Is this a scam? No!". A friend may write "No idea". */
const ANSWER =
  "[?!\\s]*(?:(?:no|never|not at all|(?:of course|absolutely|definitely)(?: not)?)(?=[.!,]|$)|(?:yes|(?:it|this) is (?:not|no|real|genuine|legit)|we are|trust me|don['’]?t worry)\\b)";
/** What a friend asks about an email they pass on: "Is this real?", "Legit?", "not sure if this is a scam". */
const ASKS = new RegExp(
  "(?:(?:^|[,.!] )(?:(?:this|that|looks?|seems?) )?|\\b(?:is|are|was|does|do|if|think|reckon|could|can) (?:this|that|it|these)\\b[^.!?\\n]{0,30}?\\b)" +
    `${DOUBT}\\s?\\?(?!${ANSWER})|\\b(?:(?:is|was) this|if this is) ${DOUBT}[ \\t]*$`,
  "im",
);
const SCAM = "(?:scam|spam|phishing|hoax|fake|fraud|dodgy|suspicious)";
/** What people call an email, "Netflix Scam" or "Refund Email". */
const NOT_A_NAME = new RegExp(`\\b(?:${SCAM}|e-?mail|message)\\b`, "i");
/** All that someone types above an email they paste, where it isn't a question: "Got this today", "Netflix scam", "Please check this". */
const TELLS = new RegExp(
  "^\\s*(?:(?:hi|hello|hey)[,.!]?\\s+)?(?:(?:(?:i|just|have|i['’]ve) ){0,3}(?:got|received) (?:this|the following|another)(?: (?:one|e-?mail|message|today|yesterday|just now|this (?:morning|afternoon|evening|week)))*" +
    "|look (?:at this|what i got)|(?:(?:please|can you|could you) ){0,2}check(?: (?:this|out|one|e-?mail|message|for me|please))*" +
    `|(?:(?:this|it) (?:is|looks like|seems) )?(?:(?:an?|another|possible|obvious) )*(?:(?!not?\\b|never\\b)[^\\s.!?]+ )?${SCAM}(?: [^\\s.!?]+)?(?: (?:e-?mail|message|attempt|alert|received|i (?:got|received)))*)` +
    "(?: (?:from|in) [\\w ]{0,29}\\w)?[\\s.:!?]*$",
  "i",
);
/**
 * What a mail app adds to a message by itself, with no link but Microsoft's:
 * "Get Outlook for iOS", its name on paper, or a note about a first email.
 */
const APP_LINE = new RegExp(
  "^\\s*(?:outlook|(?:(?:get outlook for|sent from) [^.!?:<@\\d]{2,40}|(?:you|some people who received this message) don['’]t often get email from \\S{3,320} learn why this is important)" +
    "(?:\\s?<?https:\\/\\/(?:aka\\.ms|go\\.microsoft\\.com\\/fwlink)\\/[^\\s<>]{1,100}>?)?(?: for windows(?: 1[01])?)?\\.?)\\s*$", "i",
);

/** How many of the first lines may be what a screen shows above the text, and how long they get. */
const MAX_SHOWN = 10;
const MAX_SHOWN_WIDTH = 100;

/** "10:00 AM (1 hour ago)", "Tue, Jun 21, 2026" or "21 Jun". */
const WHEN = /^(?:\p{L}+[.,]{0,2} (?:\p{Lu}\p{L}+[.,]? )?)?(?=\d).*(?:\d:\d\d|\b20\d\d\b)|^(?:\d+ \p{L}+|\p{L}+\.? \d\d?)$/u;
/** "Sam Example", or nothing, and not "Your mailbox". */
const looksLikeName = (text: string) => /^(?:["']?\p{Lu}\S*(?:\s+|$)){0,5}$/u.test(text);
/** "me", "Sam Example, Kim" or "Sam Example <sam@example.com>", and not "avoid a fee". */
const looksLikeRecipients = (text: string) =>
  text.split(/[,;]/).map((who) => who.trim()).every((who) => /^(?:me|\S+@\S+|[^<>@]*<[^<>\s@]+@[^<>\s@]+>)$/.test(who) || looksLikeName(who));
/** "claim your prize, call now" has more small words than a name, or "undisclosed recipients". */
const looksLikeSentence = (text: string) => !text.includes("<") && text.split(/[,;]/).some((part) => (part.match(/(?:^|\s)\p{Ll}{3}/gu) ?? []).length > 2);

/** The text down to where someone signed it, with a name and perhaps their website. */
function aboveSignature(text: string): string {
  const lines = text.split("\n");
  const name = lines.findIndex((line) => line.trim() && looksLikeName(line.trim()));
  return lines.slice(0, name < 0 ? undefined : name).join("\n");
}

/**
 * What a paste without headers says of its own message. A mail program shows
 * the subject, "Pat Friend <pat@example.net>", a time and "to me" above the
 * text, each in its own layout. So this looks for such lines at the top, and
 * the text starts below the last. A long line or one with a link is text, and
 * so is any above that one that a screen wouldn't show.
 */
function shownAbove(lines: string[], end: number): Top & { recipients: number[] } {
  let subject = "", body = 0, inTitle = false, inBlock = false, isBelowSender = false, listAt = -1;
  const authors: string[] = [], to: string[] = [], recipients: number[] = [], shown = new Set<number>();
  for (let i = 0, seen = 0; i < end && seen < MAX_SHOWN; i++) {
    const line = lines[i].trim();
    if (APP_LINE.test(line)) continue;
    if (!line) {
      inTitle = inBlock = false;
      continue;
    }
    const isTitle = !seen++ && prefixOf(line) !== "";
    if ((line.length > MAX_SHOWN_WIDTH && !isTitle) || LINK.test(line)) break;
    // Names may stand right below the subject, with nothing to tell them by.
    if (isTitle) {
      inTitle = true;
      subject = line;
      shown.add(i);
    }
    const found = headerIn(line);
    // "To: claim your prize, call now" is the text, and so is the "A:" below a "Q:".
    const header = found && /^(?:To|Cc)$/.test(found.name) && looksLikeSentence(found.value) ? null : found;
    if (header?.name === "Subject") subject ||= header.value;
    // Outlook on the web has who it was sent to on lines of their own, below "To:".
    const isListed = i === listAt && !header && looksLikeRecipients(line);
    // The time may be on the same line. "Message-ID: <…>" is nobody.
    const author = header?.name === "From" ? header.value : isListed ? undefined : line.match(/^[^<>@:\t]*<[^<>\s@]+@[^<>\s@]+>(?=$|\s.*\d[:.]\d\d)/)?.[0];
    if (author) authors.push(author);
    inBlock ||= Boolean(author);
    // "to Sam Example" stands below the time, or the sender's address. Outlook has "To Sam Example" there, perhaps with the
    // subject between them but no blank line. Below one it is a heading, "To Claim Your Refund".
    const isTo = (isBelowSender && /^to \S/.test(line)) || (inBlock && /^(?:To|Cc) \p{Lu}/u.test(line));
    const isRecipient = isListed || (header ? /^(?:To|Cc)$/.test(header.name) : isTo && looksLikeRecipients(line.slice(3)));
    if (isRecipient) {
      recipients.push(i);
      to.push(header?.value ?? (isListed ? line : line.slice(3)));
      if (header?.value === "" || (isListed && /[@,;]/.test(line))) listAt = i + 1;
    }
    const isTime = WHEN.test(line);
    isBelowSender = isTime || Boolean(author) || /^\S+@\S+$/.test(line);
    const isMarked = Boolean(header || author || isRecipient) || /^you$/i.test(line);
    if (isMarked || inTitle) body = i + 1;
    if (isMarked || isTime || looksLikeName(line)) shown.add(i);
  }
  const [author = ""] = authors;
  const from = people(author);
  const note = lines.slice(0, end).filter((line, i) => i >= body || (line.trim() && !shown.has(i)));
  return { from, to: people(...to), subject, author, note, hasHeaders: false, isSure: authors.every((who) => share(people(who), from)), recipients };
}

/** What Gmail prints below whose mailbox it is and the subject. */
const COUNT = /^\d+ (?:messages?|nachricht(?:en)?|mensajes?|mensage(?:m|ns)|messaggi?o?|bericht(?:en)?)$/i;
/** "Refund Team <refund@evil.example>", and the time that may be on the same line. Without a name there are no brackets. */
const SENT_BY = /^([^<>]*<[^<>\s@]+@[^<>\s@]+>|[^<>\s@]+@[^<>\s@]+)(.*)$/;

/**
 * A page Gmail printed, as an email with headers, or "" where the text is none.
 * It starts with whose mailbox it is, the subject and "2 messages", and a
 * browser may print the time and a title above them. Then each message has who
 * sent it, when and to whom above its text. The first from someone else is the
 * one to look at.
 *
 * A scam can have all that in its text, "1 message" and somebody else's address.
 * So nothing else may stand at the top: what a screen shows above a scam has the
 * sender below the subject, or a time below the sender. And what is above the
 * message we name comes last, so none of it is lost.
 */
function printedPage(text: string): string {
  const lines = text.split("\n");
  const at = (i: number) => lines[i]?.trim() ?? "";
  const next = (from: number) => {
    let i = from;
    while (i < lines.length && !at(i)) i++;
    return i;
  };
  const top: string[] = [];
  let i = next(0);
  for (; i < lines.length && top.length < MAX_SHOWN && !COUNT.test(at(i)); i = next(i + 1)) top.push(at(i));
  const first = next(i + 1);
  // Firefox copies what the logo says as well, a tab before the owner.
  const above = top.flatMap((line) => line.split("\t")).map((cell) => cell.trim()).filter(Boolean);
  const ownerAt = above.findIndex((line) => SENT_BY.exec(line)?.[2] === "");
  const isPageTop = above.every((line, j) =>
    j < ownerAt ? WHEN.test(line) || /mail\b/i.test(line) : j === ownerAt || !(headerIn(line) || /^to \S/i.test(line) || (WHEN.test(line) && /\d:\d\d/.test(line))),
  );
  if (ownerAt < 0 || !isPageTop || !COUNT.test(at(i)) || !SENT_BY.test(at(first))) return "";
  const owner = above[ownerAt];

  const reader = people(owner);
  const others: { start: number; body: number; author: string; when: string; isNamesake: boolean }[] = [];
  for (i = first; i < lines.length; i = next(i + 1)) {
    const [, author, time = ""] = SENT_BY.exec(at(i)) ?? [];
    if (!author) continue;
    const timeAt = time.trim() ? i : next(i + 1);
    const when = time.trim() || at(timeAt);
    const from = people(author);
    if (WHEN.test(when) && !share(from, reader))
      others.push({ start: i, body: next(timeAt + 1), author, when, isNamesake: mayBeSame(from, reader) });
  }
  // The reader may write from a second address as "Sam", or a scam may use their name.
  const message = others.find(({ isNamesake }) => !isNamesake) ?? others[0];

  const subject = above[above.length - 1];
  const headers = new Map<string, string>(message ? [["From", message.author], ["Date", message.when]] : []);
  headers.set("Subject", subject === owner ? "" : subject);
  i = message?.body ?? first;
  for (let header = headerIn(at(i)); message && header && !headers.has(header.name); header = headerIn(at(i))) {
    headers.set(header.name, header.value);
    i = next(i + 1);
  }
  // With a list, the reader is in none of them.
  headers.set("To", [owner, headers.get("To")].filter(Boolean).join(", "));
  return [
    ...[...headers].map(([name, value]) => `${name}: ${value}`), "", ...lines.slice(i),
    "", ...above.filter((line) => line !== owner && line !== subject), ...(message ? lines.slice(first, message.start) : []),
  ].join("\n");
}

/** The message whose headers a paste starts with. */
interface Own {
  own?: QuotedMessage;
  /** Whose mailbox it was printed from, if that is on the page. */
  owner: People;
  /** What they wrote themselves, above it. */
  skipped: string[];
}

/**
 * Takes the message a paste starts with off its quotes, or none where somebody
 * wrote something above them.
 *
 * On paper there is one line right above the headers. Outlook prints the name of
 * whose mailbox it is. Others print the subject, which is not among the headers
 * then, or the same there, and a browser puts the time and the page's title over
 * it. Any other line, or one above a separator, is what somebody wrote.
 */
function takeOwn(lines: string[], quotes: QuotedMessage[]): Own {
  const none: Own = { owner: people(), skipped: [] };
  if (!quotes.length) return none;
  const [first] = quotes;
  const above = lines.slice(0, first.start).map((line) => line.trim()).filter((line) => line && !APP_LINE.test(line));
  if (!above.length) return { ...none, own: quotes.shift() };
  if (!headerIn(lines[first.start])) return none;

  const title = above[above.length - 1];
  const owner = NOT_A_NAME.test(title) ? people() : people(title);
  const { to, subject } = quotedAs(first);
  const hasSubject = first.headerLines.some((line) => line.startsWith("Subject:"));
  const isRecipient = share(to, owner) || namesOf(to).includes(nameIn(title));
  // "Refund Approved" looks like a name too, so without a Subject there must be nobody else it was sent to.
  const isName = looksLikeName(title) && /\s/.test(title) && (hasSubject ? subject !== title : !prefixOf(title) && !isKnown(to));
  // "Refund Team" may have signed there, and answered what the reader wrote.
  if (above.length === 1 && (isRecipient || isName) && !ROLE.test(title.toLowerCase())) {
    const theirs = quotes.findIndex((quote) => !isBy(owner, quotedAs(quote)));
    const own = quotes.splice(0, theirs < 0 ? quotes.length : theirs + 1)[Math.max(0, theirs)];
    if (theirs >= 0) return { own, owner, skipped: lines.slice(first.body, own.start) };
    own.headers.From = "";
    own.headerLines = own.headerLines.filter((line) => !/^(?:From|To|Cc):/.test(line));
    return { own, owner, skipped: [] };
  }

  const isTitle = hasSubject ? subject === title : !isRecipient;
  if (!isTitle || !above.every((line) => line.endsWith(title) || WHEN.test(line))) return none;
  if (!hasSubject) {
    first.headers.Subject = title;
    first.headerLines.push(`Subject: ${title}`);
  }
  return { ...none, own: quotes.shift() };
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
 * The subject may say so, or the line above the quote. Where neither does, it
 * takes a sender who gives themselves away, a friend who asks if it is real, or
 * a few words with nobody's name above them, which whoever pasted it typed.
 * Failing that, `text`, which the quoted author wrote, has to have more of what
 * a scam needs than the sender's `note`. That last one isn't enough without
 * headers: readers sign with a website too, and it is better to name nobody
 * than the reader. A message that was itself passed on is held to more, because
 * scams invent whole threads.
 */
function passesOn(sent: Sent, quoted: Sent, { isForwarded = false, isInner = false, hasHeaders = true, note = "", text = "" }): boolean {
  if (!isKnown(quoted.from) || share(quoted.from, sent.to) || isImpostor(sent)) return false;
  const prefix = prefixOf(sent.subject);
  if (prefix === "reply") return false;
  const wasSentIt = share(quoted.to, sent.from);
  if (isInner) return prefix === "forward" && (CONTACT.test(text) || !CONTACT.test(note)) && (!note || !isKnown(quoted.to) || wasSentIt);
  if (prefix === "forward") return true;
  // Only a whole list is ever passed what it was sent, and then the subject says so.
  if (isForwarded) return wasSentIt || !share(quoted.to, sent.to);
  if (isImpostor(quoted) || (!isKnown(sent.from) && TELLS.test(note))) return true;
  const asks = ASKS.exec(note);
  if (asks) {
    const end = asks.index + asks[0].length;
    return reach(text) >= reach(note.slice(0, end) + aboveSignature(note.slice(end)));
  }
  return hasHeaders && wasSentIt && isKnown(sent.to) && reach(text) > reach(note);
}

/** What the author of the message at `i` wrote, without the messages below it. */
const textOf = (lines: string[], quotes: QuotedMessage[], i: number) => lines.slice(quotes[i].body, quotes[i + 1]?.start).join("\n");

/** What the sender wrote, without what their mail app did. */
const noteOf = ({ note }: Top) => note.filter((line) => !APP_LINE.test(line)).join("\n");

/**
 * The quoted messages that were passed on, from the first to the original, by
 * index. Empty when the sender wrote the message themselves.
 */
function passedOn(top: Top, lines: string[], quotes: QuotedMessage[], forwarded: boolean): number[] {
  const chain: number[] = [];
  let sender: Sent = top;
  let note = noteOf(top);
  for (const [i, quote] of quotes.entries()) {
    const quoted = quotedAs(quote);
    const text = textOf(lines, quotes, i);
    // In a thread, the sender's own earlier messages may come first. One they
    // sent to themselves is a scam that borrowed their address.
    const isToThem = share(quoted.to, quoted.from) || share(quoted.to, sender.from);
    if (share(quoted.from, sender.from) && isKnown(quoted.to) && !isToThem) {
      note += `\n${text}`;
      continue;
    }
    const isInner = chain.length > 0;
    const isTold = forwarded && !isInner;
    if (!isTold && !passesOn(sender, quoted, { isForwarded: quote.forwarded, isInner, hasHeaders: top.hasHeaders, note, text })) break;
    chain.push(i);
    sender = quoted;
    note = text;
  }
  // A paste without headers has the sender's there, and nowhere else.
  if (!chain.length && !top.hasHeaders && top.isSure && quotes.length && share(quotedAs(quotes[0]).from, top.from)) chain.push(0);
  return chain;
}

const unquoted = (line: string) => line.replace(/^\s*>+\s?/, "");

/**
 * A paste with nothing in its blank lines, and none on top. Outlook copies a
 * space there, which nobody sees and which does not end the headers.
 */
const withBlankLines = (text: string) =>
  text.replace(/\u200b/g, "").split(/\r?\n/).map((line) => line.replace(/^\s+$/, "")).join("\n").replace(/^\n+/, "");

const LABEL = `^(${labelsOf("From", "Reply-To", "To", "Cc", "Date", "Subject")})[ \\t]`;
const LABELS = new RegExp(LABEL, "gim");
/** Three lines or more that each start with a label. */
const LABELLED = new RegExp(`(?:${LABEL}.*\\n){2,}${LABEL}.*$`, "gim");

/**
 * A paste with the colons that Outlook on the web leaves out: "From Refund Team
 * <refund@evil.example>", "Date …", "To …". A conversation has that for every
 * message, and nothing in it says which of them the reader wrote.
 */
function withColons(text: string): string {
  let found = 0;
  const labelled = text.replace(LABELLED, (block) => {
    const lines = block.replace(LABELS, "$1: ");
    const headers = lines.split("\n").map(headerIn);
    const has = (name: HeaderName, what: RegExp) => headers.some((header) => header?.name === name && what.test(header.value));
    // "From accounts@example.com", "To …" and a date may be a payment slip.
    if (!has("From", /<[^<>\s@]+@[^<>\s@]+>/) || !has("Date", /\d:\d\d/)) return block;
    found++;
    return lines;
  });
  return found === 1 ? labelled : text;
}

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
export function unwrapForwarded(input: string, options: UnwrapOptions = {}): UnwrappedEmail {
  // A paste may also start with the text, or with what a screen shows of an
  // email: names alone, or a blank line below every header. That has no source
  // to decode, and its headers are read as a quote's are.
  const isPasted = !options.forwarded && !isMailSource(input);
  const pasted = isPasted ? withColons(withBlankLines(input)) : input;
  // It may also be a source with a line above it. A link there is the email's
  // own text, and an email there may be quoting the rest.
  const below = isPasted ? sourceBelow(pasted) : null;
  if (below && !LINK.test(below.above) && !quotedMessages(emailLines(below.above)).length)
    return { ...unwrapForwarded(below.source), above: below.above };
  const printed = isPasted ? printedPage(pasted) : "";
  const raw = printed || pasted;
  const isSource = Boolean(options.forwarded) || isMailSource(raw);
  const { headerBlock } = splitHeadersBody(raw);
  // A redirect (bounce) re-sends the original with its headers intact and
  // records the redirector in Resent-* headers, so the top level IS the scam.
  const forwarded = Boolean(options.forwarded) && !/^resent-(from|sender)\s*:/im.test(headerBlock);
  const { plain, html } = isSource ? textParts(raw) : { plain: raw, html: "" };
  // Links are kept as their hrefs: this text is analysed, not displayed.
  const text = plain.trim() ? plain : htmlToText(html, "keep");
  const lines = emailLines(text);
  const quotes = quotedMessages(lines);
  const { own, owner, skipped }: Own = isSource ? { owner: people(), skipped: [] } : takeOwn(lines, quotes);
  const sent = own ? quotedAs(own) : topMessage(headerBlock);
  const end = quotes[0]?.start ?? lines.length;
  const top: Top = own || isSource ? { ...sent, note: lines.slice(own?.body, end), hasHeaders: isKnown(sent.from), isSure: true } : shownAbove(lines, end);
  // Whoever forwards an email to us needs no telling that they did.
  const passedBy = (author: string, ...others: string[]) =>
    [...new Set([forwarded ? "" : top.author, ...others].filter(Boolean).map(shownAs))].filter((who) => who !== shownAs(author));

  const attachment = findRfc822(raw);
  const attached = topMessage(splitHeadersBody(attachment).headerBlock);
  if (attachment && (forwarded || passesOn(top, attached, { isForwarded: true })))
    return {
      raw: attachment, markup: textParts(attachment).html, source: "attachment",
      forwardedBy: passedBy(attached.author), readers: [top.from, top.to], above: "", isEmail: true,
    };

  // Does a separator or anything else say that whoever forwards it to us did not
  // write the first quote? What a scam pasted into a new email quotes has none.
  const isMarked =
    quotes.length > 0 &&
    (!headerIn(lines[quotes[0].start]) || passesOn(top, quotedAs(quotes[0]), { note: noteOf(top), text: textOf(lines, quotes, 0) }));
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
    // the forwarder's client marks the first one, so a marker the scam planted
    // comes after it. Start there even where the first message is the
    // forwarder's own, since a scam can use their address. Where nothing marks
    // it, the text above may be the scam's, so that stays.
    //
    // In any other, leave out only the headers of those who passed it on.
    //
    // The original still leads, so header parsing — which reads the FIRST
    // header block — sees its headers. For the same reason the whole HTML part
    // goes to tracking, unless there is a forwarder's to keep out.
    const passed = chain.length ? quotes.slice(0, last) : [];
    const above =
      !chain.length ? []
      : forwarded ? lines.slice(isMarked ? quotes[0].start : 0, original.start)
      : [top.note, ...passed.map((quote, i) => lines.slice(quote.body, quotes[i + 1].start))].flat();
    return {
      raw: [original.headerLines, body, above, skipped].map((part) => part.join("\n").trim()).filter(Boolean).join("\n\n"),
      markup: forwarded && isMarked ? quotedMarkup(html, shownAs(original.headers.From)) : html,
      source: "inline",
      forwardedBy: passedBy(original.headers.From, ...chain.map((i) => quotes[i].headers.From)),
      readers: [owner, ...[top, ...passed.map(quotedAs)].flatMap(({ from, to }) => [from, to])],
      above: "",
      isEmail: true,
    };
  }

  if (forwarded) {
    // Nothing in it was written by anyone else. Analyse what they sent us — the
    // decoded body, or the message of their own that they quote — and nothing
    // about them. It may be a scam that used their address, so its subject counts.
    const theirs = isMarked
      ? [...quotes[0].headerLines.filter((line) => line.startsWith("Subject:")), "", ...lines.slice(quotes[0].body).map(unquoted)].join("\n")
      : text;
    return { raw: theirs.trim(), markup: html, source: "body", forwardedBy: [], readers: [], above: "", isEmail: true };
  }

  return {
    // A paste may have its text right above the headers of what it quotes. With
    // a blank line there, nobody takes them for its own.
    raw: !isSource && quotes.length && lines[end - 1] ? [...lines.slice(0, end), "", ...lines.slice(end)].join("\n") : raw,
    markup: html,
    source: "toplevel",
    forwardedBy: [],
    readers: [],
    above: "",
    isEmail: isSource || printed !== "" || quotes.length > 0 || headerValue(headerBlock, "from").includes("@"),
  };
}

const GREETINGS =
  "dear|hello|hi|hey|g['’]day|good (?:day|morning|afternoon|evening)|attention|attn|bonjour|bonsoir|cher|chère|hallo|guten (?:tag|morgen|abend)|lieber?|sehr geehrter?" +
  "|hola|buenos días|buenas tardes|(?:estimad|prezad)[oa](?:/a|\\(a\\))?|olá|bom dia|boa tarde|car[oa]|ciao|buongiorno|gentile|egregi[oa]|beste|geachte";
/**
 * A line in parts: a label or a greeting, a name, an address and the rest. The
 * name ends where a bracket opens or the line does: "From: Sam Example", "Dear
 * Sam Example,", "Sam Example <sam@example.com> 9:00 AM".
 */
const PERSON = new RegExp(
  `^([>\\s]*(?:[^<>@:]{1,30}:\\s|(${GREETINGS})\\s)?)((?:\\s*[^\\s<>@([])*)(\\s*[<([][^\\s<>()[\\]@]+@[^\\s<>()[\\]@]+[>)\\]])?(.*)$`, "is",
);
/** The name in front of an address, "On 21 June at 1:00 AM Sam Example <sam@example.com> wrote:". */
const NAMED =
  /(^|[\s,("'>])((?:(?![AP]M\s)\p{Lu}[\p{L}\p{M}'’.-]{0,40}\s{1,3}){0,4}\p{Lu}[\p{L}\p{M}'’.-]{0,40})["']?\s{0,3}<([^\s<>@]{1,64}@[^\s<>@]{1,255})>/gu;
/** A mailbox or a team, "Accounts Payable", and nobody's name. */
const ROLE =
  /\b(?:accounts?|admin|billing|client|customer|department|desk|enquiries|finance|help|helpdesk|hr|info|inquiries|mail|office|orders|payable|payroll|reception|receivable|sales|services?|staff|support|team)\b/;
/** Whoever reads it, "Dear PayPal Customer". Some of these are names as well. */
const ANYBODY = /^(?:applicant|candidate|client|customer|holder|member|owner|participant|recipient|resident|subscriber|taxpayer|tenant|user|winner)$/;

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
 * In a paste without headers `headerBlock` names nobody, and the text may start
 * with what a screen shows, down to the reader's name. `others` read it too,
 * and its headers don't say so.
 */
export function markQuotes(headerBlock: string, text: string, others: People[] = []): string {
  const lines = emailLines(text);
  const quotes = quotedMessages(lines);
  const top = topMessage(headerBlock);
  const shown = isKnown(top.from) || isKnown(top.to) || top.subject ? undefined : shownAbove(lines, quotes[0]?.start ?? lines.length);
  const sent = shown ?? top;
  const quoted = quotes.map((quote) => ({ quote, ...quotedAs(quote) }));
  // Where nothing tells, the message may be the reader's.
  const isAnswer =
    shown && quotes.length
      ? !passesOn(shown, quoted[0], { isForwarded: quotes[0].forwarded, hasHeaders: false, note: noteOf(shown), text: textOf(lines, quotes, 0) })
      : prefixOf(sent.subject) === "reply";
  const answered = quoted.find(({ from, to }) => !share(from, sent.from) && (isAnswer || (!isKnown(sent.to) && share(to, sent.from))));
  const readers = [sent.to, ...others, ...(answered ? [answered.from] : [])];
  // Some scams are sent to their own sender, and to everybody else unseen.
  const isReader = (who: People) => !share(who, sent.from) && readers.some((reader) => share(who, reader));

  const names = new Set(readers.flatMap(namesOf));
  // Where "To" is a bare address, what they wrote may have their name above it.
  for (const [, , name, address] of text.matchAll(NAMED)) if (isReader(people(address))) names.add(nameIn(name));
  for (const name of namesOf(sent.from)) names.delete(name);
  // "Dear Sam Example" is who "sam@example.com" is, and 'Sam "Sammy" Example' signs as Sam Example.
  const words = new Set(readers.flatMap((reader) => [...wordsOf(reader)]));
  for (const word of wordsOf(sent.from)) words.delete(word);
  const mayBeReader = (name: string, isGreeted: boolean) => {
    const parts = nameIn(name).split(" ").filter((word) => word.length > 1);
    const others = parts.filter((word) => !words.has(word));
    const areTheirs = isGreeted ? others.length < parts.length && !others.some((word) => ANYBODY.test(word)) : parts.length > 1 && !others.length;
    return areTheirs && parts.length < 4 && looksLikeName(name.trim());
  };
  // PayPal may write to "paypal@example.com", and sign as "Customer Service" to customer.service@example.com. In a greeting either is the reader.
  const mayBeSender = (name: string) => ROLE.test(name) || (!name.includes(" ") && !readers.some((reader) => reader.names.has(name)));
  const withoutReader = (part: string) => {
    const [, start, greeting, name, address, rest] = part.match(PERSON)!;
    const who = nameIn(name);
    const isNamed = names.has(who) ? greeting || !mayBeSender(who) : mayBeReader(name, Boolean(greeting));
    // The scrubber takes out a bare address, and needs all of it.
    const isTheirs = rest[0] !== "@" && (isNamed || (address && looksLikeName(name) && isReader(people(name + address))));
    return isTheirs ? `${start}[recipient removed]${rest}` : part;
  };
  const marked = lines.map((line) =>
    withoutName(line, withoutReader).replace(NAMED, (match, before: string, _name, address: string) => (isReader(people(address)) ? `${before}[recipient removed]` : match)),
  );
  for (const { quote, from, author } of quoted.reverse()) {
    const [first, last] = quote.author;
    marked.splice(first, last - first + 1, `${lines[first].match(/^[>\s]*/)![0]}Quoted from: ${isReader(from) ? "[recipient removed]" : author}`);
  }
  for (const i of shown?.recipients ?? []) marked[i] = `${lines[i].match(/^(?:[^:]*:|\s*(?:to|cc)\b)/i)?.[0] ?? ""} [recipient removed]`.trimStart();
  return marked.some((line, i) => line !== lines[i]) ? marked.join("\n") : text;
}
