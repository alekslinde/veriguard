// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// What the public report endpoint does with input the form would never send,
// through the real handler to the row it would write.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/db", () => ({ getDb: vi.fn() }));
vi.mock("@/lib/emailDistiller", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/emailDistiller")>();
  return { ...actual, distillEmailContent: vi.fn(actual.distillEmailContent) };
});

import { getDb } from "@/lib/db";
import { POST } from "@/app/api/report/route";
import { POST as postBug } from "@/app/api/bug/route";
import { issueFormToken } from "@/lib/formToken";
import { distillEmailContent } from "@/lib/emailDistiller";
import { jsonRequest } from "./fixtures/routeRequest";

const execute = vi.fn().mockResolvedValue({ rows: [{ n: 0 }] });
const BROWSER = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36";
const CONTENT = "URGENT: parcel held, verify now at https://scam-site.example/pay";

/** The rows written so far, each as column → value. */
const stored = (): Record<string, unknown>[] =>
  execute.mock.calls
    .map(([call]) => call as { sql: string; args: unknown[] })
    .filter((call) => String(call.sql).includes("INSERT INTO reports"))
    .map(({ sql, args }) => {
      const columns = sql.slice(sql.indexOf("(") + 1, sql.indexOf(")")).split(",").map((c) => c.trim());
      return Object.fromEntries(columns.map((column, i) => [column, args[i]]));
    });

let sent = 0;

/** A submission that passes every check unless a field says otherwise. */
const report = (fields: Record<string, unknown> = {}, ip?: string) => {
  const token = issueFormToken()!;
  vi.advanceTimersByTime(9000); // the time a person takes to fill the form in
  sent += 1;
  return POST(
    jsonRequest(
      "http://localhost/api/report",
      {
        // Numbered, so no report is held back as a repeat of the one before.
        type: "sms", content: `Message ${sent}. ${CONTENT}`, scamUrl: "https://scam-site.example/pay", hp: "",
        formToken: token.token, formTokenIssuedAt: token.issuedAt, ...fields,
      },
      { ip, headers: { "user-agent": BROWSER } },
    ),
  );
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  execute.mockClear();
  vi.mocked(getDb).mockResolvedValue({ execute } as never);
  vi.stubEnv("REPORT_FORM_SECRET", "test-secret");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("POST /api/report", () => {
  it("publishes a well-formed report", async () => {
    await report();
    expect(stored()).toHaveLength(1);
    expect(stored()[0].suspect).toBe(0);
  });

  it.each([["null", null], ["an array", []], ["a string", "hello"]])(
    "answers %s as it answers malformed JSON",
    async (_label, body) => {
      const res = await POST(jsonRequest("http://localhost/api/report", body));
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);
      expect(stored()).toHaveLength(0);

      expect((await postBug(jsonRequest("http://localhost/api/bug", body))).status).toBe(200);
    },
  );

  it("turns an oversized report away without reading it", async () => {
    const res = await report({ content: "a-".repeat(500_000), type: "email" });
    expect((await res.json()).success).toBe(true);
    expect(distillEmailContent).not.toHaveBeenCalled();
    expect(stored()).toHaveLength(0);
  });

  it("does not store a type the form never sends", async () => {
    await report({ type: "x".repeat(180_000) });
    expect(stored()).toHaveLength(0);
  });

  it("stores no more than the limit from one address, suspects included", async () => {
    // No timing proof at all, so every one of these is only ever a suspect.
    for (let i = 0; i < 20; i++) {
      await report({ formToken: "", formTokenIssuedAt: 0 }, "192.0.2.77");
    }
    expect(stored()).toHaveLength(4);
    expect(stored().every((row) => row.suspect === 1)).toBe(true);
  });

  it("removes the recipient's address from a reported link", async () => {
    await report({ scamUrl: "https://scam-site.example/pay?to=victim%40gmail.com" });
    expect(stored()[0].scam_url).toBe("https://scam-site.example/pay?to=[email removed]");
  });

  it.each([
    ["scamPhone", "0412 345 678"],
    ["scamEmail", "owner@innocent.example"],
    ["scamReplyTo", "owner@innocent.example"],
  ])("holds back a report whose %s is not in the message", async (field, value) => {
    await report({ [field]: value });
    expect(stored()[0].suspect).toBe(1);
  });
});
