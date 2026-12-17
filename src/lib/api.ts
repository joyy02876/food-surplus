import { NextResponse } from "next/server";
import type { AuthContext } from "./auth";
import { requireApiUser } from "./auth";
import { getDb } from "./db";
import { blobStateEnabled, pushSnapshot } from "./state-sync";

export function fail(error: string, status = 400): NextResponse {
  return NextResponse.json({ error }, { status });
}

export function unauthorized(): NextResponse {
  return fail("You must be signed in.", 401);
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = (await request.json()) as unknown;
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function withUser(
  handler: (auth: AuthContext) => Promise<Response> | Response,
  options: { readOnly?: boolean } = {},
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth) return unauthorized();
  let response: Response;
  try {
    response = await handler(auth);
  } catch (error) {
    console.error("[api] request failed:", error instanceof Error ? error.message : "unknown error");
    return fail("Something went wrong on the server. Please try again.", 500);
  }
  if (!options.readOnly && response.ok && blobStateEnabled()) {
    await pushSnapshot(await getDb());
  }
  return response;
}

export function textField(value: unknown, max = 4000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function numField(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}
