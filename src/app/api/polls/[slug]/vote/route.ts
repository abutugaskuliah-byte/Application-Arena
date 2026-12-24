import { getPollBySlug, effectiveStatus, optionsOf, getStore, existingVotes, awardPoints, hashCode, nowISO, audit } from "@/lib/store";
import { cleanText, err, identity, ipKey, json, attachGuestCookie } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/store";

export async function POST(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const { user, guestToken, guestHash, isNewGuest } = await identity();
  const key = user?.id || guestToken || ipKey(req);
  if (!rateLimit("vote:" + key, 30, 60000)) return err("Kamu mengirim suara terlalu cepat. Tunggu sebentar.", 429);
  if (!rateLimit("voteip:" + ipKey(req), 120, 60000)) return err("Terlalu banyak suara dari jaringan ini.", 429);
  const body = await req.json().catch(() => ({}));
  if (effectiveStatus(poll) !== "active") return err("Voting sudah selesai / tidak menerima suara baru.", 410);
  if (poll.status === "draft") return err("Voting masih draft.", 410);

  // Aturan pemilih
  if (poll.voterRule === "login" && !user) return err("Voting ini khusus pengguna yang sudah masuk. Silakan masuk dulu.", 401);
  if (poll.voterRule === "email_list" && (!user || !poll.allowedEmails.includes(user.email.toLowerCase()))) return err("Email kamu tidak ada di daftar pemilih voting ini.", 403);
  const s = getStore();
  const hasVoucherAccess = s.redemptions.some(r => r.pollId === poll.id && r.voucherId && (r.userId ? r.userId === user?.id : r.guestHash === guestHash) &&
    s.vouchers.some(v => v.id === r.voucherId && v.type === "access"));
  if (poll.voterRule === "code" && !hasVoucherAccess) {
    const code = cleanText(body.joinCode, 12).toUpperCase();
    if (!code || !poll.joinCodeHash || hashCode(code) !== poll.joinCodeHash) return err("Kode gabung salah atau belum diisi.", 403);
  }
  if (poll.requireVoucher && !hasVoucherAccess) return err("Voting ini membutuhkan voucher akses satu kali. Tukar voucher dulu di halaman Voucher.", 403);

  const opts = optionsOf(poll.id).filter(o => o.active);
  const validIds = new Set(opts.map(o => o.id));
  let selections: { optionId: string; rank: number | null }[] = [];
  if (poll.type === "single") {
    const oid = String(body.optionId || "");
    if (!validIds.has(oid)) return err("Pilihan tidak valid.");
    selections = [{ optionId: oid, rank: null }];
  } else if (poll.type === "multiple") {
    const arr: string[] = Array.isArray(body.optionIds) ? body.optionIds.map(String) : [];
    if (!arr.length) return err("Pilih minimal satu jawaban.");
    if (arr.length > poll.maxChoices) return err(`Maksimal ${poll.maxChoices} pilihan.`);
    if (new Set(arr).size !== arr.length) return err("Pilihan ganda terdeteksi.");
    if (arr.some(id => !validIds.has(id))) return err("Ada pilihan yang tidak valid.");
    selections = arr.map(id => ({ optionId: id, rank: null }));
  } else if (poll.type === "ranking") {
    const arr: string[] = Array.isArray(body.rankedOptionIds) ? body.rankedOptionIds.map(String) : [];
    if (arr.length !== opts.length) return err("Urutkan semua pilihan untuk voting peringkat.");
    if (new Set(arr).size !== arr.length || arr.some(id => !validIds.has(id))) return err("Urutan peringkat tidak valid.");
    selections = arr.map((id, i) => ({ optionId: id, rank: i + 1 }));
  }

  const existing = existingVotes(poll.id, user?.id ?? null, guestHash);
  const isFirstVote = existing.length === 0;
  if (!isFirstVote && !poll.allowChangeVote) return err("Kamu sudah memilih dan pembuat voting tidak mengizinkan ganti pilihan.", 409);
  if (existing.length) {
    const ids = new Set(existing.map(v => v.id));
    s.votes = s.votes.filter(v => !ids.has(v.id));
  }
  const now = nowISO();
  selections.forEach(sel => s.votes.push({
    id: "v-" + Math.random().toString(36).slice(2, 12), pollId: poll.id, optionId: sel.optionId,
    userId: user?.id ?? null, guestHash: user ? null : guestHash, rank: sel.rank, createdAt: now, updatedAt: now,
  }));
  audit(poll.id, user?.id ?? null, isFirstVote ? "Suara masuk" : "Pilihan diubah");

  // Poin partisipasi (tidak untuk suara sendiri — anti manipulasi)
  const w = s.settings.pointsWeights;
  if (user && isFirstVote && poll.ownerId !== user.id) awardPoints(user.id, w.vote ?? 10, "Ikut voting", poll.id);
  if (poll.ownerId && poll.ownerId !== user?.id) {
    const voters = new Set(s.votes.filter(v => v.pollId === poll.id).map(v => v.userId || v.guestHash)).size;
    const already = s.points.some(p => p.pollId === poll.id && p.userId === poll.ownerId && p.reason.includes("10 suara"));
    if (voters >= 10 && !already) awardPoints(poll.ownerId, w.pollMilestone ?? 25, "Voting mencapai 10 suara", poll.id);
  }
  const res = json({ ok: true, changed: !isFirstVote, message: isFirstVote ? "Suara terkirim. Terima kasih!" : "Pilihan berhasil diubah.", selections });
  return attachGuestCookie(res, guestToken, isNewGuest);
}

export async function DELETE(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  if (!poll.allowChangeVote) return err("Pembuat voting tidak mengizinkan membatalkan suara.", 403);
  const { user, guestHash } = await identity();
  const s = getStore();
  const mine = existingVotes(poll.id, user?.id ?? null, guestHash);
  if (!mine.length) return err("Kamu belum memilih di voting ini.", 404);
  const ids = new Set(mine.map(v => v.id));
  s.votes = s.votes.filter(v => !ids.has(v.id));
  audit(poll.id, user?.id ?? null, "Suara dibatalkan pemilih");
  return json({ ok: true, message: "Suaramu dibatalkan." });
}
