import { NextResponse } from "next/server";
import { findOrCreateUser, signSession } from "@/lib/auth";
import { cleanText, err, ipKey } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/store";

export async function POST(req: Request) {
  if (!rateLimit("demo:" + ipKey(req), 10, 60000)) return err("Terlalu banyak percobaan masuk. Coba lagi sebentar lagi.", 429);
  const body = await req.json().catch(() => ({}));
  const email = cleanText(body.email, 120).toLowerCase();
  const name = cleanText(body.name, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err("Email tidak valid.");
  if (body.provider === "google" && !process.env.AUTH_GOOGLE_ID) {
    // Produksi: Auth.js Google OAuth memakai AUTH_GOOGLE_ID/SECRET (lihat README).
    // Tanpa env tersebut kami tidak mengklaim login Google aktif.
    return err("Login Google belum diatur pemilik aplikasi (AUTH_GOOGLE_ID kosong). Pakai email untuk sekarang.", 501);
  }
  const user = findOrCreateUser(name || email.split("@")[0], email);
  const res = NextResponse.json({ user: { id: user.id, name: user.name, email: user.email, username: user.username, role: user.role } });
  res.cookies.set("voteku_session", signSession(user.id), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
