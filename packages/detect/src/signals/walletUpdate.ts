// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Crypto-wallet "mandatory update" phishing, as a value (2026-11-22 roadmap
// BASE-D1 / #543).
//
// Four independently run 2026 campaigns share one script: MetaMask, Trust
// Wallet, Ledger ("Your Device Needs An Urgent Update") and Trezor. Each sets a
// deadline, threatens permanent loss of access to the wallet, and offers an
// "Update Now" link or QR code to a lookalike site that asks for the recovery
// phrase. MetaMask states it never sends mandatory-update emails, so the
// pretext is the tell, whatever the destination domain.
//
// ## The three halves
//
// 1. A crypto wallet: the pack's exchanges, a named wallet product, or the
//    word "wallet" itself.
// 2. Update urgency: a mandatory, urgent or required update, or a threat to
//    lock the wallet or cut off access to the funds.
// 3. Somewhere to go: a link or a QR code.
//
// No half scores alone, and none of them is a flat word-list entry. "Update
// your wallet" on its own is what Apple and Google Wallet's app-store prompts
// say, so half 2 is urgency wording rather than the verb "update", and an
// ordinary release note ("Ledger Live 2.80 is out — update when convenient")
// does not qualify. "Ledger" is also an accounting word, so it counts only in
// its product forms.
//
// A vendor's own warning ("we will never ask you to update by email") does not
// count as half 2, for the reason the settlement composite sets its firms'
// warnings aside: a rule that fires on the warning teaches readers to distrust
// the people sending it. Only the warning is left out, because the phish copies
// that line and then makes its demand.
//
// ## Why 35, and why it declines the email discount
//
// The composite is the whole scam shape rather than corroboration of another
// row, and before it a complete lure scored 10 to 25: safe, or barely
// suspicious. At 35 a lure with its link reaches likely_scam on both channels.
// Declared as a bare number so the email pass's 0.7 never applies.

import type { Context, Hit, SignalDef } from "../signalRegistry";
import { withoutWarnings } from "./warnings";

/** Opening words of the row. Exported for the tests that assert the wording. */
export const WALLET_UPDATE_FLAG = "Tells you to update your crypto wallet by a deadline";

/** Half 1: wallet products by name, and the word "wallet" itself. */
const WALLET_TERM =
  /\b(?:wallet|metamask|trezor|seed\s+phrase|recovery\s+phrase)\b|\bledger(?=\s*(?::|live\b|nano\b|stax\b|flex\b|device\b|wallet\b))|\byour\s+ledger\b/i;

/** Half 2: the update is presented as compulsory, or access is threatened. */
const UPDATE_URGENCY = [
  /\b(?:mandatory|urgent|compulsory|critical|immediate)\s+(?:security\s+|firmware\s+|software\s+|wallet\s+|device\s+)?(?:update|upgrade)\b/i,
  /\b(?:needs?|requires?|required)\s+(?:an?\s+)?(?:urgent\s+|mandatory\s+|immediate\s+|critical\s+)?(?:security\s+|firmware\s+|software\s+)?(?:update|upgrade)\b/i,
  /\b(?:update|upgrade)\s+(?:is\s+)?(?:required|mandatory)\b/i,
  /\blose\s+(?:all\s+)?access\s+to\s+your\s+(?:wallet|funds|assets|crypto|coins|tokens)\b/i,
  /\b(?:wallet|funds|assets|device)\s+will\s+be\s+(?:locked|disabled|frozen|suspended|restricted|deactivated)\b/i,
];

/** Half 3: a link or a QR code. */
const DESTINATION = /https?:\/\/|\bwww\.|\bqr\s*code\b|\bscan\s+(?:the|this)\s+(?:code|qr)\b/i;

/** A vendor's warning against this exact pretext. */
const PROTECTIVE_WORDING =
  /\b(?:will|would|do(?:es)?)\s+never\s+(?:ask|send|email|text|contact|require)\b|\bnever\s+(?:asks?|sends?|emails?)\s+(?:you\s+)?(?:to\s+)?(?:for\s+)?(?:a\s+)?(?:mandatory\s+)?(?:update|your)\b/i;

/** The reader-facing row. */
const WALLET_UPDATE_ROW =
  `${WALLET_UPDATE_FLAG} — wallet companies don't send messages like this with a link. The website asks for your recovery phrase, and anyone who has it can take your money. Scammers do this to people who use MetaMask, Trust Wallet, Ledger and Trezor. Update only inside the app or on the maker's own site, and never type your recovery phrase into a website.`;

/**
 * The composite, at 35 on sms and email, the channels the other gated
 * composites run on.
 *
 * `structural`: it matches the shape of the script, not a claim about which
 * wallets exist. The pack's exchanges widen half 1 but are not required.
 */
export const WALLET_UPDATE_SIGNALS: readonly SignalDef[] = [
  {
    id: "wallet.update",
    reads: ["original", "body", "matches"],
    channels: ["sms", "email"],
    weight: 35,
    kind: "structural",
    evaluate: (ctx: Context): Hit[] => {
      const matches = ctx.matches;
      if (!matches) return [];
      const text = ctx.original;
      const hasWallet =
        WALLET_TERM.test(text) || ctx.pack.cryptoExchanges.some((b) => matches(ctx.body, b));
      // The warning may be where the wallet is named, so only the demand is read without it.
      const demands = withoutWarnings(text, PROTECTIVE_WORDING);
      const fires =
        hasWallet && DESTINATION.test(text) && UPDATE_URGENCY.some((re) => re.test(demands));
      return fires ? [{ text: WALLET_UPDATE_ROW, source: "message" }] : [];
    },
  },
];
