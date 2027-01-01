// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A sign-in code for somebody else's device (D4 / #75 / FBI PSA260521). The reader
// types it in on the real microsoft.com, with no fake page anywhere, and signs in the
// attacker's device. A genuine code is one the reader asked for, on a TV for example,
// and doesn't arrive by email.

import type { SignalDef } from "../signalRegistry";
import { row } from "./shared";

const DEVICE_CODE = [
  /enter\s+(this\s+)?device\s+code/i,
  /your\s+device\s+code\s+is/i,
  /microsoft\.com\/devicelogin/i,
  /device\s+auth(orization)?\s+code/i,
];

/**
 * Said by every company that notices a new phone, so a code to type or a link has to
 * be there too. "To verify your new device, open the app." scored 30.
 */
const NEW_DEVICE = /(?:activate|verify)\s+(?:your\s+)?new\s+device/i;
const CODE_OR_LINK = /\bcode\b|https?:|\bwww\.|[a-z0-9]\.[a-z]{2,12}\//i;

const asksForDeviceCode = (message: string): boolean =>
  DEVICE_CODE.some((p) => p.test(message)) || (NEW_DEVICE.test(message) && CODE_OR_LINK.test(message));

export const DEVICE_CODE_SIGNALS: readonly SignalDef[] = [
  {
    id: "device.code",
    reads: ["original"],
    channels: ["email"],
    weight: 30,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        asksForDeviceCode(ctx.original),
        "Asks you to enter a sign-in code on Microsoft's website — this can give a scammer your account, with no fake page at all. Never enter a code at microsoft.com/devicelogin unless you started the sign-in yourself.",
        "sender",
      ),
  },
];
