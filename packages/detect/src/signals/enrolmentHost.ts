// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A company's name in front of a generic sign-in-setup domain:
// acme.registermymfa.com (2026-11-29 roadmap ENGINE-D1).
//
// The Canadian Centre for Cyber Security (AV26-028) described callers posing as
// the IT help desk, who send staff to such an address to "re-enrol" their
// sign-in. One domain serves every victim, with the company as the subdomain.
//
// The domain must consist of nothing but setup words and a sign-in term, and
// must have a company-like label in front. The campaign's other shapes,
// acmesso.com and acmeinternal.com, are left alone: nothing separates them from
// picasso.com or a real company's own choice.

import { registrableDomain, registrableLabel } from "../publicSuffix";
import type { Context, Hit, SignalDef } from "../signalRegistry";

export const ENROLMENT_HOST_FLAG = "A company name stuck onto a general sign-in address";

const SIGN_IN = /(?:sso|mfa|2fa|passkeys?)/;
const SETUP = /(?:register|enroll?|activate|setup|reset|onetime|verify)/;
/** The whole label, in words, so "samsso" and "mfaboston" are not setup words. */
const ONLY_SETUP_WORDS =
  /^(?:(?:my|your|new|get|secure|login|now|register|enroll?|activate|setup|reset|onetime|verify|sso|mfa|2fa|passkeys?)-?){2,6}$/;
/** Labels a service puts in front of its own name. */
const ORDINARY_SUBDOMAIN = /^(?:www\d?|app|api|docs?|help|support|login|auth|portal|my|m|blog|status|mail|go|dev|demo|admin|account|accounts)$/;

export const ENROLMENT_HOST_SIGNALS: readonly SignalDef[] = [
  {
    id: "enrolment.host",
    reads: ["hostname"],
    channels: ["url"],
    weight: 30,
    kind: "structural",
    evaluate: (ctx: Context): Hit[] => {
      const host = ctx.hostname ?? "";
      const label = registrableLabel(host);
      if (label.length > 40 || !SIGN_IN.test(label) || !SETUP.test(label) || !ONLY_SETUP_WORDS.test(label)) return [];
      const front = host.slice(0, -registrableDomain(host).length - 1).split(".").pop() ?? "";
      if (front === "" || ORDINARY_SUBDOMAIN.test(front)) return [];
      return [{
        text: `${ENROLMENT_HOST_FLAG} — callers who pretend to be IT support send people to pages like this to steal their sign-in. Your company's real page is on its own address. Hang up and contact IT yourself.`,
        source: "link",
      }];
    },
  },
];
