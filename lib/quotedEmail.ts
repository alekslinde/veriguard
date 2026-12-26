// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Finds the messages quoted in an email's text.
//
// A mail program puts one there when someone replies or forwards: often a
// separator ("-----Original Message-----"), then the quoted message's headers
// ("From: …", "Sent: …"), then its text. Whether that was a reply or a forward
// is for forwardedEmail.ts to say.
//
// Programs write the headers in the user's language, bold as "*From:*", with a
// blank line after each, wrapped, or run together on one line. This reads all
// of them and gives them back under their English names.
//
// Works through the lines once, looking a fixed number of them ahead, so its
// cost grows no faster than the input. Anyone can send us that input.

/** What each header is called in the languages mail programs write it in. A space there may be a hyphen. */
const HEADER_LABELS = {
  From: ["from", "de", "expéditeur", "remitente", "von", "da", "mittente", "van", "afzender"],
  "Reply-To": [
    "reply to", "répondre à", "antwort an", "responder a", "responder para", "rispondi a", "antwoord aan", "antwoord naar",
  ],
  To: ["to", "à", "pour", "destinataire", "an", "para", "destinatario", "a", "aan", "ontvanger"],
  Cc: ["cc", "copie à", "kopie", "kopie (cc)", "copia", "cópia"],
  Date: [
    "date", "sent", "envoyé", "gesendet", "datum", "enviado", "enviado el", "enviada", "enviada em", "fecha", "data",
    "inviato", "inviato il", "verzonden",
  ],
  Subject: ["subject", "objet", "sujet", "betreff", "asunto", "assunto", "oggetto", "ogg", "onderwerp"],
};
export type HeaderName = keyof typeof HEADER_LABELS;
const NAMES = Object.keys(HEADER_LABELS) as HeaderName[];

const alternatives = (labels: string[]) =>
  labels.map((label) => label.replace(/[\\()]/g, "\\$&").replace(/ /g, "[ -]")).join("|");
/** What these headers are called, as alternatives for a regex. */
export const labelsOf = (...names: HeaderName[]) => alternatives(names.flatMap((name) => HEADER_LABELS[name]));

const ENGLISH = new Map(NAMES.flatMap((name) => HEADER_LABELS[name].map((label) => [label, name] as const)));

// "From: x", "> From : x", "*From:* x", "*From: *x", "*From*: x"
const HEADER = new RegExp(`^[>\\s]*\\*{0,2}(${labelsOf(...NAMES)})\\*{0,2}\\s?:\\s*\\*{0,2}\\s*(.*)$`, "is");
// Headers a quote may carry that nothing here reads. Kept, because the
// read-receipt ones matter to tracking analysis.
const OTHER_HEADER = /^[>\s]*(?:x-[\w-]+|disposition-notification-to|return-receipt-to)\s?:/i;

const FORWARDED =
  "forwarded message|message transféré|message transmis|message réexpédié|weitergeleitete nachricht|mensaje reenviado|mensagem (?:re)?encaminhada|messaggio inoltrato|doorgestuurd bericht";
const ORIGINAL =
  "original message|message d['’]origine|(?:message|courriel) original|courriel initial|ursprüngliche nachricht|original-?nachricht|(?:mensaje|correo) original|mensagem original|messaggio originale|oorspronkelijke? bericht|origineel bericht";
const BEGIN =
  "begin forwarded message|début du message (?:réexpédié|transféré)|anfang der weitergeleiteten nachricht|inicio del mensaje reenviado|início da mensagem (?:re)?encaminhada|inizio (?:del )?messaggio inoltrato|begin doorgestuurd bericht";
// Starts at the first of a run of dashes, or a failed match would be retried
// from every dash of a long one.
const SEPARATOR = new RegExp(`(^|[^-=])[-=]{2,}\\s*(?:(${FORWARDED})|${ORIGINAL})\\s*[-=]{2,}|(${BEGIN})\\s?:`, "i");
// Outlook draws a line, and Orange writes "Message du 21/12/26 09:00".
const RULE = /^[>\s]*(?:_{8,}\s*$|message du \d{1,2}\/\d)/i;

/**
 * Where the text has the line a mail program puts above a quoted message, and
 * whether it says "forwarded". "Original Message" goes above replies too.
 */
export function separatorIn(text: string): { start: number; end: number; forwarded: boolean } | null {
  const m = SEPARATOR.exec(text);
  if (!m) return null;
  return { start: m.index + (m[1]?.length ?? 0), end: m.index + m[0].length, forwarded: Boolean(m[2] || m[3]) };
}

export interface QuotedMessage {
  /** The first line of it: its separator, else its first header. */
  start: number;
  /** The first line of its text. */
  body: number;
  /** The first and last line of the header that names its author. */
  author: [number, number];
  /** Its headers by English name, "" where it has none. */
  headers: Record<HeaderName, string>;
  /** The same as email header lines, with the ones nothing here reads. */
  headerLines: string[];
  /** Whether its separator calls it forwarded. */
  forwarded: boolean;
}

/** An address as "<x@y>" once, where programs also write "[mailto:x@y]". */
function plainAddress(value: string): string {
  return value
    .replace(/(^|[\s<>[\]"])([^\s<>[\]"@]{1,64}@[^\s<>[\]"@]{1,255})\s?(?:<mailto:\2>|\[mailto:\2\]|mailto:\2(?![\w.-]))/gi, "$1$2")
    .replace(/[<[]mailto:([^\s<>[\]]{1,320})[>\]]/gi, "<$1>")
    .replace(/\*{1,2}$/, "")
    .trim();
}

interface Header {
  name: HeaderName;
  value: string;
}

/** The header this line is, whatever language it is in. */
export function headerIn(line: string): Header | null {
  const m = line.normalize("NFC").match(HEADER);
  return m ? { name: ENGLISH.get(m[1].toLowerCase().replace(/-/g, " "))!, value: plainAddress(m[2]) } : null;
}

// Where one header runs into the next: "<x@y.example>To: …Sent: …Subject: …".
// One of a single letter needs a gap or a time in front, or "USA: " would be one.
const CAPITALISED = [...ENGLISH.keys()].filter((label) => label.length > 1).map((label) => label[0].toUpperCase() + label.slice(1));
const NEXT_HEADER = new RegExp(`(?:${alternatives(CAPITALISED)}|Reply-To|([>\\s\\d])[AÀ])\\*? ?:\\*?(?=\\s)`, "gu");

/** How many lines a long list of recipients is followed over. */
const MAX_WRAP = 10;
/** Rich text turned into plain has up to this many blank lines after every header. */
const MAX_BLANK = 2;
const isBlank = (line: string) => !/[^>\s]/.test(line);
const withoutMarks = (line: string) => line.replace(/^[>\s]+/, "");

/**
 * One line per header, where a message's line breaks were lost.
 *
 * Whoever sent it chose the name in front of their address, and that may be
 * "PayPal Date: 1/12". So the last of two counts, and a Cc or Reply-To between
 * a name and its address is part of the name.
 */
function splitHeaders(line: string): string[] {
  const found = [...line.matchAll(NEXT_HEADER)].map(({ 0: match, 1: gap = "", index }) => [headerIn(match.slice(gap.length))!.name, index + gap.length] as const);
  const first = found[0]?.[0];
  const rest = new Map(found.filter(([name]) => name !== first));
  if (first !== "Date" && !rest.has("Date")) return [line];
  const cuts = [...rest].sort(([, a], [, b]) => a - b);
  while (first === "From" && /^(?:Cc|Reply-To)$/.test(cuts[0]?.[0]) && !line.slice(0, cuts[0][1]).includes("<")) cuts.shift();
  return [0, ...cuts.map(([, at]) => at)].map((at, i) => line.slice(at, cuts[i]?.[1]));
}

/** Does another header follow within a few lines, with no blank one between? */
function headerBelow(lines: string[], headers: (Header | null)[], from: number, seen: Set<HeaderName>): boolean {
  for (let i = from; i < from + MAX_WRAP && i < lines.length && !isBlank(lines[i]); i++) {
    const next = headers[i];
    if (next) return !seen.has(next.name);
  }
  return false;
}

/** The headers that start on line `first`, which is one. `headers` has what each line is. */
function readHeaders(lines: string[], headers: (Header | null)[], first: number) {
  const found: { name: HeaderName; parts: string[]; lines: [number, number] }[] = [];
  const other: string[] = [];
  const seen = new Set<HeaderName>();
  let blanksBetween = false;
  let i = first;
  for (; i < lines.length; i++) {
    if (isBlank(lines[i])) {
      // After the first header is where rich text shows; from a later one a
      // blank line is the end.
      let next = i;
      while (next < i + MAX_BLANK && isBlank(lines[next])) next++;
      if (!headers[next] || !(blanksBetween || found.length === 1)) break;
      blanksBetween = true;
      i = next;
    }
    const header = headers[i];
    if (header) {
      // The same header again belongs to the next message.
      if (seen.has(header.name)) break;
      seen.add(header.name);
      found.push({ name: header.name, parts: [header.value], lines: [i, i] });
    } else if (OTHER_HEADER.test(lines[i])) {
      other.push(withoutMarks(lines[i]));
    } else {
      // The rest of a long value, or already the text.
      const { parts, lines: range } = found[found.length - 1];
      if (!/(?:^|[,;<])$/.test(parts[parts.length - 1]) && !headerBelow(lines, headers, i, seen)) break;
      parts.push(withoutMarks(lines[i]).trim());
      range[1] = i;
    }
  }
  return {
    found: found.map(({ parts, ...header }) => ({ ...header, value: plainAddress(parts.join(" ")) })),
    other,
    end: i,
  };
}

const hasText = (part: string) => /[^>\s*]/.test(part);

/** The text's lines, with every separator and every header on its own. */
export function emailLines(text: string): string[] {
  const lines = text.split(/\r?\n/).flatMap((line) => {
    const separator = separatorIn(line);
    if (!separator) return [line];
    const before = line.slice(0, separator.start);
    const rest = line.slice(separator.end);
    return [
      ...(hasText(before) ? [before] : []),
      before.match(/^[>\s]*/)![0] + line.slice(separator.start, separator.end),
      ...(hasText(rest) ? [rest] : []),
    ];
  });
  const headers = lines.map(headerIn);
  const isDate = ({ name }: { name: HeaderName }) => name === "Date";
  let blockEnd = 0;
  return lines.flatMap((line, i) => {
    const header = headers[i];
    if (!header || i < blockEnd) return [line];
    // Where the date has a line of its own, so has every other header, whatever
    // the sender put in their name.
    const { found, end } = readHeaders(lines, headers, i);
    if (found.some(isDate)) blockEnd = end;
    const mayRunOn = header.name === "From" || separatorIn(lines[i - 1] ?? "");
    return mayRunOn && !found.slice(1).some(isDate) ? splitHeaders(line) : [line];
  });
}

/** Every quoted message in the text, in the order they come. */
export function quotedMessages(lines: string[]): QuotedMessage[] {
  const headers = lines.map(headerIn);
  const quotes: QuotedMessage[] = [];
  let separator: { line: number; forwarded: boolean } | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (isBlank(lines[i])) continue;
    const above = separatorIn(lines[i]);
    if (above || RULE.test(lines[i])) {
      separator = { line: i, forwarded: Boolean(above?.forwarded) };
      continue;
    }
    if (headers[i]) {
      const { found, other, end } = readHeaders(lines, headers, i);
      const get = (name: HeaderName) => found.find((h) => h.name === name);
      const author = get("From");
      // Without a separator it takes more to be sure: "From: Sydney", "To:
      // Melbourne" and a date are a ticket.
      if (author && (separator || (get("Date") && (get("Subject") || author.value.includes("@"))))) {
        let body = end;
        while (body < lines.length && isBlank(lines[body])) body++;
        quotes.push({
          start: separator?.line ?? i,
          body,
          author: author.lines,
          headers: Object.fromEntries(NAMES.map((name) => [name, get(name)?.value ?? ""])) as Record<HeaderName, string>,
          headerLines: [...found.map((h) => `${h.name}: ${h.value}`), ...other],
          forwarded: Boolean(separator?.forwarded),
        });
        i = end - 1;
      }
    }
    separator = null;
  }
  return quotes;
}
