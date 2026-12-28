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
  /activate\s+(your\s+)?new\s+device/i,
  /verify\s+(your\s+)?new\s+device/i,
];

export const DEVICE_CODE_SIGNALS: readonly SignalDef[] = [
  {
    id: "device.code",
    reads: ["original"],
    channels: ["email"],
    weight: 30,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        DEVICE_CODE.some((p) => p.test(ctx.original)),
        "Asks you to enter a sign-in code on Microsoft's website — this can give a scammer your account, with no fake page at all. Never enter a code at microsoft.com/devicelogin unless you started the sign-in yourself.",
        "sender",
      ),
  },
];
