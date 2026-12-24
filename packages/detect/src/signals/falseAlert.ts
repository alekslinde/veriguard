// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Alerts whose words are genuine and whose link is not (2026-11-22 roadmap
// GB-D1 and GB-D2).
//
// ## Account changes
//
// "A new payee has been added. If this was not you, visit …" copies a real bank
// alert almost word for word. NatWest, Lloyds and others do send it, and tell
// the customer to ring. So the words score nothing alone; the tell is a link
// that belongs to no organisation the region lists and is not the sender's own.
//
// Apple, Google and Netflix send "new device" alerts that do link, to change a
// password. A device alert therefore also needs the scam's own wording: follow
// the link to CANCEL the device.
//
// ## Unpaid parking fines (GB)
//
// UK councils say they never ask for payment of a parking fine by text. Scoped to
// GB because cities elsewhere do.
//
// ## Why 30, and no email discount
//
// With its link row each reaches likely_scam by text. Before, both scored 15.

import { extractBareHosts } from "../bareHost";
import { normaliseHost } from "../hostname";
import { unwrapSecurityLink } from "../linkWrappers";
import { isOrganisationHost } from "../organisationHosts";
import { publicSuffix, registrableLabel } from "../publicSuffix";
import type { Context, Hit, SignalDef } from "../signalRegistry";
import { withScheme } from "../urlSanitizer";
import { said } from "./shared";

export const ACCOUNT_ALERT_FLAG = "Copies a security alert, but the link is not the company's";
export const PARKING_FINE_FLAG = "Parking fine demand with a link that is not the council's";

const NEW_PAYEE = /\bnew (?:payee|beneficiary)\b/i;
const NEW_DEVICE = /\bnew (?:mobile |trusted )?device\b/i;
const NOT_YOU =
  /\bif (?:this|that|it) (?:was|is)(?:n['’]?t| not) (?:you\b|done by you|authori[sz]ed|made by you)|\bif you did(?:n['’]?t| not) (?:do|make|add|set|authori[sz]e|request|recogni[sz]e)\b/i;
const TO_CANCEL = /\bto (?:cancel|stop|block|remove) (?:this|it|the)\b|\bcancel (?:this |it )?(?:at|here|via)\b/i;

const FINE = "parking (?:fine|penalty charge|penalty|ticket|charge notice)";
const UNPAID_FINE = new RegExp(
  `\\b(?:unpaid|outstanding|overdue|unsettled|pending) ${FINE}\\b|\\b${FINE} (?:is |that is )?(?:now )?(?:due|overdue|outstanding|unpaid)\\b|\\b(?:pay|settle) (?:your|the|this) ${FINE}\\b|\\b${FINE}\\b[^.!?\\n]{0,40}\\bpayment was not received\\b`,
  "i",
);
/** A receipt or a reply about a fine, rather than a demand. */
const SETTLED = /\bthank you for\b|\breceipt\b|\b(?:has|have) been (?:paid|received|cancelled)\b|\bappeal\b/i;

/**
 * Whether some link goes to a host nobody named owns.
 *
 * A host counts as the sender's when the region lists its owner, or when the
 * message names it exactly: "Wise: … https://wise.com". Packs cannot list every
 * company, and a squat has to add something to the name.
 */
function hasStrangerLink(text: string, ctx: Context): boolean {
  const links = [
    ...[...text.matchAll(/https?:\/\/[^\s"'<>]+/gi)].map((m) => m[0]),
    ...extractBareHosts(text, ctx.pack.suspiciousTlds),
  ].slice(0, 20);
  const prose = text.replace(/https?:\/\/\S+/gi, " ").toLowerCase();
  const words = new Set(prose.match(/[a-z0-9]+(?![a-z0-9-]*\.[a-z])/g) ?? []);
  return links.some((link) => {
    let host: string;
    try {
      host = normaliseHost(new URL(withScheme(unwrapSecurityLink(link) ?? link)).hostname);
    } catch {
      return true;
    }
    if (isOrganisationHost(host, ctx.pack)) return false;
    return !(words.has(registrableLabel(host)) && ctx.pack.brandSuffixes.includes(publicSuffix(host)));
  });
}

export const FALSE_ALERT_SIGNALS: readonly SignalDef[] = [
  {
    id: "alert.account",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 30,
    kind: "structural",
    evaluate: (ctx: Context): Hit[] => {
      const text = said(ctx);
      const change = NEW_PAYEE.test(text) || (NEW_DEVICE.test(text) && TO_CANCEL.test(text));
      if (!change || !NOT_YOU.test(text) || !hasStrangerLink(text, ctx)) return [];
      return [{
        text: `${ACCOUNT_ALERT_FLAG} — real banks do send alerts like this, but they tell you to ring them or open the app. Don't use this link. Call the number on the back of your card.`,
        source: "message",
      }];
    },
  },
  {
    id: "alert.parking",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 30,
    kind: "structural",
    evaluate: (ctx: Context): Hit[] => {
      if (ctx.pack.code !== "GB") return [];
      const text = said(ctx);
      if (!UNPAID_FINE.test(text) || SETTLED.test(text) || !hasStrangerLink(text, ctx)) return [];
      return [{
        text: `${PARKING_FINE_FLAG} — UK councils don't ask for payment of a parking fine by text. A real one is left on your car or posted to you. Check with the council through its own website.`,
        source: "message",
      }];
    },
  },
];
