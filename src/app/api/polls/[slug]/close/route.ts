import { getPollBySlug, effectiveStatus, audit, nowISO } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { canManage, err, json } from "@/lib/api-helpers";
export async function POST(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const body = await req.json().catch(() => ({}));
  if (!(await canManage(poll, req, body.adminCode))) return err("Kode admin tidak valid.", 403);
  const action = body.action || "close";
  const user = await getCurrentUser();
  if (action === "close") { poll.status = "closed"; audit(poll.id, user?.id ?? null, "Voting ditutup manual"); }
  else if (action === "reopen") { poll.status = "active"; if (+new Date(poll.endsAt) <= Date.now()) poll.endsAt = new Date(Date.now() + 86400000).toISOString(); audit(poll.id, user?.id ?? null, "Voting dibuka lagi"); }
  else if (action === "archive") { poll.status = "archived"; audit(poll.id, user?.id ?? null, "Voting diarsipkan"); }
  else if (action === "lock_results") { poll.resultVisibility = "after_end"; poll.shareResultsPublic = false; audit(poll.id, user?.id ?? null, "Hasil dikunci (hanya pembuat)"); }
  else return err("Aksi tidak dikenal.");
  poll.updatedAt = nowISO();
  return json({ ok: true, status: effectiveStatus(poll) });
}
