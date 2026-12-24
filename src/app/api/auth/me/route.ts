import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { err, json } from "@/lib/api-helpers";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return json({ user: null });
  const s = getStore();
  const entitlements = s.entitlements.filter(e => e.userId === user.id && new Date(e.endsAt) > new Date());
  const myVotes = s.votes.filter(v => v.userId === user.id).length;
  const myPolls = s.polls.filter(p => p.ownerId === user.id && !p.deletedAt).length;
  const points = s.points.filter(p => p.userId === user.id).reduce((a, p) => a + p.points, 0);
  return json({ user, entitlements, stats: { myVotes, myPolls, points } });
}
export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return err("Harus login dulu.", 401);
  const body = await req.json().catch(() => ({}));
  const s = getStore();
  if (body.username !== undefined) {
    const u = String(body.username).toLowerCase().trim();
    if (!/^[a-z0-9._]{3,20}$/.test(u)) return err("Username harus 3–20 karakter: huruf kecil, angka, titik, atau garis bawah.");
    if (s.users.some(x => x.username === u && x.id !== user.id)) return err("Username sudah dipakai orang lain.");
    user.username = u;
  }
  if (body.name !== undefined) user.name = String(body.name).replace(/<[^>]*>/g, "").trim().slice(0, 80) || user.name;
  if (body.bio !== undefined) user.bio = String(body.bio).replace(/<[^>]*>/g, "").trim().slice(0, 200);
  if (body.hideOnLeaderboard !== undefined) user.hideOnLeaderboard = !!body.hideOnLeaderboard;
  if (body.notifications) user.notifications = { ...user.notifications, ...body.notifications };
  return json({ user });
}
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return err("Harus login dulu.", 401);
  const s = getStore();
  s.users = s.users.filter(u => u.id !== user.id);
  s.votes = s.votes.filter(v => v.userId !== user.id);
  s.points = s.points.filter(p => p.userId !== user.id);
  s.redemptions = s.redemptions.filter(r => r.userId !== user.id);
  s.entitlements = s.entitlements.filter(e => e.userId !== user.id);
  s.polls.forEach(p => { if (p.ownerId === user.id) { p.ownerId = null; p.ownerName = "Pengguna terhapus"; } });
  const res = json({ ok: true, message: "Akun dan data pribadi terhapus." });
  res.cookies.set("voteku_session", "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
