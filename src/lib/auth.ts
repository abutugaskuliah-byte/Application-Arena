import { cookies } from "next/headers";
import crypto from "crypto";
import { getStore, hashValue, type User } from "./store";

/**
 * Sesi demo berbasis cookie httpOnly.
 * Di produksi ganti dengan Auth.js (Google + magic link) — lihat README.
 * Selama env AUTH_GOOGLE_ID kosong, mode demo ini tetap membuat aplikasi
 * benar-benar bisa dipakai: voting publik, kepemilikan via kode admin,
 * dan login demo (nama+email) untuk fitur akun & leaderboard.
 */
const SECRET = process.env.AUTH_SECRET || "voteku-demo-secret-ganti-di-produksi";

export function signSession(userId: string) {
  const sig = crypto.createHmac("sha256", SECRET).update(userId).digest("hex").slice(0, 32);
  return `${userId}.${sig}`;
}
export function verifySession(token: string | undefined | null): string | null {
  if (!token || !token.includes(".")) return null;
  const [id, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", SECRET).update(id).digest("hex").slice(0, 32);
  try { return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? id : null; }
  catch { return null; }
}
export function currentUserFromToken(token?: string | null): User | null {
  const id = verifySession(token);
  if (!id) return null;
  return getStore().users.find(u => u.id === id) ?? null;
}
export async function getCurrentUser(): Promise<User | null> {
  const c = await cookies();
  return currentUserFromToken(c.get("voteku_session")?.value);
}
export function guestHashFromCookie(token?: string | null): string | null {
  if (!token) return null;
  return hashValue(token);
}
export async function getGuestHash(): Promise<string | null> {
  const c = await cookies();
  const g = c.get("voteku_guest")?.value;
  return g ? hashValue(g) : null;
}
export function newGuestToken() { return crypto.randomUUID(); }

export function findOrCreateUser(name: string, email: string): User {
  const s = getStore();
  const cleanEmail = email.trim().toLowerCase();
  const existing = s.users.find(u => u.email === cleanEmail);
  if (existing) return existing;
  const baseUsername = (cleanEmail.split("@")[0].replace(/[^a-z0-9._]/g, "").toLowerCase() || "pengguna").slice(0, 20);
  let username = baseUsername; let n = 1;
  while (s.users.some(u => u.username === username)) username = `${baseUsername}${n++}`;
  const user: User = {
    id: "u-" + crypto.randomBytes(6).toString("hex"),
    name: name.trim() || cleanEmail.split("@")[0],
    email: cleanEmail, image: null, username, bio: "", role: cleanEmail === "admin@voteku.id" ? "admin" : "user",
    hideOnLeaderboard: false,
    notifications: { pollEnded: true, newComment: true, reports: cleanEmail === "admin@voteku.id" },
    createdAt: new Date().toISOString(),
  };
  s.users.push(user);
  return user;
}
export const isAdmin = (u: User | null) => !!u && u.role === "admin";
