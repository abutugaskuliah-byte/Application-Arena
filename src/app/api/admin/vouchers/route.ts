import { getStore, newVoucherCode, hashCode, nowISO, type VoucherType } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { cleanText, err, json } from "@/lib/api-helpers";

const TYPES: VoucherType[] = ["access", "premium", "featured", "gift", "discount", "credit"];
const LABELS: Record<string, string> = { access: "Akses voting 1×", premium: "Premium", featured: "Voting unggulan", gift: "Hadiah pemilih", discount: "Diskon", credit: "Kredit aplikasi" };

async function guard() { const u = await getCurrentUser(); return u?.role === "admin" ? u : null; }

export async function GET() {
  const admin = await guard();
  if (!admin) return err("Khusus admin aplikasi. Masuk dengan admin@voteku.id untuk demo.", 403);
  const s = getStore();
  const vouchers = s.vouchers.map(v => ({
    id: v.id, type: v.type, label: (v.benefit as any).label || LABELS[v.type], codeMasked: "VOTE-••••-" + v.codeSuffix,
    pollId: v.pollId, pollTitle: v.pollId ? s.polls.find(p => p.id === v.pollId)?.title : null,
    maxUses: v.maxUses, usedCount: v.usedCount, maxPerUser: v.maxPerUser,
    startsAt: v.startsAt, expiresAt: v.expiresAt, status: v.status, campaign: v.campaign, createdAt: v.createdAt, benefit: v.benefit,
  })).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  const stats = {
    total: s.vouchers.length,
    redeemed: s.vouchers.reduce((a, v) => a + v.usedCount, 0),
    active: s.vouchers.filter(v => v.status === "active").length,
    expired: s.vouchers.filter(v => v.status === "expired" || +new Date(v.expiresAt) < Date.now()).length,
    failedAttempts: Object.entries(s.rateHits).filter(([k]) => k.startsWith("vfail:")).reduce((a, [, arr]) => a + arr.length, 0),
    byCampaign: Object.entries(s.vouchers.reduce<Record<string, number>>((m, v) => { m[v.campaign] = (m[v.campaign] || 0) + 1; return m; }, {})).map(([name, count]) => ({ name, count })),
  };
  return json({ vouchers, stats, redemptions: s.redemptions.length });
}

export async function POST(req: Request) {
  const admin = await guard();
  if (!admin) return err("Khusus admin aplikasi.", 403);
  const body = await req.json().catch(() => ({}));
  const type: VoucherType = TYPES.includes(body.type) ? body.type : "premium";
  const count = Math.min(200, Math.max(1, parseInt(body.count) || 1));
  const days = Math.min(365, Math.max(1, parseInt(body.benefitDays) || (type === "premium" ? 30 : 7)));
  const expiresDays = Math.min(3650, Math.max(1, parseInt(body.expiresDays) || 90));
  const pollId = body.pollId ? String(body.pollId) : null;
  const s = getStore();
  if ((type === "access" || type === "featured") && pollId && !s.polls.some(p => p.id === pollId)) return err("Voting tujuan tidak ditemukan.");
  const codes: string[] = []; const created: any[] = [];
  const label = cleanText(body.label, 100) || `${LABELS[type]} ${days} hari`;
  for (let i = 0; i < count; i++) {
    let code = newVoucherCode();
    while (s.vouchers.some(v => v.codeHash === hashCode(code))) code = newVoucherCode();
    const v = {
      id: "vc-" + Math.random().toString(36).slice(2, 10), codeHash: hashCode(code), codeSuffix: code.slice(-4),
      type, benefit: { label, days, amount: Number(body.amount || 25000), points: Number(body.points || 25) },
      pollId: type === "access" ? pollId : (type === "featured" ? pollId : null),
      maxUses: Math.max(1, parseInt(body.maxUses) || 1), usedCount: 0, maxPerUser: Math.max(1, parseInt(body.maxPerUser) || 1),
      startsAt: nowISO(), expiresAt: new Date(Date.now() + expiresDays * 86400000).toISOString(),
      status: "active" as const, campaign: cleanText(body.campaign, 80) || "Manual admin", createdBy: admin.id, createdAt: nowISO(),
    };
    s.vouchers.unshift(v); codes.push(code);
    created.push({ id: v.id, codeMasked: "VOTE-••••-" + v.codeSuffix, type });
  }
  // Kode asli HANYA dikembalikan sekali di respons ini — di DB hanya hash.
  return json({ ok: true, codes, created, warning: "Simpan/ekspor kode asli sekarang. Setelah ini hanya hash yang tersimpan." }, 201);
}
