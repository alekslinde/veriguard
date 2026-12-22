// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * A request's JSON body when it is an object, otherwise `null`.
 *
 * `null`, `[]` and `"text"` are all valid JSON, so a route that only catches a
 * parse error still reads a property off them and throws. One answer for every
 * unusable body lets each route decide what to say about it.
 */
export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
