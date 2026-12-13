// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail } from "@veriguard/detect/scamDetector";
import { SIGNALS } from "@veriguard/detect/signalRegistry";
import { WALLET_UPDATE_FLAG } from "@veriguard/detect/signals/walletUpdate";

// #543: crypto-wallet "mandatory update" phishing. One script across MetaMask,
// Trust Wallet, Ledger and Trezor campaigns: a deadline, a threat to wallet
// access, and an update link.

const row = (flags: string[]) => flags.find((f) => f.startsWith(WALLET_UPDATE_FLAG));

describe("#543 wallet update — fires on the script", () => {
  it.each([
    "Your wallet requires a mandatory update by 1 November or you will lose access to your funds. Update now: https://metamask-update.io/verify",
    "Ledger: Your device needs an urgent update. Failure to update by Nov 1 will result in loss of access to your assets. https://ledger-live-update.com",
    "Trust Wallet: a mandatory security update is required. Update now to keep access to your wallet: https://trustwallet-secure.app",
    "Trezor: firmware update required before June 30 or your wallet will be locked. https://trezor-suite.help/update",
    "Your Ledger Nano requires a critical firmware upgrade. Scan the QR code on the enclosed letter to complete it.",
  ])("reaches likely_scam on sms and email: %s", (text) => {
    // Probed 2026-12-13 against main: 10 to 25, safe or suspicious.
    for (const r of [checkSms(text, undefined, "AU"), checkEmail(text, undefined, "GB")]) {
      expect(row(r.flags), text).toBeTruthy();
      expect(r.verdict, text).toBe("likely_scam");
    }
  });

  it("reads the pack's crypto exchanges as the wallet half", () => {
    const r = checkSms(
      "Coinbase: mandatory security update required or you will lose access to your funds. https://cb-verify.top",
      undefined,
      "US",
    );
    expect(row(r.flags)).toBeTruthy();
  });
});

describe("#543 wallet update — stays out of ordinary update notices", () => {
  it.each([
    "Google Wallet has a new update available in the Play Store with bug fixes.",
    "Apple Pay: update your wallet app to the latest version from the App Store https://apps.apple.com/app/wallet",
    "Reminder: there's a mandatory software update for your work laptop tonight. https://it.example.com/update",
    "Ledger Live 2.80 is out — update from the app when convenient. https://www.ledger.com/ledger-live",
    "General ledger update required before month-end close: https://finance.example.com/gl",
    "Your wallet requires a mandatory update, says the scam text going around. MetaMask will never send you a mandatory update by email. https://support.metamask.io",
  ])("does not fire on %s", (text) => {
    expect(row(checkSms(text, undefined, "AU").flags)).toBeUndefined();
    expect(row(checkEmail(text, undefined, "AU").flags)).toBeUndefined();
  });

  it("does not fire without a link or QR code", () => {
    const r = checkSms("Your wallet requires a mandatory update by Friday.", undefined, "AU");
    expect(row(r.flags)).toBeUndefined();
  });
});

describe("#543 wallet update — registry declaration", () => {
  it("declares a bare weight of 35 on sms and email", () => {
    const def = SIGNALS.find((d) => d.id === "wallet.update");
    expect(def?.weight).toBe(35);
    expect(def?.channels).toEqual(["sms", "email"]);
  });
});
