// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// What an email's headers contradict among themselves: replies that go elsewhere, a
// name that isn't who sent it, and failed checks for faked senders.
//
// The checks themselves are `HEADER_CHECKS`, which `analyseEmailIdentities` reads as
// well, for callers who have headers and no message. Each is a signal of its own here,
// so each row shows its own points. They run after the discount on the body, so each
// declares one bare weight.

import { HEADER_CHECKS } from "../emailHeaders";
import type { SignalDef } from "../signalRegistry";
import { row } from "./shared";

/** Everything about one check's signal but its id. */
const check = (name: keyof typeof HEADER_CHECKS, kind: SignalDef["kind"]): Omit<SignalDef, "id"> => ({
  reads: ["headers"],
  channels: ["email"],
  weight: HEADER_CHECKS[name].points,
  kind,
  evaluate: (ctx) => {
    const found = HEADER_CHECKS[name].find(ctx.headers ?? {});
    return row(!!found, found ?? "", "sender");
  },
});

// Epistemic where it takes a brand's name to fire: that list can go out of date.
export const HEADER_SIGNALS: readonly SignalDef[] = [
  {
    id: "header.replyto",
    ...check("replyTo", "structural"),
  },
  {
    id: "header.name",
    ...check("name", "epistemic"),
  },
  {
    id: "header.address",
    ...check("addressInName", "structural"),
  },
  {
    id: "header.returnpath",
    ...check("returnPath", "structural"),
  },
  {
    id: "header.spf",
    ...check("spf", "structural"),
  },
  {
    id: "header.dmarc",
    ...check("dmarc", "structural"),
  },
  {
    id: "header.unprotected",
    ...check("unprotected", "epistemic"),
  },
  {
    id: "header.signer",
    ...check("signer", "structural"),
  },
  {
    id: "header.language",
    ...check("language", "epistemic"),
  },
];
