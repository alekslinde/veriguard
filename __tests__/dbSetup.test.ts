// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect, vi } from "vitest";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@libsql/client", () => ({ createClient: () => ({ execute }) }));

import { getDb } from "@/lib/db";

describe("getDb", () => {
  it("tries setup again after it fails, and only once after it succeeds", async () => {
    execute.mockRejectedValueOnce(new Error("unreachable")).mockResolvedValue({ rows: [] });

    await expect(getDb()).rejects.toThrow("unreachable");
    await expect(getDb()).resolves.toBeTruthy();

    const calls = execute.mock.calls.length;
    await getDb();
    expect(execute.mock.calls.length).toBe(calls);
  });
});
