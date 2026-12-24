// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Messaging-app account-status lures, as a value (D3 / #227).
//
// The takeover script opens by claiming the account is in trouble, then steers
// to a QR link or a code. Signal, WhatsApp and Telegram do not send
// account-status notices by SMS, email or any third-party channel — everything
// they tell you appears inside the app — so naming one of them alongside a
// suspension claim is self-identifying.
//
// ## Why 30, and why it declines the email discount
//
// Below the verification-code ask (45): on its own this is a pretext, and it is
// the code or QR step that does the damage. A bare number, so the email body
// pass's 0.7 never applies. The gate needs an app and a status claim together,
// and that does not get likelier by chance in a longer message. Discounted, 30
// arrives as 21.
//
// ## Why `original`
//
// The app sense of "Signal" is decided partly by its capital letter, which a
// lowercased body has lost.

import type { Context, Hit, SignalDef } from "../signalRegistry";

/** Opening words of the row. Exported for the tests that assert the wording. */
export const MESSAGING_HIJACK_FLAG = "Claims a messaging account has been flagged or restricted";

const STATUS = "(?:flagged|restricted|suspended|locked|limited|deactivated|under\\s+review)";

/** WhatsApp and Telegram are unambiguous, so they match case-insensitively. */
const UNAMBIGUOUS_APP = "(?:whatsapp|telegram)";

/**
 * "signal" is a very common noun — reception, traffic lights, wifi — so it only
 * counts in the app sense: qualified by an account noun, or capitalised where a
 * proper noun is the only reading. Matched bare it read "poor signal in the
 * tunnel so my phone data was restricted" and "the traffic signal at the
 * intersection is under review" as account lures.
 */
const SIGNAL_APP = "(?:[Ss]ignal\\s+(?:account|messenger|app)|Signal(?=\\s+(?:has|is|was|account)))";

const STATUS_CLAIMS = [
  new RegExp(`\\b${UNAMBIGUOUS_APP}\\b[^.!?]{0,70}\\b(?:has\\s+been\\s+)?${STATUS}\\b`, "i"),
  // Case-sensitive, unlike its neighbours: see SIGNAL_APP.
  new RegExp(`\\b${SIGNAL_APP}\\b[^.!?]{0,70}\\b(?:has\\s+been\\s+)?${STATUS}\\b`),
  new RegExp(`\\b${STATUS}\\b[^.!?]{0,40}\\b(?:${UNAMBIGUOUS_APP}|signal)\\s+account\\b`, "i"),
];

export const MESSAGING_HIJACK_SIGNALS: readonly SignalDef[] = [
  {
    id: "messaging.hijack",
    reads: ["original"],
    // Not free text: `checkCustom` has never run this gate, and what it would do
    // there has not been measured.
    channels: ["sms", "email"],
    weight: 30,
    // Names three apps and asserts how they contact people, which can change.
    kind: "epistemic",
    // One hit however many patterns match: they are readings of one claim.
    evaluate: (ctx: Context): Hit[] =>
      STATUS_CLAIMS.some((claim) => claim.test(ctx.original))
        ? [
            {
              text: `${MESSAGING_HIJACK_FLAG} — Signal, WhatsApp and Telegram never send account notices by SMS or email. Anything they need to tell you appears inside the app itself, so a message like this arriving any other way is the scam.`,
              source: "message",
            },
          ]
        : [],
  },
];
