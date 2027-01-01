// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { parseReportHash } from "@/lib/reportDraft";
import { parseReportPrefill } from "@/lib/reportPrefill";
import ReportForm from "./ReportForm";

const never = () => () => {};

// Thin client wrapper: reads the prefill out of the link and hands it to the same
// ReportForm the in-app Check→Report handoff uses. Kept separate from
// app/report/page.tsx so the page itself stays a server component and only this
// (Suspense-wrapped) subtree opts into useSearchParams.
//
// What follows the "#" exists in the browser alone, and the form takes its first
// values once. So nothing is rendered before the browser has the page.
export default function ReportPrefillForm() {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  return inBrowser ? <PrefilledForm /> : null;
}

// The link may come from an email we sent, but it is still untrusted input. Both
// parsers validate everything before it reaches the form, and the reporter sees
// and can edit every field before submitting.
function PrefilledForm() {
  const query = parseReportPrefill(useSearchParams());
  const [draft] = useState(() => parseReportHash(window.location.hash));

  // The text of an email has no business in the address bar or the history,
  // where it would be shared along with the page.
  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
  }, []);

  const prefill = { ...query, ...draft };
  return (
    <ReportForm
      initialType={prefill.type}
      initialContent={prefill.content}
      initialScamUrl={prefill.scamUrl}
      initialScamEmail={prefill.scamEmail}
      initialScamReplyTo={prefill.scamReplyTo}
      initialScamPhone={prefill.scamPhone}
      initialAuth={prefill.checks}
      prefilled={Boolean(prefill.content)}
      source={prefill.source}
    />
  );
}
