import { getPollBySlug, getStore, awardPoints, nowISO } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { cleanText, err, identity, ipKey, json, attachGuestCookie } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/store";

export async function GET(_req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const list = getStore().comments.filter(c => c.pollId === poll.id && !c.deletedAt).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return json({ comments: list.map(c => ({ id: c.id, body: c.body, authorName: poll.anonymous ? "Anonim" : c.authorName, userId: c.userId, createdAt: c.createdAt })) });
}
export async function POST(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  if (!poll.commentsEnabled) return err("Komentar dinonaktifkan pembuat voting.", 403);
  const { user, guestToken, guestHash, isNewGuest } = await identity();
  if (!rateLimit("comment:" + (user?.id || guestToken), 10, 60000)) return err("Komentar terlalu cepat. Tunggu sebentar.", 429);
  void ipKey(req);
  const body = await req.json().catch(() => ({}));
  const text = cleanText(body.body, 600);
  if (text.length < 1) return err("Komentar kosong.");
  const author = user?.name || cleanText(body.authorName, 60) || "Pengunjung";
  const c = { id: "c-" + Math.random().toString(36).slice(2, 10), pollId: poll.id, userId: user?.id ?? null, authorName: author, body: text, guestHash: user ? null : guestHash, createdAt: nowISO(), deletedAt: null };
  getStore().comments.unshift(c);
  const res = json({ comment: c }, 201);
  return attachGuestCookie(res, guestToken, isNewGuest);
}
export async function DELETE(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const id = new URL(req.url).searchParams.get("id");
  const user = await getCurrentUser();
  const { guestHash } = await identity();
  const c = getStore().comments.find(x => x.id === id && x.pollId === poll.id);
  if (!c) return err("Komentar tidak ditemukan.", 404);
  const own = (user && c.userId === user.id) || (!user && c.guestHash === guestHash);
  const { canManage } = await import("@/lib/api-helpers");
  if (!own && !(await canManage(poll, req)) && user?.role !== "admin") return err("Kamu hanya bisa menghapus komentarmu sendiri.", 403);
  c.deletedAt = nowISO();
  return json({ ok: true });
}
