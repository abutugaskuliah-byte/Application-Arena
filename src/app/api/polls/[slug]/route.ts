import { getPollBySlug, publicPoll, computeResults, effectiveStatus, hashCode, getStore, audit, nowISO } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { canManage, cleanText, err, identity, json, attachGuestCookie } from "@/lib/api-helpers";

export async function GET(_req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const { user, guestToken, guestHash, isNewGuest } = await identity();
  const manage = await canManage(poll, _req);
  if ((poll.status === "draft" || poll.status === "hidden") && !manage) return err("Voting tidak ditemukan.", 404);
  poll.views += 1;
  const pub = publicPoll(poll);
  const s = getStore();
  const voterKeyStr = user ? "u:" + user.id : "g:" + (guestHash ?? "");
  const myVotes = s.votes.filter(v => v.pollId === poll.id && (v.userId ? "u:" + v.userId : "g:" + v.guestHash) === voterKeyStr)
    .map(v => ({ optionId: v.optionId, rank: v.rank }));
  // Hasil disembunyikan sesuai aturan — jangan bocorkan angka lewat endpoint ini.
  let canSee = false;
  if (manage) canSee = true;
  else if (poll.shareResultsPublic) {
    if (poll.resultVisibility === "live") canSee = true;
    else if (poll.resultVisibility === "after_vote") canSee = myVotes.length > 0;
    else if (poll.resultVisibility === "after_end") canSee = effectiveStatus(poll) === "closed";
  }
  const base: any = { ...pub, canManage: manage, myVotes, canSeeResults: canSee, isOwner: !!user && poll.ownerId === user.id };
  if (!canSee) {
    base.options = pub.options.map(o => ({ ...o, votes: 0, percent: 0, score: 0 }));
    delete base.topOption;
  }
  const res = json({ poll: base });
  return attachGuestCookie(res, guestToken, isNewGuest);
}

export async function PATCH(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const body = await req.json().catch(() => ({}));
  if (!(await canManage(poll, req, body.adminCode))) return err("Kode admin atau kepemilikan tidak valid.", 403);
  const s = getStore();
  const user = await getCurrentUser();
  const changes: string[] = [];
  if (body.title !== undefined) { const t = cleanText(body.title, 160); if (t) { poll.title = t; changes.push("judul"); } }
  if (body.description !== undefined) poll.description = cleanText(body.description, 2000);
  if (body.category !== undefined) poll.category = cleanText(body.category, 60) || poll.category;
  if (body.coverUrl !== undefined) poll.coverUrl = cleanText(body.coverUrl, 600);
  if (body.emoji !== undefined) poll.emoji = cleanText(body.emoji, 8) || poll.emoji;
  if (body.endsAt !== undefined) { const d = new Date(body.endsAt); if (!isNaN(+d) && +d > Date.now()) { poll.endsAt = d.toISOString(); changes.push("waktu selesai"); } else return err("Waktu selesai harus di masa depan."); }
  if (body.resultVisibility !== undefined && ["live", "after_vote", "after_end", "owner_only"].includes(body.resultVisibility)) poll.resultVisibility = body.resultVisibility;
  if (body.allowChangeVote !== undefined) poll.allowChangeVote = !!body.allowChangeVote;
  if (body.anonymous !== undefined) poll.anonymous = !!body.anonymous;
  if (body.commentsEnabled !== undefined) poll.commentsEnabled = !!body.commentsEnabled;
  if (body.shareResultsPublic !== undefined) poll.shareResultsPublic = !!body.shareResultsPublic;
  if (body.status !== undefined && ["draft", "active", "closed", "archived", "hidden"].includes(body.status)) { poll.status = body.status; changes.push("status: " + body.status); }
  if (Array.isArray(body.options)) {
    const existing = s.options.filter(o => o.pollId === poll.id);
    const keepIds = new Set<string>();
    body.options.forEach((o: any, idx: number) => {
      if (o.id && existing.some(e => e.id === o.id)) {
        const ex = existing.find(e => e.id === o.id)!; keepIds.add(ex.id);
        ex.label = cleanText(o.label, 120) || ex.label; ex.description = cleanText(o.description, 300);
        ex.emoji = cleanText(o.emoji, 8) || ex.emoji; ex.imageUrl = cleanText(o.imageUrl, 600);
        ex.sortOrder = idx; ex.active = o.active !== false;
      } else if (cleanText(o.label, 120)) {
        const nid = "o-" + Math.random().toString(36).slice(2, 10);
        s.options.push({ id: nid, pollId: poll.id, label: cleanText(o.label, 120), description: cleanText(o.description, 300), emoji: cleanText(o.emoji, 8) || "•", imageUrl: cleanText(o.imageUrl, 600), sortOrder: idx, active: true });
        keepIds.add(nid);
      }
    });
    let deactivated = false;
    existing.forEach(ex => {
      if (!keepIds.has(ex.id)) {
        if (s.votes.some(v => v.optionId === ex.id)) { ex.active = false; deactivated = true; }
        else s.options = s.options.filter(o => o.id !== ex.id);
      }
    });
    if (deactivated) changes.push("pilihan bersuara dinonaktifkan (tidak dihapus)");
  }
  poll.updatedAt = nowISO();
  audit(poll.id, user?.id ?? null, "Diperbarui: " + (changes.join(", ") || "pengaturan"));
  return json({ poll: publicPoll(poll), changed: changes });
}

export async function DELETE(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const url = new URL(req.url);
  if (!(await canManage(poll, req, url.searchParams.get("adminCode") || undefined))) return err("Tidak punya izin mengelola voting ini.", 403);
  poll.deletedAt = nowISO(); poll.status = "archived";
  const user = await getCurrentUser();
  audit(poll.id, user?.id ?? null, "Voting dihapus (tempat sampah 30 hari)");
  return json({ ok: true, message: "Voting dipindahkan ke tempat sampah. Pemulihan mungkin dalam 30 hari lewat admin aplikasi." });
}
