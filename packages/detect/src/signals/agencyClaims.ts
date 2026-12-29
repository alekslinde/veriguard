// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A message that says it's from a government agency.
//
// Whether one is named, and whether the sender or the links are its own, is
// decided in `whoIsNamed`. When they are, the claim and the no-links rule stay
// quiet: "check through its official website" is wrong advice about a message
// that came from there or leads there.

import { keywordWeight, type KeywordSignalDef, type WaitingSignalDef } from "./keywordWeight";
import { firstMentioned, row } from "./shared";

/**
 * Being told to carry on in a messaging app. The gap is bounded and stops at the
 * end of a sentence, so it cannot backtrack across the text.
 */
const MOVES_TO_APP =
  /\b(?:contact|message|chat|continue|reach|speak|talk)\b[^.!?]{0,40}\b(?:on|via|through|using)\s+(?:whatsapp|telegram)\b/i;

/**
 * The agency saying it doesn't do this: "we will never contact you on WhatsApp".
 * Scored as a request, that made the ATO's own warning a likely scam at 55.
 *
 * Only that clause is set aside, so a lure that opens with it is still caught by
 * what it asks for next. "Don't hesitate to contact us" is a request, and a "we"
 * in between starts a new thought: "if you don't reply we will message you".
 */
const SAYS_IT_NEVER_DOES =
  /\b(?:never|not|(?:wo|do|does|ca)n['’]?t)\b(?: (?!(?:hesitate|delay|wait|forget|fail|we|i)\b)[\w/]+,?){0,6}? (?:(?:contact|message|chat with|reach|speak to|talk to) (?:you|customers|people|anyone)|(?:ask|tell)(?:ing)? (?:you|customers|people|anyone) to (?:contact|message|chat|continue|reach|speak|talk))\b[^.!?]{0,40}?\b(?:on|via|through|using)\s+(?:whatsapp|telegram)\b/gi;

export const AGENCY_SIGNALS: readonly (KeywordSignalDef | WaitingSignalDef)[] = [
  {
    // Naming an agency proves nothing: every genuine message from the ATO says
    // "ATO". What separates the scam is what the name is paired with: a link, a
    // number to call, a hurry, an ask. So the row waits for one of those.
    //
    // Still shown alone, at no points, because silence would read as if the name
    // had been missed.
    id: "agency.named",
    reads: ["whoIsNamed"],
    channels: ["sms", "email"],
    weight: 25,
    alone:
      "Mentions a government agency, and nothing else looks unusual — that is normal for a message from that agency. If it asks you to do something, go to the official app or website yourself, not through this message.",
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        ctx.whoIsNamed?.claimsAgency === true,
        "Says it's from a government agency — check with the agency yourself, through its official website or app",
      ),
  },
  {
    // Agencies that have publicly taken links out of texts nobody asked for. A
    // link beside one of them is a scam. Only the confirmed ones are listed, so
    // the wording stays true: toll operators, for one, do send links.
    //
    // Texts only. The promise doesn't cover email, where Australia Post, myGov and
    // the ATO all send genuine links.
    id: "agency.noLinks",
    reads: ["whoIsNamed", "links", "body", "matches"],
    channels: ["sms"],
    weight: keywordWeight(15),
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        ctx.whoIsNamed?.claimsAgency === true &&
          ctx.links !== undefined &&
          firstMentioned(ctx, ctx.pack.noLinkSenders) !== undefined,
        ctx.pack.noLinkSendersFlag,
      ),
  },
  {
    // The agency moves the case to WhatsApp or Telegram (#426). Both halves are
    // needed, so "message me on WhatsApp" from a friend is untouched. The agency
    // has to be named in the wording, not in a link. The agency's own link is no
    // excuse here. Only for regions whose agencies say they don't do this.
    id: "agency.messagingApp",
    reads: ["whoIsNamed", "body"],
    channels: ["sms", "email"],
    weight: keywordWeight(30),
    kind: "epistemic",
    evaluate: (ctx) => {
      const flag = ctx.pack.authorityMessagingAppFlag;
      if (!flag || (ctx.whoIsNamed?.agencies ?? []).length === 0) return [];
      const wording = ctx.body.replace(/https?:\/\/[^\s]+/gi, " ").replace(SAYS_IT_NEVER_DOES, " ");
      return row(MOVES_TO_APP.test(wording), flag);
    },
  },
];
