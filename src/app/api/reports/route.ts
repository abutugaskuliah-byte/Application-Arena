import { getPollBySlug, getStore, nowISO } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { cleanText, err, json } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/store";
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const poll = getPollBySlug(String(body.pollSlug || body.slug || ""));
  if (!poll) return err("Voting tidak ditemukan.");
  const user = await getCurrentUser();
  if (!rateLimit("report:" + (user?.id || "guest"), 5, 600000)) return err("Terlalu banyak laporan. Tunggu sebentar.", 429);
  const reason = cleanText(body.reason, 500);
  if (reason.length < 3) return err("Tuliskan alasan laporan.");
  const r = { id: "r-" + Math.random().toString(36).slice(2, 10), pollId: poll.id, reporterId: user?.id ?? null, reason, status: "open" as const, createdAt: nowISO() };
  getStore().reports.unshift(r);
  return json({ ok: true, message: "Laporan diterima. Admin akan meninjau." }, 201);
}
export async function GET() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") return err("Khusus admin.", 403);
  const s = getStore();
  return json({ reports: s.reports.map(r => ({ ...r, poll: s.polls.find(p => p.id === r.pollId)?.title })) });
}
export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (user?.role !== "admin") return err("Khusus admin.", 403);
  const body = await req.json().catch(() => ({}));
  const r = getStore().reports.find(x => x.id === body.id);
  if (!r) return err("Laporan tidak ditemukan.", 404);
  if (["open", "resolved", "dismissed"].includes(body.status)) r.status = body.status;
  if (body.action === "hide_poll") { const p = getStore().polls.find(x => x.id === r.pollId); if (p) p.status = "hidden"; r.status = "resolved"; }
  return json({ ok: true });
}
