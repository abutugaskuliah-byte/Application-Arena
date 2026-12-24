import { getStore, hashCode, awardPoints, nowISO, type VoucherType } from "@/lib/store";
import { cleanText, err, identity, ipKey, json, attachGuestCookie } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/store";

const LABELS: Record<VoucherType, string> = {
  access: "Akses voting 1×", premium: "Premium", featured: "Voting unggulan", gift: "Hadiah pemilih", discount: "Diskon", credit: "Kredit aplikasi",
};

export async function POST(req: Request) {
  const { user, guestToken, guestHash, isNewGuest } = await identity();
  const idKey = user?.id || guestToken || ipKey(req);
  if (!rateLimit("vre:" + idKey, 10, 600000)) return err("Terlalu banyak percobaan voucher. Coba lagi nanti.", 429);
  if (!rateLimit("vreip:" + ipKey(req), 30, 600000)) return err("Terlalu banyak percobaan dari jaringan ini.", 429);
  const body = await req.json().catch(() => ({}));
  const code = cleanText(body.code, 40).toUpperCase().replace(/\s+/g, "");
  if (!code) return err("Masukkan kode voucher.");
  const s = getStore();
  const voucher = s.vouchers.find(v => v.codeHash === hashCode(code));
  const fail = (msg: string, status = 400) => { rateLimit("vfail:" + idKey, 5, 600000) && rateLimit("vfail:" + idKey, 5, 600000); return err(msg, status); };
  // Kunci sementara setelah 5 kegagalan (rateHits fail key dicek lewat rateLimit terbalik sederhana):
  const fails = (s.rateHits["vfail:" + idKey] || []).filter(t => Date.now() - t < 600000);
  if (fails.length >= 5) return err("Kode salah berulang — voucher dikunci sementara 10 menit.", 429);

  if (!voucher) { s.rateHits["vfail:" + idKey] = [...fails, Date.now()]; return err("Kode voucher tidak ditemukan."); }
  if (voucher.status === "inactive") { s.rateHits["vfail:" + idKey] = [...fails, Date.now()]; return err("Voucher dinonaktifkan / bocor."); }
  const now = Date.now();
  if (now < +new Date(voucher.startsAt) || now > +new Date(voucher.expiresAt) || voucher.status === "expired") { s.rateHits["vfail:" + idKey] = [...fails, Date.now()]; return err("Voucher kedaluwarsa atau belum mulai."); }
  if (voucher.usedCount >= voucher.maxUses || voucher.status === "used") return err("Voucher sudah habis terpakai.", 409);

  // Syarat per jenis
  const needsLogin = ["premium", "featured", "credit", "discount"].includes(voucher.type);
  if (needsLogin && !user) return err("Voucher jenis ini perlu akun — masuk dulu, lalu tukar lagi.", 401);
  let poll: any = null;
  if (voucher.type === "featured" || voucher.type === "access") {
    const slug = cleanText(body.pollSlug, 120);
    poll = s.polls.find(p => p.slug === slug);
    if (voucher.pollId && poll && poll.id !== voucher.pollId) return fail("Voucher ini hanya untuk voting tertentu.");
    if (voucher.type === "featured") {
      if (!poll) return fail("Pilih voting milikmu yang mau diunggulkan.");
      if (poll.ownerId !== user?.id && user?.role !== "admin") return fail("Hanya pemilik voting yang bisa mengunggulkan votingnya.", 403);
    }
    if (voucher.type === "access" && voucher.pollId && !poll) poll = s.polls.find(p => p.id === voucher.pollId);
  }
  const targetPollId = voucher.type === "access" ? (voucher.pollId || poll?.id || null) : (voucher.type === "featured" ? poll.id : null);
  const myRedemptions = s.redemptions.filter(r => r.voucherId === voucher.id && (user ? r.userId === user.id : r.guestHash === guestHash));
  if (myRedemptions.length >= voucher.maxPerUser) return err("Kamu sudah menukar voucher ini (batas per pengguna).", 409);
  void fail;

  // === Atomik: cek usedCount lalu langsung tambah tanpa await di antaranya ===
  if (voucher.usedCount >= voucher.maxUses) return err("Voucher baru saja habis dipakai bersamaan.", 409);
  voucher.usedCount += 1;
  if (voucher.usedCount >= voucher.maxUses) voucher.status = "used";
  const redemption = { id: "vr-" + Math.random().toString(36).slice(2, 10), voucherId: voucher.id, userId: user?.id ?? null, guestHash: user ? null : guestHash, pollId: targetPollId, redeemedAt: nowISO() };
  s.redemptions.unshift(redemption);

  let entitlement: any = null; const benefit: any = { type: voucher.type, label: (voucher.benefit as any).label || LABELS[voucher.type] };
  if (user && voucher.type === "premium") {
    const days = Number((voucher.benefit as any).days || 30);
    benefit.days = days; benefit.endsAt = new Date(now + days * 86400000).toISOString();
    entitlement = { id: "e-" + Math.random().toString(36).slice(2, 10), userId: user.id, type: "premium" as const, startsAt: nowISO(), endsAt: benefit.endsAt, sourceVoucherId: voucher.id, pollId: null };
    s.entitlements.push(entitlement);
  }
  if (user && voucher.type === "featured" && poll) {
    const days = Number((voucher.benefit as any).days || 7);
    poll.featuredUntil = new Date(now + days * 86400000).toISOString(); benefit.days = days; benefit.endsAt = poll.featuredUntil; benefit.pollSlug = poll.slug; benefit.pollTitle = poll.title;
    entitlement = { id: "e-" + Math.random().toString(36).slice(2, 10), userId: user.id, type: "featured" as const, startsAt: nowISO(), endsAt: benefit.endsAt, sourceVoucherId: voucher.id, pollId: poll.id };
    s.entitlements.push(entitlement);
  }
  if (voucher.type === "credit" || voucher.type === "discount") {
    const amount = Number((voucher.benefit as any).amount || (voucher.benefit as any).points || 25000);
    benefit.amount = amount;
    if (user) {
      entitlement = { id: "e-" + Math.random().toString(36).slice(2, 10), userId: user.id, type: "credit" as const, startsAt: nowISO(), endsAt: voucher.expiresAt, sourceVoucherId: voucher.id, pollId: null };
      s.entitlements.push(entitlement);
    }
  }
  if (voucher.type === "gift") {
    const pts = Number((voucher.benefit as any).points || 25); benefit.points = pts;
    if (user) awardPoints(user.id, pts, "Voucher hadiah pemilih", targetPollId);
  }
  if (voucher.type === "access") benefit.pollSlug = poll?.slug || s.polls.find(p => p.id === targetPollId)?.slug;
  const res = json({ ok: true, benefit, entitlement, redemptionId: redemption.id, message: `Voucher berhasil ditukar: ${benefit.label}` });
  return attachGuestCookie(res, guestToken, isNewGuest);
}
