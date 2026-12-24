import { getStore, publicPoll, hashCode, newJoinCode, newAdminCode, slugify, optionsOf, type PollType, type ResultVisibility, type VoterRule } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { cleanText, err, identity, ipKey, json, attachGuestCookie } from "@/lib/api-helpers";
import { rateLimit, audit } from "@/lib/store";

const TYPES: PollType[] = ["single", "multiple", "ranking"];
const RESULTS: ResultVisibility[] = ["live", "after_vote", "after_end", "owner_only"];
const RULES: VoterRule[] = ["all", "code", "login", "email_list"];

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").toLowerCase();
  const category = url.searchParams.get("category") || "Semua";
  const statusF = url.searchParams.get("status") || "all";
  const sort = url.searchParams.get("sort") || "latest";
  const onlyFeatured = url.searchParams.get("featured") === "1";
  const s = getStore();
  let list = s.polls.filter(p =>
    !p.deletedAt && p.status !== "draft" && p.status !== "hidden" && p.status !== "archived" &&
    (p.voterRule !== "code" || true) // privat tetap tampil di jelajahi, tapi butuh kode untuk memilih
  );
  const pub = list.map(publicPoll);
  let filtered = pub.filter(p => {
    if (onlyFeatured && !p.featured) return false;
    if (category !== "Semua" && p.category !== category) return false;
    if (statusF === "open" && p.status !== "active") return false;
    if (statusF === "closed" && p.status !== "closed") return false;
    if (q && !(p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.options.some(o => o.label.toLowerCase().includes(q)))) return false;
    return true;
  });
  if (sort === "popular") filtered.sort((a, b) => b.totalVotes - a.totalVotes);
  else if (sort === "ending") filtered.sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || +new Date(a.endsAt) - +new Date(b.endsAt));
  else filtered.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return json({ polls: filtered, total: filtered.length });
}

export async function POST(req: Request) {
  const { user, guestToken, isNewGuest } = await identity();
  if (!rateLimit("create:" + (user?.id || ipKey(req)), 10, 600000)) return err("Kamu membuat voting terlalu cepat. Tunggu sebentar ya.", 429);
  const body = await req.json().catch(() => ({}));
  const title = cleanText(body.title, 160);
  if (!title) return err("Judul voting wajib diisi.");
  const optionsIn = Array.isArray(body.options) ? body.options : [];
  if (optionsIn.length < 2 || optionsIn.length > 20) return err("Pilihan jawaban minimal 2 dan maksimal 20.");
  const labels = optionsIn.map((o: any) => cleanText(o.label, 120));
  if (labels.some((l: string) => !l)) return err("Setiap pilihan harus punya teks.");
  if (new Set(labels.map((l: string) => l.toLowerCase())).size !== labels.length) return err("Teks pilihan tidak boleh sama.");
  const type: PollType = TYPES.includes(body.type) ? body.type : "single";
  const maxChoices = type === "multiple" ? Math.min(Math.max(1, parseInt(body.maxChoices) || 2), optionsIn.length) : 1;
  const now = new Date();
  const startsAt = body.startsAt ? new Date(body.startsAt) : now;
  const endsAt = body.endsAt ? new Date(body.endsAt) : new Date(now.getTime() + 7 * 86400000);
  if (isNaN(+endsAt) || +endsAt <= +startsAt) return err("Waktu selesai harus setelah waktu mulai.");
  const voterRule: VoterRule = RULES.includes(body.voterRule) ? body.voterRule : "all";
  const joinCodePlain = voterRule === "code" ? (cleanText(body.joinCode, 12).toUpperCase() || newJoinCode()) : null;
  if (joinCodePlain && !/^[A-Z0-9]{4,12}$/.test(joinCodePlain)) return err("Kode gabung: 4–12 huruf/angka.");
  const adminCodePlain = newAdminCode();
  const s = getStore();
  let slug = slugify(title); let base = slug; let i = 2;
  while (s.polls.some(p => p.slug === slug)) slug = `${base}-${i++}`;
  const status = body.status === "draft" ? "draft" : "active";
  if (status === "active" && +endsAt <= Date.now()) return err("Waktu selesai sudah lewat. Pilih waktu di masa depan untuk menerbitkan.");
  const poll = {
    id: "p-" + Math.random().toString(36).slice(2, 10),
    slug, ownerId: user?.id ?? null, ownerName: user?.name || cleanText(body.ownerName, 80) || "Pengelola Voting",
    title, description: cleanText(body.description, 2000), category: cleanText(body.category, 60) || "Lainnya",
    coverUrl: cleanText(body.coverUrl, 600), emoji: cleanText(body.emoji, 8) || "🗳️",
    type, maxChoices,
    joinCodeHash: joinCodePlain ? hashCode(joinCodePlain) : null,
    adminCodeHash: hashCode(adminCodePlain),
    resultVisibility: RESULTS.includes(body.resultVisibility) ? body.resultVisibility : "live",
    voterRule, allowedEmails: voterRule === "email_list" ? (Array.isArray(body.allowedEmails) ? body.allowedEmails.map((e: string) => String(e).trim().toLowerCase()).filter((e: string) => /\S+@\S+\.\S+/.test(e)).slice(0, 200) : []) : [],
    requireVoucher: !!body.requireVoucher,
    allowChangeVote: body.allowChangeVote !== false, anonymous: !!body.anonymous,
    commentsEnabled: body.commentsEnabled !== false, shareResultsPublic: body.shareResultsPublic !== false,
    startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), status,
    featuredUntil: null, deletedAt: null, views: 0, createdAt: now.toISOString(), updatedAt: now.toISOString(),
  } as any;
  s.polls.unshift(poll);
  optionsIn.forEach((o: any, idx: number) => s.options.push({
    id: "o-" + Math.random().toString(36).slice(2, 10), pollId: poll.id,
    label: labels[idx], description: cleanText(o.description, 300), emoji: cleanText(o.emoji, 8) || "•",
    imageUrl: cleanText(o.imageUrl, 600), sortOrder: idx, active: true,
  }));
  audit(poll.id, user?.id ?? null, status === "draft" ? "Draft disimpan" : "Voting diterbitkan");
  const res = json({ poll: publicPoll(poll), slug, joinCode: joinCodePlain, adminCode: adminCodePlain }, 201);
  return attachGuestCookie(res, guestToken, isNewGuest);
}
void optionsOf;
