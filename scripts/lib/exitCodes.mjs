// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Exit code for "the check ran and found something", shared by the scheduled
// checks whose workflows report findings as a warning rather than a failure.
//
// Not 1, because 1 is what Node and npx exit with when a script never got as
// far as running: a syntax error, a missing import, a failed download. While
// findings used 1 too, a checker that crashed on load showed up as a green run
// with a warning. With a code nothing else produces, a workflow can warn on
// this one and fail on every other non-zero code.
export const FINDINGS = 3;
