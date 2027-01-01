// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The small slice of MIME that forwarded-email handling needs: split headers
// from body, walk multipart containers, undo Content-Transfer-Encoding, and
// turn an HTML part into readable text.
//
// Shared by forwardedEmail.ts (which must find the forward marker in a body
// the mail client base64- or quoted-printable-encoded) and emailDistiller.ts
// (which shows that body to a human). Before they shared it, only the
// distiller decoded, so a forward whose text part was base64 — the default for
// non-ASCII mail in most clients — hid its marker, and the unwrapper fell back
// to analysing the forwarder instead of the scam.
//
// Pure string work, no MIME library — auditable on one screen.

// Pull a header value (first occurrence), unfolding continuation lines.
export function headerValue(headerBlock: string, name: string): string {
  const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, " ");
  const re = new RegExp(`^${name}\\s*:\\s*(.*)$`, "im");
  return unfolded.match(re)?.[1].trim() ?? "";
}

// Decode the "=?utf-8?B?UmU6IFJlZnVuZA==?=" form (RFC 2047) a header takes when
// it is not plain ASCII. A word it cannot decode is left as it is.
export function decodeWords(value: string): string {
  return value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?([\w-]{1,40})\?([bq])\?([^?\s]{0,1000})\?=/gi, (word, charset: string, encoding: string, text: string) => {
      try {
        const bytes = /b/i.test(encoding)
          ? atob(text)
          : text.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
        return new TextDecoder(charset).decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
      } catch {
        return word;
      }
    });
}

// Split a raw email into its header block and body at the first blank line,
// accounting for the CRLF-or-LF separator length.
export function splitHeadersBody(raw: string): { headerBlock: string; body: string } {
  const idx = raw.search(/\r?\n\r?\n/);
  if (idx === -1) return { headerBlock: raw, body: "" };
  const sepLen = raw.slice(idx).match(/^\r?\n\r?\n/)?.[0].length ?? 2;
  return { headerBlock: raw.slice(0, idx), body: raw.slice(idx + sepLen) };
}

// A line of a header block: a header, the rest of one, or the line a mailbox
// file puts above each message. "https://…" is none of these.
const HEADER_LINE = /^(?:[\w-]+\s*:(?!\/\/)|[ \t]+\S|From )/;

/** Does the text start with a header, and not with what somebody wrote? */
export const startsWithHeader = (text: string) => HEADER_LINE.test(text);

// Is this the source of an email: its headers, a blank line, and then its text?
// What people copy from a screen may have a From line too, but with text above
// it or right below its headers.
export function isMailSource(raw: string): boolean {
  const { headerBlock } = splitHeadersBody(raw);
  if (headerValue(headerBlock, "content-type")) return true;
  const lines = headerBlock.split(/\r?\n/);
  return lines.length > 1 && lines.every((line) => HEADER_LINE.test(line)) && headerValue(headerBlock, "from").includes("@");
}

// The source of an email that stands below other text, and that text: a line
// somebody typed, or the table Gmail shows above it. A From next to a
// Content-Type is what tells it from an email another one quotes. Blank lines
// have to be empty.
export function sourceBelow(text: string): { above: string; source: string } | null {
  const lines = text.split("\n");
  for (let i = 0, start = 0, hasType = false; i <= lines.length; i++) {
    if (HEADER_LINE.test(lines[i] ?? "")) {
      hasType ||= /^content-type\s*:/i.test(lines[i]);
      continue;
    }
    if (hasType && !lines[i] && headerValue(lines.slice(start, i).join("\n"), "from").includes("@"))
      return { above: lines.slice(0, start).join("\n").trim(), source: lines.slice(start).join("\n") };
    start = i + 1;
    hasType = false;
  }
  return null;
}

// Strip the boundary parameter out of a Content-Type value, honouring optional
// quoting: boundary="..." or boundary=...
export function boundaryOf(contentType: string): string {
  const m =
    contentType.match(/boundary\s*=\s*"([^"]+)"/i) ||
    contentType.match(/boundary\s*=\s*([^\s;]+)/i);
  return m ? m[1] : "";
}

// Split a multipart body into its parts, each as raw text (own headers + body).
export function multipartParts(body: string, boundary: string): string[] {
  return body
    .split(`--${boundary}`)
    .map((p) => p.replace(/^\r?\n/, "").replace(/\r?\n--\s*$/, ""))
    .filter((p) => p.trim() && p.trim() !== "--");
}

// The text in a part's bytes. Most mail is UTF-8, whatever it calls itself, so
// the charset it names counts only where that fails: Outlook in French or
// German still writes windows-1252.
function decodeText(bytes: Uint8Array, charset: string): string {
  for (const [label, fatal] of [["utf-8", true], [charset, false]] as const) {
    try {
      return new TextDecoder(label, { fatal }).decode(bytes);
    } catch {
      // Not UTF-8, or a charset nobody knows: try the next.
    }
  }
  return new TextDecoder().decode(bytes);
}

// Decode quoted-printable: "=3D" → "=", soft line breaks ("=" at end of line)
// removed, "=XX" hex escapes → their byte.
function decodeQuotedPrintable(input: string, charset: string): string {
  // Soft line breaks: an "=" immediately before CRLF/LF is a wrap, not content.
  // The rest is ASCII, unless someone pasted the text they see below the headers.
  // A text cut off at the size limit can end in one, with no line after it.
  const encoded = new TextEncoder().encode(input.replace(/=(?:\r?\n|$)/g, ""));
  const bytes: number[] = [];
  for (let i = 0; i < encoded.length; i++) {
    const hex = encoded[i] === 0x3d ? String.fromCharCode(encoded[i + 1], encoded[i + 2]) : "";
    if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(encoded[i]);
    }
  }
  return decodeText(new Uint8Array(bytes), charset);
}

// Decode a part body according to its Content-Transfer-Encoding header value.
export function decodeBody(body: string, encoding: string, charset = ""): string {
  const enc = encoding.trim().toLowerCase();
  if (enc === "quoted-printable") return decodeQuotedPrintable(body, charset);
  if (enc === "base64") {
    // Whitespace isn't valid base64 input; strip the MIME line wrapping.
    const clean = body.replace(/\s+/g, "");
    // A part cut off by the size limit ends mid-quantum, which atob rejects.
    // Retry on the whole 4-character groups so the text that did arrive still
    // decodes; a complete body is always whole groups and never needs it.
    for (const candidate of [clean, clean.slice(0, clean.length - (clean.length % 4))]) {
      try {
        return decodeText(Uint8Array.from(atob(candidate), (c) => c.charCodeAt(0)), charset);
      } catch {
        // fall through to the next candidate
      }
    }
    return body;
  }
  return body; // 7bit / 8bit / binary / absent — already text
}

const QUOTED_PRINTABLE = /^content-transfer-encoding\s*:\s*quoted-printable/i;

/**
 * The same source with its quoted-printable parts decoded where they stand.
 *
 * That encoding wraps a line anywhere, with "=" at the end, and a link is cut in
 * two there: "https://www.=" was scored and shown as a link of its own. Headers
 * and the other parts are left as they came, and so is a source without any.
 */
export function decodeInPlace(source: string): string {
  const lines = source.split("\n");
  if (!lines.some((line) => QUOTED_PRINTABLE.test(line))) return source;
  const boundaries = new Set([...source.matchAll(/\bboundary\s*=\s*(?:"([^"\r\n]+)"|([^\s;"]+))/gi)].map((m) => `--${m[1] ?? m[2]}`));
  const isBoundary = (line: string) => {
    const end = line.trimEnd();
    return boundaries.has(end) || (end.endsWith("--") && boundaries.has(end.slice(0, -2)));
  };

  const out: string[] = [];
  for (let i = 0, isEncoded = false; i < lines.length; i++) {
    out.push(lines[i]);
    if (isBoundary(lines[i])) isEncoded = false;
    else if (QUOTED_PRINTABLE.test(lines[i])) isEncoded = true;
    else if (isEncoded && !lines[i].trim()) {
      let end = i + 1;
      while (end < lines.length && !isBoundary(lines[end])) end++;
      // The charset is not looked up: this is UTF-8 in nearly all mail, and
      // `textParts` reads the rest.
      if (end > i + 1) out.push(decodeQuotedPrintable(lines.slice(i + 1, end).join("\n"), ""));
      isEncoded = false;
      i = end - 1;
    }
  }
  return out.join("\n");
}

// Every helper from here to htmlToText scans with indexOf and gives up at the
// first missing terminator, so each runs in one pass over its input. The
// regexes they replace — `<a\b[^>]*?…>([\s\S]*?)<\/a>`, `<style[\s\S]*?<\/style>`,
// `<[^>]+>`, `[ \t]+\n` — restart a full scan from every opening they fail to
// close. On 40KB of unclosed `<a href=` the anchor pattern alone took 83s, and
// this runs on hostile mail up to 1MB, on the server and on paste.

// Whether `lower[i]` ends a tag name: whitespace, "/", ">" or end of input.
// Stops "<a" matching "<abbr" and "<head" matching "<header".
function endsTagName(lower: string, i: number): boolean {
  const c = lower[i];
  return c === undefined || c === ">" || c === "/" || c === " " || c === "\t" || c === "\n" || c === "\r";
}

// Drop every span from `open` through the next `close`, inclusive. `open` is a
// lowercase literal; when it is a tag opener ("<style") it must end the tag
// name. An opener with no close ends the scan and keeps the rest as it is.
function dropSpans(s: string, open: string, close: string): string {
  const lower = s.toLowerCase();
  const tag = open.startsWith("<") && /[a-z]$/.test(open);
  let out = "";
  let pos = 0;
  for (;;) {
    const at = lower.indexOf(open, pos);
    if (at === -1) break;
    if (tag && !endsTagName(lower, at + open.length)) {
      out += s.slice(pos, at + open.length);
      pos = at + open.length;
      continue;
    }
    const end = lower.indexOf(close, at + open.length);
    if (end === -1) break;
    out += s.slice(pos, at);
    pos = end + close.length;
  }
  return out + s.slice(pos);
}

// Replace each <a …>text</a> with `render(text, href)`. An anchor left
// unclosed ends the scan; the tag stripper removes what remains of it.
function replaceAnchors(s: string, render: (text: string, href: string) => string): string {
  const lower = s.toLowerCase();
  let out = "";
  let pos = 0;
  for (;;) {
    const open = lower.indexOf("<a", pos);
    if (open === -1) break;
    if (!endsTagName(lower, open + 2)) {
      out += s.slice(pos, open + 2);
      pos = open + 2;
      continue;
    }
    const tagEnd = lower.indexOf(">", open);
    if (tagEnd === -1) break;
    const close = lower.indexOf("</a", tagEnd);
    if (close === -1) break;
    const closeEnd = lower.indexOf(">", close);
    // One opening tag, bounded by its own ">": the match cannot run past it.
    const href = s.slice(open, tagEnd).match(/\bhref\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? "";
    out += s.slice(pos, open) + render(s.slice(tagEnd + 1, close), href);
    pos = closeEnd === -1 ? s.length : closeEnd + 1;
  }
  return out + s.slice(pos);
}

// Remove every <…> tag. A "<" with no ">" after it ends the scan, keeping the
// rest as text.
function stripTags(s: string): string {
  let out = "";
  let pos = 0;
  for (;;) {
    const open = s.indexOf("<", pos);
    if (open === -1) break;
    const close = s.indexOf(">", open + 1);
    if (close === -1) break;
    out += s.slice(pos, open);
    pos = close + 1;
  }
  return out + s.slice(pos);
}

// The entities htmlToText decodes: the handful Outlook emits.
const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
};

// Convert an HTML body to readable plain text: drop <style>/<script>/<head>
// blocks and MSO conditional comments wholesale, turn <a> links and block
// elements into something legible, strip remaining tags, decode basic entities,
// and collapse the blank-line storm Word/Outlook HTML produces.
//
// `links` decides what an anchor becomes. "redact" (display and storage) swaps
// it for a placeholder so a live scam link is never shown inline; "keep"
// (analysis) writes the href after the anchor text so the detector still sees
// where the link goes.
//
// NOT a sanitizer, despite the shape. It makes hostile HTML *readable*, and its
// output is only ever rendered as text, stored, or analysed — never as markup.
// The tag stripping below is defeatable on purpose-built input and known to
// be: a "</style >" with a space survives it, a nested "<scr<script>ipt>"
// leaves residue, and "&lt;b&gt;" decodes to "<b>" because the entity pass runs
// after the tag pass. That is acceptable for readability and would not be for
// safety, so if you ever need to render this output as HTML, do not reach for
// this function — escape at the render site or bring in a real sanitizer.
export function htmlToText(html: string, links: "redact" | "keep"): string {
  let s = html;
  // Remove non-content blocks entirely (including their inner text).
  s = dropSpans(s, "<!--", "-->");
  s = dropSpans(s, "<style", "</style>");
  s = dropSpans(s, "<script", "</script>");
  s = dropSpans(s, "<head", "</head>");
  s = replaceAnchors(s, (text, href) =>
    links === "redact" ? `${text} [scam link removed]` : href ? `${text} ${href}` : text,
  );
  // Block-level breaks → newlines so paragraphs survive. Each alternative is a
  // fixed-length literal, so a failed match costs a bounded look.
  s = s.replace(/<\/(?:p|div|tr|h[1-6]|li|blockquote)>/gi, "\n");
  // A <br> of any shape: mark the newline and leave "<…>" for stripTags, which
  // removes its attributes without a regex having to find the ">".
  s = s.replace(/<br(?=[\s/>])/gi, "\n<");
  s = stripTags(s);
  // Decode the handful of entities Outlook emits, in one pass: decoding
  // "&amp;" first and the rest after would turn "&amp;lt;" into "<".
  s = s.replace(/&(nbsp|amp|lt|gt|quot|apos|#39);/gi, (_, name: string) => ENTITIES[name.toLowerCase()]);
  // Trailing spaces off each line, then collapse runs of blank lines.
  s = s.split("\n").map((l) => l.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n");
  return s.trim();
}

// A tag or an entity. HTML without one is text that was pasted below an email's
// headers, where a line break is just that. In a part of its own it is still HTML.
const MARKUP = /<[/!]|<[a-z]\w*[\s/>]|&#?\w+;/i;

export interface TextParts {
  // First text/plain part (or a bare body with no Content-Type), decoded.
  plain: string;
  // First text/html part, decoded but still markup.
  html: string;
}

// Walk a message to its first text/plain and first text/html parts, undoing
// the transfer encoding on each. Recurses into multipart containers but not
// into message/rfc822 — an attached original is a separate message, found by
// the caller before this runs.
export function textParts(raw: string, depth = 0): TextParts {
  const out: TextParts = { plain: "", html: "" };
  if (depth > 10) return out; // guard against pathological nesting
  const { headerBlock, body } = splitHeadersBody(raw);
  // Match the type case-insensitively, but extract the boundary from the
  // original-case value — MIME boundaries are case-sensitive.
  const ctRaw = headerValue(headerBlock, "content-type");
  const ct = ctRaw.toLowerCase();
  const cte = headerValue(headerBlock, "content-transfer-encoding");

  if (ct.startsWith("multipart/")) {
    const boundary = boundaryOf(ctRaw);
    // Outlook shows the headers alone, so people paste the text below them.
    if (!boundary || !body.includes(`--${boundary}`)) return { ...out, plain: body };
    for (const part of multipartParts(body, boundary)) {
      const inner = textParts(part, depth + 1);
      if (!out.plain) out.plain = inner.plain;
      if (!out.html) out.html = inner.html;
      if (out.plain && out.html) break;
    }
    return out;
  }
  const charset = ct.match(/charset\s*=\s*"?([\w.:-]{1,40})/)?.[1];
  const text = decodeBody(body, cte, charset);
  if (ct.startsWith("text/html") && (depth > 0 || MARKUP.test(text))) out.html = text;
  else if (/^text\/(?:html|plain)|^$/.test(ct)) out.plain = text;
  return out;
}

export interface ManifestPart {
  // Lowercased media type, "" when the part's headers did not say.
  type: string;
  // Declared filename (Content-Disposition filename, else Content-Type name).
  filename: string;
  // Whether the part ends inside what we received. False for the part the
  // size limit cut through, and for every part enclosing it.
  complete: boolean;
}

// The declared filename of a part, from its header block.
function filenameOf(headerBlock: string): string {
  const disposition = headerValue(headerBlock, "content-disposition");
  const type = headerValue(headerBlock, "content-type");
  const m =
    disposition.match(/filename\*?\s*=\s*"?([^";\r\n]+)/i) ||
    type.match(/\bname\s*=\s*"?([^";\r\n]+)/i);
  // RFC 2231 form: charset'lang'percent-encoded.
  const raw = m ? m[1].trim().replace(/^[\w-]*'[\w-]*'/, "") : "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** A line of base64. No sentence is that long without a space. */
const BASE64_LINE = /^[A-Za-z\d+/]{40,}={0,2}\r?$/m;

/**
 * Is this a source with its text in base64, and nothing in it that `textParts`
 * doesn't read? A second text part or an attachment is something nobody read.
 */
export function isEncodedText(raw: string): boolean {
  if (!BASE64_LINE.test(raw)) return false;
  const types = mimeManifest(raw, false).map((part) => part.type || "text/plain");
  return new Set(types).size === types.length && types.every((type) => type === "text/plain" || type === "text/html");
}

// Every leaf part of a message that may have been cut off at the size limit,
// with whether it arrived whole. Descends into multipart containers and into
// attached messages (message/rfc822), since a forwarded original's own parts
// are what a reader will recognise ("invoice.pdf").
//
// `cut` says the input itself was truncated. Within a multipart body, every
// part before the next delimiter is whole; the last part is whole only if the
// closing delimiter ("--boundary--") arrived after it.
export function mimeManifest(raw: string, cut: boolean, depth = 0): ManifestPart[] {
  if (depth > 10) return [];
  const { headerBlock, body } = splitHeadersBody(raw);
  const ctRaw = headerValue(headerBlock, "content-type");
  const type = ctRaw.split(";")[0].trim().toLowerCase();

  if (type.startsWith("multipart/")) {
    const boundary = boundaryOf(ctRaw);
    if (!boundary) return [{ type, filename: "", complete: !cut }];
    const segments = body.split(`--${boundary}`).slice(1);
    const close = segments.findIndex((seg) => seg.startsWith("--"));
    const parts = close === -1 ? segments : segments.slice(0, close);
    return parts.flatMap((seg, i) => {
      const whole = !cut || close !== -1 || i < parts.length - 1;
      const text = seg.replace(/^\r?\n/, "");
      if (text.trim()) return mimeManifest(text, !whole, depth + 1);
      // A delimiter with nothing after it: the cut landed right after a part
      // began. That part still exists, so it is listed rather than dropped.
      return whole ? [] : [{ type: "", filename: "", complete: false }];
    });
  }
  if (type === "message/rfc822") return mimeManifest(body, cut, depth + 1);
  return [{ type, filename: filenameOf(headerBlock), complete: !cut }];
}
