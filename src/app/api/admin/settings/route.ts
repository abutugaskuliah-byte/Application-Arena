import { getStore, audit } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { err, json } from "@/lib/api-helpers";
export async function GET() {
  const u = await getCurrentUser();
  const s = getStore();
  // Pengaturan bobot boleh dibaca publik (transparansi leaderboard); audit hanya admin.
  return json({ settings: s.settings, audit: u?.role === "admin" ? s.auditLogs.slice(0, 50) : [] });
}
export async function PATCH(req: Request) {
  const u = await getCurrentUser();
  if (u?.role !== "admin") return err("Khusus admin aplikasi.", 403);
  const body = await req.json().catch(() => ({}));
  const s = getStore();
  if (body.pointsWeights) {
    const w = body.pointsWeights;
    const num = (v: any, d: number) => Math.min(1000, Math.max(0, parseInt(v) || d));
    s.settings.pointsWeights = {
      vote: num(w.vote, 10), comment: num(w.comment, 2),
      pollMilestone: num(w.pollMilestone, 25), pollCompleted: num(w.pollCompleted, 5),
    };
  }
  if (body.leaderboardFrozen !== undefined) s.settings.leaderboardFrozen = !!body.leaderboardFrozen;
  audit(null, u.id, "Pengaturan leaderboard diperbarui (bobot poin / bekukan: " + s.settings.leaderboardFrozen + ")");
  return json({ ok: true, settings: s.settings });
}
