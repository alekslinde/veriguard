// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

"use client";

import { useLang } from "@/lib/lang";

/**
 * Switches the check results between the standard and the plain-language words.
 *
 * It sits on the results because that is the only place the plain bundle
 * covers: offered anywhere else it would seem to do nothing. The label names
 * what a press will do, so there is no pressed state to announce as well.
 */
export default function PlainWordsToggle() {
  const { locale, setLocale, t } = useLang();
  const simple = locale === "en-simple";
  return (
    <button
      type="button"
      onClick={() => setLocale(simple ? "en" : "en-simple")}
      className="shrink-0 rounded-lg border border-[var(--rule)] px-3 py-1.5 text-[13.5px] text-[var(--foreground)] transition-colors hover:border-[var(--ink-3)] hover:bg-[var(--ink-3)]"
    >
      {t(simple ? "verdict.words.standard" : "verdict.words.simple")}
    </button>
  );
}
