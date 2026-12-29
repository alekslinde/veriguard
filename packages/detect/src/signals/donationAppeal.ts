// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// An appeal for people in trouble, with a link that is no charity's (#653).
//
// Australia's ACNC and the UK government both warned in December 2026 about fake
// Christmas appeals by text and email. "Help flood victims. Donate now:
// vinnies-appeal.com/donate" scored 0.
//
// Real charities write the same words, so three things are needed together:
//
//   · Money is asked for. Not a receipt, and not blood, clothes or food.
//   · It is for a disaster, or for people in need. "Donate now" at the foot of a
//     newsletter isn't enough, and neither is a friend's fun run.
//   · A link goes somewhere other than a listed organisation, a known charity or
//     a fundraising site.
//
// ## Why 20
//
// A charity too small to be listed sends this too. Nothing in the message tells it
// from a fake, so alone the row says "look it up" and no more. A link and a hurry,
// or a well-known name, make it a likely scam. A bare number, so the email discount
// never applies.
//
// Fundraising sites are left alone on purpose. Anyone can open a page there, fakes
// included, but most such links are friends sharing a real one.

import { linkHosts } from "../linkHosts";
import { isOrganisationHost } from "../organisationHosts";
import { registrableDomain } from "../publicSuffix";
import { GIVING_SITES } from "../regions/givingSites";
import type { SignalDef } from "../signalRegistry";
import { row, said, sentences, WARNS_OF_SCAM } from "./shared";
import { withoutWarnings } from "./warnings";

export const DONATION_APPEAL_FLAG = "Asks for a donation, but the link isn't one we know belongs to a charity";

const ASKS = [
  /\b(?:donate|give) (?:now|today|tonight|here|online|generously|urgently|whatever you can|what you can|before|at|via)\b/i,
  /\b(?:please|kindly|can you|could you|will you) (?:donate|give (?:generously|\w{0,3}[$£€]))/i,
  /\bdonate [$£€]\s?\d|\bdonate:? ?(?:https?:|www\.)/i,
  /\b(?:needs?|with|send|make|give) (?:[\w'’$£€]+ ){0,4}donations?\b/i,
  /\byour (?:[\w'’$£€]+ ){0,3}donation (?:will|can|could|helps?|saves?|feeds?|makes?|provides?|goes)\b/i,
];
/** Money already given, or something other than money. */
const NOT_ASKED =
  /\b(?:thanks?(?: you)?(?: so much| again)? for|receipts?|(?:was|were|been|have|we) received|deducted|workplace giving|never|don['’]?t|do not)\b/i;
const NOT_MONEY =
  /\b(?:blood|plasma|platelets?|organ (?:donor|donation)s?|clothes|clothing|furniture|toys?|cans|tins|canned|non-perishables?|blankets|hampers?)\b/i;

const CAUSE =
  /\b(?:floods?|flooding|bush ?fires?|wildfires?|earthquakes?|cyclones?|hurricanes?|typhoons?|tornado(?:es)?|tsunamis?|famine|drought|refugees?|disasters?|humanitarian|victims?|survivors?|homeless(?:ness)?|hunger|hungry|starving|orphan(?:s|ed|ages?)?|(?:sick|injured|vulnerable|dying|abandoned) (?:children|kids|babies|families|animals|people)|(?:children|kids|families|people|those) in need|(?:christmas|winter|disaster|emergency|relief|crisis) (?:appeal|donations?|fund))\b/i;

/** How far apart the cause and the ask may be, in sentences. */
const NEAR = 2;

function appealsForMoney(text: string): boolean {
  const all = sentences(text).filter((s) => s.trim() !== "");
  const causes = all.map((s) => CAUSE.test(s));
  return all.some((s, i) => {
    if (!ASKS.some((ask) => ask.test(s)) || NOT_ASKED.test(s)) return false;
    const from = Math.max(0, i - NEAR);
    return (
      causes.slice(from, i + NEAR + 1).some(Boolean) &&
      !all.slice(from, i + NEAR + 1).some((near) => NOT_MONEY.test(near))
    );
  });
}

export const DONATION_APPEAL_SIGNALS: readonly SignalDef[] = [
  {
    id: "donation.appeal",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 20,
    kind: "structural",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        appealsForMoney(text) &&
          linkHosts(text, ctx.pack).some(
            (host) =>
              host === null ||
              !(isOrganisationHost(host, ctx.pack) || GIVING_SITES.has(registrableDomain(host))),
          ),
        `${DONATION_APPEAL_FLAG} — scammers copy real charities and invent new ones after a disaster and at Christmas. Don't give through this link. Look the charity up on your country's charity register, then donate on its own website.`,
      );
    },
  },
];
