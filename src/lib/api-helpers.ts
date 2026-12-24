import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import { getCurrentUser, guestHashFromCookie, newGuestToken } from "./auth";
import { hashCode, type Poll } from "./store";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function identity() {
  const user = await getCurrentUser();
  const c = await cookies();
  let guestToken = c.get("voteku_guest")?.value;
  let isNewGuest = false;
  if (!guestToken) { guestToken = newGuestToken(); isNewGuest = true; }
  return { user, guestToken, guestHash: guestHashFromCookie(guestToken), isNewGuest };
}
export function attachGuestCookie(res: NextResponse, guestToken: string, isNew: boolean) {
  if (isNew) res.cookies.set("voteku_guest", guestToken, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
export const ipKey = (req: Request) =>
  crypto.createHash("sha256").update(req.headers.get("x-forwarded-for")?.split(",")[0] || "local").digest("hex").slice(0, 16);

export async function canManage(poll: Poll, req: Request, bodyAdminCode?: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (user && poll.ownerId === user.id) return true;
  if (user?.role === "admin") return true;
  const code = bodyAdminCode || req.headers.get("x-admin-code") || new URL(req.url).searchParams.get("adminCode") || "";
  if (code && hashCode(code) === poll.adminCodeHash) return true;
  return false;
}
export function cleanText(v: unknown, max = 500): string {
  return String(v ?? "").replace(/<[^>]*>/g, "").trim().slice(0, max);
}
export function periodSince(period: string): number {
  const now = Date.now();
  if (period === "today") return now - 86400000;
  if (period === "week") return now - 7 * 86400000;
  if (period === "month") return now - 30 * 86400000;
  return 0;
}
