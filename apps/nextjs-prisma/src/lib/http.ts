import { NextResponse } from "next/server";

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status });
}

function error(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: code, message }, { status });
}

export const badRequest = (message: string) => error(400, "bad_request", message);
export const unauthorized = () => error(401, "unauthorized", "Authentication required");
export const forbidden = () => error(403, "forbidden", "You are not allowed to do this");
export const notFound = () => error(404, "not_found", "Not found");
export const conflict = (message: string) => error(409, "conflict", message);
export const unprocessable = (message: string) => error(422, "unprocessable", message);

const MAX_ID = 2147483647;

export function parseId(raw: string): number | null {
  if (!/^[1-9][0-9]{0,9}$/.test(raw)) return null;
  const id = Number(raw);
  return id <= MAX_ID ? id : null;
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_ID;
}

export function isText(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}
